"""Mapa de calor em desenvolvimento: somente Admin, fórmulas oficiais do Zootécnico."""
from datetime import date,datetime,timedelta
from decimal import Decimal
from time import monotonic
from threading import RLock
from copy import deepcopy
import logging
import psycopg

_LOG = logging.getLogger(__name__)

_CACHE={}
_CACHE_LOCK=RLock()
_CACHE_TTL=60

def can_access(user):
    return user.get("isAdmin")is True or str(user.get("role")or user.get("perfil")or "").lower() in {"admin", "director", "diretor"}

from calendar import monthrange
from zoneinfo import ZoneInfo
from fastapi import HTTPException
from psycopg import sql
from comercial_acesso import identity
from .registry import BI_REGISTRY
from .sql_utils import condicoes,where_sql,metrica_expr
from .mortalidade_exclusoes import mortality_source

METRICS=[('ca','CA','1.753','',3),('mortalidade','Mortalidade','5','%',2),('peso_medio','Peso médio','2.9','kg',3),('idade','Idade média','44.5','dias',2),('gmd','GPD','65.56','g/dia',2)]

def grade(value,target,lower_is_better=False):
    direction='menor'if lower_is_better else'maior'
    if value is None:return {'valor':None,'desvio':None,'cor':'sem-dados','situacao':'Sem dados','direcao':direction}
    value=Decimal(str(value));target=Decimal(str(target));delta=(value-target)/target*100
    adverse=delta if lower_is_better else -delta
    side='acima'if lower_is_better else'abaixo'
    color,label=('verde','Meta atingida')if adverse<=0 else ('amarelo','Até 1% '+side)if adverse<=1 else ('laranja','De 1% a menos de 3% '+side)if adverse<3 else ('vermelho','3% ou mais '+side)
    return {'valor':float(value),'desvio':float(delta),'cor':color,'situacao':label,'direcao':direction}

