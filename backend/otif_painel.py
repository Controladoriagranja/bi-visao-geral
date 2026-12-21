"""OTIF por pedido: prazo de rota e quantidade, com encerramento confirmado por OC."""
from datetime import date,datetime,timedelta
from zoneinfo import ZoneInfo
from collections import defaultdict
from threading import Lock
import time
from otif_prazos import prazo
from otif_cargas_abertas import carregar_cargas,calcular_prazo
INICIO_MEDICAO=date(2026,11,1)
_CACHE={};LOCK=Lock()

def combine(rows,cuts,returns,closures,route_rows,config,coverage,end):
 orders={}
 for r in rows:
  key=(r['unidade'],r['pedido'],r['cliente'])
  order=orders.setdefault(key,{'unidade':r['unidade'],'pedido':r['pedido'],'cliente':r['cliente'],'cliente_nome':r['cliente_nome'],'ocs':{},'notas':set(),'peso_faturado':0,'cortes':0,'peso_devolvido':0,'sem_vinculo':r.get('sem_vinculo',False)})
  order['notas'].update(r['notas']);order['peso_faturado']+=float(r['peso_faturado']or 0)
  actual=closures.get((r['unidade'],r['oc']))
  if actual and(actual>end or actual<r['carregamento']):actual=None
  calculo={'unidade':r['unidade'],'oc':r['oc'],'carregamento':r['carregamento'],'rota':r['rota'],'entregas':r.get('entregas'),'encerramento':actual}
  calcular_prazo(calculo,set(r['canais']or[]),route_rows,config,end)
  order['ocs'][r['oc']]={'oc':r['oc'],'carregamento':r['carregamento'],'rota':r['rota'],'canal':calculo['canal'],'data_final':actual,'previsao':calculo['entrega_prevista'],'pendencia':calculo['pendencia_prazo']}
 for r in cuts:
  key=(r['unidade'],r['pedido'],r['cliente'])
  if key in orders:orders[key]['cortes']+=float(r['peso_corte']or 0)
 result=[]
 for key,o in orders.items():
  loads=list(o.pop('ocs').values());notes=o.pop('notas');finals=[r['data_final']for r in loads];closed=bool(loads)and all(finals)
  for note in notes:o['peso_devolvido']+=returns.get((o['unidade'],note,o['cliente']),0)
  deadline_missing=any(r['previsao']is None or r['pendencia'] for r in loads)
  on_time=None if not closed or deadline_missing else all(r['data_final']<=r['previsao']for r in loads)
  source_end=coverage.get(o['unidade'])
  quantity_covered=source_end is not None and all(r['carregamento']<=source_end for r in loads)
  in_full=None if o['sem_vinculo'] else False if o['cortes']>0 or o['peso_devolvido']>0 else True if closed and quantity_covered else None
  # An order still on the road is pending; it does not become delivered by inference.
  otif=None if not closed else False if on_time is False or in_full is False else True if on_time is True and in_full is True else None
  pending=[r['pendencia']for r in loads if r['pendencia']]
  if o['sem_vinculo']:pending.append('Carga sem pedido/NF vinculados no faturamento; conferir o vínculo')
  if not closed:pending.append('Aguardando Encerramento de Rota de todas as ordens de carga')
  if not quantity_covered:pending.append('Relatório de cortes ainda não cobre o carregamento')
  o.update(carregamento=min(r['carregamento']for r in loads),data_referencia=min(r['carregamento']for r in loads),data_prevista=max((r['previsao']for r in loads if r['previsao']),default=None),data_final=max((r['data_final']for r in loads if r['data_final']),default=None)if closed else None,
   oc=', '.join(sorted(r['oc']for r in loads)),rota=' / '.join(sorted({r['rota']for r in loads})),canal=' / '.join(sorted({r['canal']for r in loads if r['canal']})),
   cargas=loads,encerrado=closed,on_time=on_time,in_full=in_full,otif=otif,situacao='Pendente'if otif is None else'Atendeu'if otif else'Não atendeu',pendencia='; '.join(dict.fromkeys(pending)))
  result.append(o)
 return result