def heatmap_response(bi,request,banco):
    user=identity(request)
    if not can_access(user):raise HTTPException(403,'Visão Geral disponível somente para usuários autorizados durante o desenvolvimento.')
    if bi!='zootecnico':raise HTTPException(404,'Mapa de calor não configurado para este setor.')
    allowed={'mapa_calor','ano','mes','etapa'}
    if set(request.query_params)-allowed or any(len(request.query_params.getlist(k))>1 for k in allowed):raise HTTPException(422,'Filtros inválidos.')
    today=datetime.now(ZoneInfo('America/Sao_Paulo')).date();cutoff=today-timedelta(days=1);mode=request.query_params.get('mapa_calor','corrente')
    etapa=request.query_params.get('etapa','completa')
    if etapa not in {'completa','producao_frango','pcp','matrizes','logistica','fabrica'}:raise HTTPException(422,'Etapa inválida.')
    if mode not in {'corrente','dia','semana','mes','ano'}:raise HTTPException(422,'Visão inválida.')
    try:year=int(request.query_params.get('ano',cutoff.year));month=int(request.query_params.get('mes',cutoff.month))
    except (ValueError,TypeError):raise HTTPException(422,'Período inválido.')from None
    if not 2023<=year<=today.year or not 1<=month<=12:raise HTTPException(422,'Período inválido.')
    start=date(year,month,1)if mode in {'corrente','dia'}else date(year,1,1)
    end=min(cutoff,date(year,month,monthrange(year,month)[1])if mode in {'corrente','dia'}else date(year,12,31))
    cache_key=(bi,mode,year,month,today.isoformat(),etapa)
    with _CACHE_LOCK:
        cached=_CACHE.get(cache_key)
        if cached and monotonic()-cached[0]<(10 if cached[1].get('parcial') else _CACHE_TTL):return deepcopy(cached[1])
    unavailable=[]
    def load_sector(name,loader,fallback):
        try:return loader()
        except (psycopg.Error,TimeoutError,OSError):
            _LOG.exception('Visao Geral: falha ao consultar %s',name)
            unavailable.append({'setor':name,'mensagem':'Consulta temporariamente indisponível. Os demais setores continuam disponíveis.'})
            return fallback
    cfg=BI_REGISTRY['zootecnico'];parts,args=condicoes(cfg,{},data_inicio=start,data_fim=end);table=mortality_source(cfg,selections={},start=start,end=end)
    metrics=sql.SQL(', ').join(sql.SQL('{} AS {}').format(metrica_expr(cfg['metrics'][key]),sql.Identifier(key))for key,*_ in METRICS)
    period=sql.SQL("date_trunc({},data_abate)::date").format(sql.Literal({'corrente':'month','dia':'day','semana':'week','mes':'month','ano':'year'}[mode]))
    query=sql.SQL('WITH heatmap_source AS MATERIALIZED (SELECT * FROM {table}{where}) SELECT {period} periodo,count(*) lotes,max(carregado_em) atualizado_em,{metrics} FROM heatmap_source GROUP BY 1 ORDER BY 1').format(table=table,where=where_sql(parts),period=period,metrics=metrics)
    def production_rows():
        with banco()as c:return c.execute(query,args).fetchall()
    rows=load_sector('Produção de Frango',production_rows,[]) if etapa in {'completa','producao_frango'} else []
    periods=[]
    for row in rows:
        d=row['periodo'];iso=d.isocalendar();label=d.strftime('%d/%m/%Y')if mode=='dia'else f'SEM{iso.week:02d}/{str(iso.year)[-2:]}'if mode=='semana'else str(d.year)if mode=='ano'else d.strftime('%m/%Y')
        periods.append({'chave':d.isoformat(),'rotulo':label,'lotes':row['lotes'],'indicadores':[{'id':key,'nome':name,'meta':float(target),'unidade':unit,'decimais':decimals,**grade(row[key],target,key in {'ca','mortalidade','idade'})}for key,name,target,unit,decimals in METRICS]})
    from .mapa_calor_pcp import pcp_sectors
    pcp,pcp_latest=load_sector('PCP',lambda:pcp_sectors(banco,start,end,mode,grade),({},None)) if etapa in {'completa','pcp'} else ({},None)
    from .mapa_calor_matrizes import matrizes_sectors
    matrizes,matrizes_latest=load_sector('Matrizes e Incubatório',lambda:matrizes_sectors(banco,start,end,mode,grade),({},None)) if etapa in {'completa','matrizes'} else ({},None)
    from .mapa_calor_logistica import logistica_sectors
    references={date.fromisoformat(p['chave'])for p in periods}|set(pcp)|set(matrizes)
    logistics,logistics_latest=load_sector('Logística',lambda:logistica_sectors(banco,start,end,mode,grade,references),({},None)) if etapa in {'completa','logistica'} else ({},None)
    from .mapa_calor_fabrica import custos_fabrica
    factory_costs,factory_latest=load_sector('Fábrica de Ração',lambda:custos_fabrica(banco),([],None)) if etapa in {'completa','fabrica'} else ([],None)
    indexed={date.fromisoformat(p['chave']):p for p in periods}
    for day in set(pcp)|set(matrizes)|set(logistics):
        if day not in indexed:
            iso=day.isocalendar();label=day.strftime('%d/%m/%Y')if mode=='dia'else f'SEM{iso.week:02d}/{str(iso.year)[-2:]}'if mode=='semana'else str(day.year)if mode=='ano'else day.strftime('%m/%Y')
            indexed[day]={'chave':day.isoformat(),'rotulo':label,'lotes':0,'indicadores':[{'id':key,'nome':name,'meta':float(target),'unidade':unit,'decimais':decimals,**grade(None,target,key in {'ca','mortalidade','idade'})}for key,name,target,unit,decimals in METRICS]}
    for day,p in indexed.items():
        p['setores']=[{'id':'producao_frango','nome':'Produção de Frango','lotes':p['lotes'],'indicadores':p['indicadores']},*pcp.get(day,[]),*matrizes.get(day,[]),*logistics.get(day,[])]
    if etapa!='completa':
        for item in indexed.values():
            item['setores']=[sector for sector in item['setores'] if (etapa=='pcp' and sector['id'].startswith('pcp_')) or sector['id']=={'producao_frango':'producao_frango','matrizes':'matrizes','logistica':'logistica'}.get(etapa)]
    periods=[indexed[d]for d in sorted(indexed)]
    timestamps=[row['atualizado_em']for row in rows if row['atualizado_em']]+([pcp_latest]if pcp_latest else[])
    if matrizes_latest:timestamps.append(matrizes_latest)
    if logistics_latest:timestamps.append(logistics_latest)
    if factory_latest:timestamps.append(factory_latest)
    latest=max((t if t.tzinfo else t.replace(tzinfo=ZoneInfo('America/Sao_Paulo')) for t in timestamps),default=None)
    result={'ok':True,'etapa':etapa,'parcial':bool(unavailable),'indisponibilidades':unavailable,'admin':True,'setor':'Produção de Frango','visao':mode,'inicio':start.isoformat(),'fim':end.isoformat(),'atualizado_em':latest.isoformat()if latest else None,'periodos':periods,'custos_fabrica_racao':factory_costs,'regra':'CA, mortalidade, idade média e paradas: menor ou igual à meta é verde. Demais: maior ou igual. Desvio desfavorável relativo à meta até 1% amarelo; acima de 1% e abaixo de 3% laranja; a partir de 3% vermelho.','fonte':'Mesmas fórmulas e base do Desempenho Lotes Fechados, pela data de abate.'}

    with _CACHE_LOCK:
        if len(_CACHE)>=48:_CACHE.clear()
        _CACHE[cache_key]=(monotonic(),deepcopy(result))
    return result