def read(banco,start,end,unit):
 with banco()as c:
  config={r['chave']:r['valor']for r in c.execute('SELECT chave,valor FROM logistica_html.otif_parametros').fetchall()}
  marco=c.execute('SELECT corte FROM logistica_html.monitoramento_config WHERE chave=1').fetchone()
  config['inicio_monitoramento']=str(marco['corte']) if marco else '2026-11-24'
  sources={'viagens':c.execute('SELECT unidade,max(fim) fim,max(atualizado_em) atualizado_em FROM logistica_html.otif_viagens_documentos GROUP BY unidade ORDER BY unidade').fetchall(),
   'cortes':c.execute('SELECT unidade,max(fim) fim,max(atualizado_em) atualizado_em FROM logistica_html.cortes_documentos GROUP BY unidade ORDER BY unidade').fetchall()}
  movement=c.execute("SELECT fonte,unidade,max(data) ultimo_movimento FROM logistica_html.fatos_atual WHERE fonte IN ('cargas','devolucoes')AND unidade IN ('10','111','180')AND data<=%s GROUP BY fonte,unidade ORDER BY unidade",[end]).fetchall()
  updated=c.execute('SELECT c.concluido_em FROM logistica_html.cargas c JOIN logistica_html.versao v ON v.carga_id=c.id').fetchone()
  for name,source in [('controle_frete','cargas'),('devolucoes','devolucoes')]:sources[name]=[{'unidade':r['unidade'],'ultimo_movimento':r['ultimo_movimento'],'atualizado_em':updated['concluido_em']if updated else None}for r in movement if r['fonte']==source]
  if start>end:return [],config,sources
  import json
  monitored,closures=carregar_cargas(c,end)
  all_loads=[r for r in monitored if r.get('carregamento') and (not unit or r['unidade']==unit)]
  payload=json.dumps([{k:r.get(k)for k in ('unidade','oc','carregamento','rota','entregas')}for r in all_loads],default=str)
  c.execute("SET LOCAL statement_timeout = '120s'")
  rows=c.execute("""WITH cargas AS MATERIALIZED(
    SELECT * FROM jsonb_to_recordset(%s::jsonb)AS x(unidade text,oc text,carregamento date,rota text,entregas numeric)),
   faturas_validas AS MATERIALIZED (
    SELECT uni,numero,pedido,cliente,nome_fantasia,vendedor,peso_kg,oc_principal
    FROM comercial_html.faturamento_cfop_atual WHERE pedido>0 AND peso_kg>0),
   faturas_oc AS MATERIALIZED (
    SELECT f.uni,f.numero,f.pedido,f.cliente,f.nome_fantasia,f.vendedor,f.peso_kg,f.oc_principal
    FROM (SELECT DISTINCT unidade,oc FROM cargas) c JOIN faturas_validas f
      ON f.uni=c.unidade::double precision AND f.oc_principal=c.oc
    WHERE f.pedido>0 AND f.peso_kg>0),
   notas AS MATERIALIZED(
    SELECT c.unidade,c.oc,c.carregamento,c.rota,c.entregas,f.numero::bigint::text nota
     FROM cargas c JOIN faturas_oc f ON f.uni=c.unidade::double precision AND f.oc_principal=c.oc
    UNION
    SELECT c.unidade,c.oc,c.carregamento,c.rota,c.entregas,f.nota
     FROM cargas c JOIN logistica_html.fatos_atual f ON f.fonte='fretes'AND f.unidade=c.unidade AND f.oc=c.oc WHERE f.nota~'^[0-9]+$'),
   faturamento AS MATERIALIZED (
    -- Resolve current versions by OC before joining individual notes. Joining
    -- the versioned view once per note revisits hundreds of old imports.
    SELECT * FROM faturas_oc
    UNION ALL
    -- Keep the original fallback for invoices without an OC. These rows are
    -- disjoint from the OC branch and still obey the current-version view.
    SELECT f.uni,f.numero,f.pedido,f.cliente,f.nome_fantasia,f.vendedor,f.peso_kg,f.oc_principal
    FROM (SELECT DISTINCT unidade,nota FROM notas) n
    JOIN faturas_validas f
      ON f.uni=n.unidade::double precision AND f.numero=n.nota::double precision
    WHERE f.pedido>0 AND f.peso_kg>0 AND coalesce(f.oc_principal,'') IN ('','0')
      AND NOT EXISTS (SELECT 1 FROM cargas c WHERE c.unidade=n.unidade AND c.oc=f.oc_principal))
   SELECT n.unidade,f.pedido::bigint::text pedido,f.cliente::bigint::text cliente,max(f.nome_fantasia)cliente_nome,
    n.oc,n.carregamento,n.rota,n.entregas,array_agg(DISTINCT f.numero::bigint::text)notas,
    array_agg(DISTINCT coalesce(v.canal,'Não identificado'))canais,sum(f.peso_kg)peso_faturado
   FROM notas n JOIN faturamento f ON f.uni=n.unidade::double precision AND f.numero=n.nota::double precision
   LEFT JOIN logistica_html.otif_vendedores_canais v ON v.codigo=f.vendedor::bigint::text
   WHERE f.pedido>0 AND f.peso_kg>0 AND(f.oc_principal=n.oc OR coalesce(f.oc_principal,'')IN('','0')) GROUP BY n.unidade,f.pedido,f.cliente,n.oc,n.carregamento,n.rota,n.entregas""",[payload]).fetchall()
  linked={(r['unidade'],r['oc'])for r in rows}
  rows.extend({**r,'pedido':'Sem vínculo (OC '+r['oc']+')','cliente':'','cliente_nome':'Pedido/NF não identificado','notas':[],'peso_faturado':0,'canais':[],'sem_vinculo':True}for r in all_loads if(r['unidade'],r['oc'])not in linked)
  cuts=c.execute('SELECT unidade,pedido,cliente,min(data_corte)data_corte,sum(peso_corte) peso_corte FROM logistica_html.otif_cortes_itens WHERE data_corte<=%s AND(qtd_corte>0 OR peso_corte>0)GROUP BY unidade,pedido,cliente',[end]).fetchall()
  returned=c.execute('SELECT unidade,nf_origem,cliente,sum(peso) peso FROM logistica_html.otif_devolucoes WHERE data<=%s AND peso>0 AND lower(tipo) NOT LIKE %s GROUP BY unidade,nf_origem,cliente',[end,'%te%rica%']).fetchall()
  route_rows=c.execute('SELECT rota,nome,localidade,atacado,varejo FROM logistica_html.otif_prazos_rotas').fetchall()
 coverage={r['unidade']:r['fim']for r in sources['cortes']}
 returns={(r['unidade'],r['nf_origem'],r['cliente']):float(r['peso'])for r in returned}
 result=combine(rows,cuts,returns,closures,route_rows,config,coverage,end)
 return [r for r in result if r['encerrado'] and r.get('data_referencia') and start<=r['data_referencia']<=end],config,sources

def cached_rows(banco,start,end):
 # A coleta publica diretamente no banco; atualizar o painel assim que a fonte mudar.
 with banco()as c:
  version=c.execute('''SELECT
   (SELECT max(atualizado_em) FROM logistica_html.otif_parametros)parametros,
   (SELECT max(atualizado_em) FROM logistica_html.otif_prazos_rotas)prazos,
   (SELECT max(atualizado_em) FROM logistica_html.cortes_documentos)cortes,
   (SELECT max(atualizado_em) FROM logistica_html.otif_viagens_documentos)viagens,
   (SELECT max(atualizado_em) FROM logistica_html.monitoramento_cargas_erp)cargas,
   (SELECT concluido_em FROM logistica_html.cargas c JOIN logistica_html.versao v ON v.carga_id=c.id)snapshot''').fetchone()
 key=(start,end,tuple(str(version[k])for k in ('cortes','viagens','cargas','snapshot','parametros','prazos')))
 with LOCK:cached=_CACHE.get(key)
 if cached and time.monotonic()-cached[0]<300:rows,config,sources=cached[1]
 else:
  rows,config,sources=read(banco,start,end,'')
  with LOCK:
   if len(_CACHE)>20:_CACHE.clear()
   _CACHE[key]=(time.monotonic(),(rows,config,sources))
 return rows,config,sources

def occurrence_summary(orders,types):
 counts={kind:set()for kind in ['Atraso','Corte','Devolução']};matching=set()
 for order in orders:
  if not order['encerrado']:continue
  key=(order['unidade'],order['pedido'],order['cliente'])
  for kind,has_failure in [('Atraso',order['on_time']is False),('Corte',order['cortes']>0),('Devolução',order['peso_devolvido']>0)]:
   if has_failure and(not types or kind in types):counts[kind].add(key);matching.add(key)
 return {'ocorrencias':[{'nome':kind,'pedidos':len(keys)}for kind,keys in counts.items()]},matching

def filtrar_motivos(rows,motivo):
 if not motivo:return rows
 selected=set(motivo.split(','))
 return [r for r in rows if r.get('encerrado') and r.get('otif') is False and (
  ('atraso' in selected and r.get('on_time') is False) or
  ('corte' in selected and (r.get('cortes') or 0)>0) or
  ('devolucao' in selected and (r.get('peso_devolvido') or 0)>0))]

def registrar(router,banco):
 from otif_eventos import registrar as registrar_eventos,resumo_por_ocs
 registrar_eventos(router,banco)
 from fastapi import Query
 @router.get('/otif/painel')
 def painel(inicio:date|None=None,fim:date|None=None,unidade:str=Query('',pattern='^(|__nenhum__|(?:10|111|180)(?:,(?:10|111|180))*)$'),canal:str=Query('',pattern='^(|__nenhum__|(?:Atacado|Varejo)(?:,(?:Atacado|Varejo))*)$'),situacao:str=Query('',pattern='^(|__nenhum__|(?:Pendente|Atendeu|Não atendeu)(?:,(?:Pendente|Atendeu|Não atendeu))*)$'),pagina:int=Query(1,ge=1),tamanho:int=Query(50,ge=1,le=200),ordenar:str=Query('carregamento',pattern='^(carregamento|pedido|cliente_nome|rota|canal|data_prevista|data_final|situacao)$'),desc:bool=True,criterio:str=Query('',pattern='^(|otif|nao_otif|no_prazo|sem_falta)$'),motivo:str=Query('',pattern='^(|__nenhum__|(?:corte|devolucao|atraso)(?:,(?:corte|devolucao|atraso))*)$')):
  cutoff=datetime.now(ZoneInfo('America/Sao_Paulo')).date()
  start=max(inicio or INICIO_MEDICAO,INICIO_MEDICAO);end=min(fim,cutoff)if fim else cutoff
  rows,config,sources=cached_rows(banco,start,end)
  rows=[r for r in rows if(not unidade or r['unidade']in unidade.split(','))and(not canal or r['canal']in canal.split(','))and(not situacao or r['situacao']in situacao.split(','))]
  if isinstance(motivo,str):rows=filtrar_motivos(rows,motivo)
  evaluated=[r for r in rows if r['encerrado']and r['otif']is not None];approved=sum(r['otif']is True for r in evaluated)
  def rate(field):
   eligible=[r[field]for r in rows if r['encerrado']and r[field]is not None];return sum(eligible)/len(eligible)if eligible else None
  summary={'pedidos':len(rows),'encerrados':sum(r['encerrado']for r in rows),'avaliados':len(evaluated),'atendidos':approved,'nao_atendidos':len(evaluated)-approved,'pendentes':len(rows)-len(evaluated),'otif':approved/len(evaluated)if evaluated else None,'on_time':rate('on_time'),'in_full':rate('in_full')}
  summary.update(no_prazo=sum(r['encerrado']and r['on_time']is True for r in rows),com_atraso=sum(r['encerrado']and r['on_time']is False for r in rows),
   sem_falta=sum(r['encerrado']and r['in_full']is True for r in rows),com_falta=sum(r['encerrado']and r['in_full']is False for r in rows),
   avaliaveis_prazo=sum(r['encerrado']and r['on_time']is not None for r in rows),avaliaveis_quantidade=sum(r['encerrado']and r['in_full']is not None for r in rows))
  def sort_key(r):
   value=r.get(ordenar)
   if ordenar=='pedido':value=(0,int(value))if value and value.isdigit()else(1,str(value or''))
   return(r.get(ordenar)is None,value or'')
  rows=sorted(rows,key=sort_key,reverse=desc)
  series={}
  for r in rows:
   day=r['data_referencia'];a=series.setdefault(day,{'data':day,'pedidos':0,'avaliados':0,'atendidos':0,'pendentes':0});a['pedidos']+=1
   if r['otif']is None:a['pendentes']+=1
   else:a['avaliados']+=1;a['atendidos']+=r['otif']is True
  criterios={'otif':lambda r:r['encerrado']and r['otif']is True,'nao_otif':lambda r:r['encerrado']and r['otif']is False,'no_prazo':lambda r:r['encerrado']and r['on_time']is True,'sem_falta':lambda r:r['encerrado']and r['in_full']is True}
  if isinstance(criterio,str)and criterio:rows=[r for r in rows if criterios[criterio](r)]
  selected_rows=[dict(r)for r in rows[(pagina-1)*tamanho:pagina*tamanho]]
  event_summary=resumo_por_ocs(banco,selected_rows,end)
  for r in selected_rows:
   events=[event_summary.get((r['unidade'],oc.strip()),{})for oc in r['oc'].split(',')]
   r.update(eventos_qtd=sum(e.get('qtd',0)for e in events),eventos_custos=sum(e.get('custos',0)for e in events),eventos_valor=sum(float(e.get('valor',0))for e in events))
  return {'ok':True,'inicio':start,'fim':end,'inicio_medicao':config['inicio_monitoramento'],'resumo':summary,'fontes':sources,
   'serie':[{**r,'otif':r['atendidos']/r['avaliados']if r['avaliados']else None}for _,r in sorted(series.items())],
   'dados':selected_rows,'total':len(rows),'pagina':pagina,'mais':pagina*tamanho<len(rows),
   'regra':'Somente pedidos com todas as OCs encerradas são exibidos. Cargas encerradas sem vínculo ou dados completos ficam pendentes de avaliação, sem entrar no percentual confirmado. OTIF = pedidos no prazo E sem falta documentada ÷ pedidos avaliáveis. Previsão = carregamento + prazo da rota/canal em dias corridos. Encerramento pela Data Final do evento Encerramento de Rota de todas as OCs. Corte ou devolução física com peso positivo indica falta. Sem Encerramento de Rota ou parâmetro, fica pendente e não é tratado como sucesso ou zero. Base de cargas compartilhada com Monitoramento Cargas: pendências da implantação e cargas novas; encerramentos até hoje são considerados. Somente pedidos com todas as OCs encerradas entram nesta análise.'}

 @router.get('/otif/detalhes')
 def detalhes(unidade:str=Query(...,pattern='^(10|111|180)$'),pedido:str=Query(...,pattern='^[0-9]{1,15}$'),cliente:str=Query(...,pattern='^[0-9]{1,15}$'),inicio:date|None=None,fim:date|None=None):
  from fastapi import HTTPException
  cutoff=datetime.now(ZoneInfo('America/Sao_Paulo')).date()
  start=max(inicio or INICIO_MEDICAO,INICIO_MEDICAO);end=min(fim,cutoff)if fim else cutoff
  rows,_,_=cached_rows(banco,start,end)
  order=next((r for r in rows if r['unidade']==unidade and r['pedido']==pedido and r['cliente']==cliente and r['otif']is False),None)
  if order is None:raise HTTPException(404,'Pedido não encontrado entre os Não OTIF deste período.')
  ocs=[v.strip()for v in order['oc'].split(',')if v.strip()]
  with banco()as c:
   products=c.execute("""SELECT f.numero::bigint::text nota,f.produto::bigint::text produto,max(f.descricao_produto) descricao,
    max(f.um) unidade_medida,sum(f.volumes) volumes,sum(f.peso_kg)peso_faturado
    FROM comercial_html.faturamento_cfop_atual f WHERE f.uni=%s AND f.pedido=%s AND f.cliente=%s
    AND f.numero IN(SELECT numero FROM comercial_html.faturamento_cfop_atual WHERE oc_principal=ANY(%s) UNION SELECT DISTINCT nota::double precision FROM logistica_html.fatos_atual
     WHERE fonte='fretes'AND unidade=%s AND oc=ANY(%s)AND nota~'^[0-9]+$') AND f.peso_kg>0
    GROUP BY f.numero,f.produto ORDER BY f.numero,f.produto""",[int(unidade),int(pedido),int(cliente),ocs,unidade,ocs]).fetchall()
   notes=list({r['nota']for r in products})
   cuts=c.execute("""SELECT produto,descricao,status,data_corte,qtd_original,qtd_atual,qtd_corte,peso_corte
    FROM logistica_html.otif_cortes_itens WHERE unidade=%s AND pedido=%s AND cliente=%s AND data_corte<=%s
    AND(qtd_corte>0 OR peso_corte>0)ORDER BY data_corte,produto,ordem""",[unidade,pedido,cliente,end]).fetchall()
   returns=c.execute("""SELECT data,nf_origem,nota,pedido,peso,tipo,motivo,observacao FROM logistica_html.otif_devolucoes
    WHERE unidade=%s AND cliente=%s AND nf_origem=ANY(%s)AND data<=%s AND peso>0 AND lower(tipo)NOT LIKE %s
    ORDER BY data,nf_origem,ordem""",[unidade,cliente,notes,end,'%te%rica%']).fetchall()
   loads=[dict(r) for r in order['cargas']]
   config={r['chave']:r['valor']for r in c.execute('SELECT chave,valor FROM logistica_html.otif_parametros').fetchall()}
   routes=c.execute('SELECT rota,nome,localidade,atacado,varejo FROM logistica_html.otif_prazos_rotas').fetchall()
   events=c.execute("""SELECT oc,descricao,data_inicial,data_final,hora_chegada,hora_saida,observacao FROM logistica_html.otif_viagens_eventos
    WHERE unidade=%s AND oc=ANY(%s)AND data_final<=%s AND upper(regexp_replace(trim(descricao),'[[:space:]]+',' ','g')) IN ('ENCERRAR','ENCERRAMENTO','ENCERRAMENTO DE ROTA') ORDER BY oc,data_final,ordem""",[unidade,ocs,end]).fetchall()
  for load in loads:
   forecast={'data_prevista':load['previsao'].isoformat()if load.get('previsao')else None}
   load['data_prevista']=forecast['data_prevista']
   actual=max((r['data_final']for r in events if r['oc']==load['oc']and r['data_final']>=load['carregamento']),default=None)
   load['data_final']=actual
   load['dias_atraso']=max(0,(actual-date.fromisoformat(forecast['data_prevista'])).days)if actual and forecast['data_prevista']else None
  return {'ok':True,'pedido':order,'produtos':products,'cortes':cuts,'devolucoes':returns,'cargas':loads,'encerramentos':events,
   'observacao_produtos':'Produtos e pesos faturados, conforme as notas vinculadas ao pedido. Não representam confirmação individual de recebimento.',
   'observacao_devolucoes':'A devolução é registrada por nota fiscal; a origem não informa quais produtos foram devolvidos.'}

 @router.get('/otif/detalhes-tabela')
 def detalhes_tabela(inicio:date|None=None,fim:date|None=None,unidade:str=Query('',pattern='^(|__nenhum__|(?:10|111|180)(?:,(?:10|111|180))*)$'),canal:str=Query('',pattern='^(|__nenhum__|(?:Atacado|Varejo)(?:,(?:Atacado|Varejo))*)$'),tipo:str=Query('',pattern='^(|(?:Atraso|Corte|Devolução)(?:,(?:Atraso|Corte|Devolução))*)$'),ano:str=Query('',pattern='^(|__nenhum__|[0-9]{4}(?:,[0-9]{4})*)$'),mes:str=Query('',pattern='^(|__nenhum__|(?:[1-9]|1[0-2])(?:,(?:[1-9]|1[0-2]))*)$'),dia:str=Query('',pattern='^(|__nenhum__|(?:[1-9]|[12][0-9]|3[01])(?:,(?:[1-9]|[12][0-9]|3[01]))*)$'),pagina:int=Query(1,ge=1),tamanho:int=Query(100,ge=1,le=200)):
  import json
  from collections import defaultdict
  cutoff=datetime.now(ZoneInfo('America/Sao_Paulo')).date()
  start=max(inicio or INICIO_MEDICAO,INICIO_MEDICAO);end=min(fim,cutoff)if fim else cutoff
  base,config,_=cached_rows(banco,start,end)
  orders=[r for r in base if r['encerrado']and r['otif']is False and(not unidade or r['unidade']in unidade.split(','))and(not canal or r['canal']in canal.split(','))]
  date_filters={'year':ano if isinstance(ano,str)else'','month':mes if isinstance(mes,str)else'','day':dia if isinstance(dia,str)else''}
  orders=[r for r in orders if all(not value or(r.get('carregamento')and str(getattr(r['carregamento'],part))in value.split(','))for part,value in date_filters.items())]
  resumo,_=occurrence_summary(orders,[])
  _,matching=occurrence_summary(orders,tipo.split(',')if tipo else [])
  orders=[r for r in orders if(r['unidade'],r['pedido'],r['cliente'])in matching]
  orders.sort(key=lambda r:(r.get('carregamento')or date.min,r['unidade'],r['pedido'],r['cliente']),reverse=True)
  # Query one batch of orders instead of one request/query per order.
  batch=orders[(pagina-1)*tamanho:pagina*tamanho];flat=[]
  if batch:
   keys=json.dumps([{'unidade':r['unidade'],'pedido':r['pedido'],'cliente':r['cliente'],'ocs':[v.strip()for v in r['oc'].split(',')if v.strip()]}for r in batch])
   key_cte="WITH k AS(SELECT * FROM jsonb_to_recordset(%s::jsonb)AS x(unidade text,pedido text,cliente text,ocs text[])) "
   with banco()as c:
    products=c.execute(key_cte.rstrip()+""", notas AS MATERIALIZED(
     SELECT k.unidade,k.pedido,k.cliente,n.oc,f.numero::bigint::text nota
      FROM k CROSS JOIN LATERAL unnest(k.ocs)AS n(oc)
      JOIN comercial_html.faturamento_cfop_atual f ON f.oc_principal=n.oc AND f.uni=k.unidade::double precision
       AND f.pedido=k.pedido::double precision AND f.cliente=k.cliente::double precision AND f.peso_kg>0
     UNION
     SELECT k.unidade,k.pedido,k.cliente,z.oc,z.nota FROM k JOIN logistica_html.fatos_atual z
      ON z.fonte='fretes'AND z.unidade=k.unidade AND z.oc=ANY(k.ocs) WHERE z.nota~'^[0-9]+$')
    SELECT n.unidade,n.pedido,n.cliente,n.oc,f.numero::bigint::text nota,f.produto::bigint::text produto,
     max(f.descricao_produto)descricao,max(f.um)um,sum(f.volumes)volumes,sum(f.peso_kg)peso
     FROM notas n JOIN faturamento f ON f.uni=n.unidade::double precision AND f.numero=n.nota::double precision
      AND f.pedido=n.pedido::double precision AND f.cliente=n.cliente::double precision AND f.peso_kg>0
      AND(f.oc_principal=n.oc OR coalesce(f.oc_principal,'')IN('','0'))
     GROUP BY n.unidade,n.pedido,n.cliente,n.oc,f.numero,f.produto""",[keys]).fetchall()
    cuts=c.execute(key_cte+"""SELECT t.* FROM k JOIN logistica_html.otif_cortes_itens t USING(unidade,pedido,cliente)
     WHERE t.data_corte<=%s AND(t.qtd_corte>0 OR t.peso_corte>0)ORDER BY t.data_corte,t.ordem""",[keys,end]).fetchall()
    returned=c.execute(key_cte+"""SELECT k.pedido pedido_otif,t.* FROM k JOIN logistica_html.otif_devolucoes t USING(unidade,cliente)
     WHERE t.data<=%s AND t.peso>0 AND lower(t.tipo)NOT LIKE %s ORDER BY t.data,t.ordem""",[keys,end,'%te%rica%']).fetchall()
    loads=[{**load,'unidade':o['unidade'],'pedido':o['pedido'],'cliente':o['cliente']}for o in batch for load in o['cargas']]
    events=c.execute(key_cte+"""SELECT k.unidade,k.pedido,k.cliente,t.oc,max(t.data_final)data_final FROM k
     JOIN logistica_html.otif_viagens_eventos t ON t.unidade=k.unidade AND t.oc=ANY(k.ocs)
     WHERE t.data_final<=%s AND upper(regexp_replace(trim(t.descricao),'[[:space:]]+',' ','g')) IN ('ENCERRAR','ENCERRAMENTO','ENCERRAMENTO DE ROTA')GROUP BY k.unidade,k.pedido,k.cliente,t.oc""",[keys,end]).fetchall()
    route_rows=c.execute('SELECT rota,nome,localidade,atacado,varejo FROM logistica_html.otif_prazos_rotas').fetchall()
    by_order=defaultdict(list)
    for product in products:by_order[(product['unidade'],product['pedido'],product['cliente'])].append(product)
    returned=[r for r in returned if r['nf_origem']in{v['nota']for v in by_order[(r['unidade'],r['pedido_otif'],r['cliente'])]}]
    return_keys=json.dumps([{'id':str(r['ordem']),'unidade':r['unidade'],'nota':r['nota'],'cliente':r['cliente']}for r in returned if str(r['nota']).isdigit()])
    return_items=c.execute("""WITH k AS(SELECT * FROM jsonb_to_recordset(%s::jsonb)AS x(id text,unidade text,nota text,cliente text))
     SELECT k.id,k.unidade,k.nota,k.cliente,f.produto::bigint::text produto,max(f.descricao_produto)descricao,max(f.um)um,
      abs(sum(f.volumes))volumes,abs(sum(f.peso_kg))peso FROM k JOIN comercial_html.faturamento_cfop_atual f
      ON f.uni=k.unidade::double precision AND f.numero=k.nota::double precision AND f.cliente=k.cliente::double precision
     WHERE f.peso_kg<0 AND f.data::date<=%s GROUP BY k.id,k.unidade,k.nota,k.cliente,f.produto""",[return_keys,end]).fetchall()if return_keys!='[]'else[]
   note_orders=defaultdict(set)
   for item in products:note_orders[(item['unidade'],item['cliente'],item['nota'])].add(item['pedido'])
   grouped_returns=defaultdict(list)
   for item in return_items:grouped_returns[item['id']].append(item)
   event_map={(r['unidade'],r['pedido'],r['cliente'],r['oc']):r['data_final']for r in events}
   for order in batch:
    key=(order['unidade'],order['pedido'],order['cliente']);common={k:order[k]for k in ['unidade','pedido','cliente','cliente_nome','oc','rota','canal']}
    def add(kind,**values):
     if tipo and kind not in tipo.split(','):return
     record={**common,'tipo':kind,'produto':None,'descricao':None,'quantidade':None,'um':None,'volumes':None,'peso':None,'nota':None,'dias_atraso':None,'motivo':'','observacao':'',**values}
     flat.append(record)
    for cut in cuts:
     if(cut['unidade'],cut['pedido'],cut['cliente'])==key:
      add('Corte',produto=cut['produto'],descricao=cut['descricao'],quantidade=cut['qtd_corte'],peso=cut['peso_corte'],motivo='Corte de produtos',observacao='Quantidade conforme relatório de corte. Volumes não informados na origem.')
    for ret in returned:
     if(ret['unidade'],ret['pedido_otif'],ret['cliente'])!=key:continue
     items=grouped_returns[str(ret['ordem'])]
     reconciled=items and len(note_orders[(ret['unidade'],ret['cliente'],ret['nf_origem'])])==1 and all(item['produto']in{v['produto']for v in by_order[key]}for item in items)and abs(sum(float(v['peso'])for v in items)-float(ret['peso']))<0.011
     # Only attribute returned weight to a SKU when the return NF matches the physical return total.
     if reconciled:
      for item in items:add('Devolução',produto=item['produto'],descricao=item['descricao'],volumes=item['volumes'],peso=item['peso'],um=item['um'],nota=ret['nota'],motivo=ret['motivo']or'Devolução física',observacao=ret['observacao'])
     else:add('Devolução',descricao='Produto não identificado na devolução',peso=ret['peso'],nota=ret['nota'],motivo=ret['motivo']or'Devolução física',observacao=ret['observacao']+' · Sem itens CFOP conciliados com o peso da devolução.')
    if order['on_time']is False:
     for load in loads:
      if(load['unidade'],load['pedido'],load['cliente'])!=key:continue
      forecast=load['previsao'].isoformat()if load.get('previsao')else None
      actual=event_map.get((*key,load['oc']))
      if not forecast or not actual or actual<=date.fromisoformat(forecast):continue
      days=(actual-date.fromisoformat(forecast)).days
      items=[v for v in by_order[key]if v['oc']==load['oc']]
      for item in items or[{}]:add('Atraso',oc=load['oc'],rota=load['rota'],produto=item.get('produto'),descricao=item.get('descricao','Produtos não identificados no CFOP'),volumes=item.get('volumes'),peso=item.get('peso'),um=item.get('um'),nota=item.get('nota'),dias_atraso=days,motivo='Encerramento após o prazo previsto',observacao='Prevista: '+date.fromisoformat(forecast).strftime('%d/%m/%Y')+' · Encerramento: '+actual.strftime('%d/%m/%Y')+' · Peso e volumes faturados.')
  return {'ok':True,'resumo':resumo,'dados':flat,'pedidos_total':len(orders),'pedidos_carregados':min(pagina*tamanho,len(orders)),'mais':pagina*tamanho<len(orders),'fim':end,'inicio':start}
