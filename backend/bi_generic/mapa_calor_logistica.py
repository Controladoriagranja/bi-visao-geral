"""OTIF da Visao Geral: mesma base e elegibilidade do painel de Logistica."""
from datetime import datetime
from zoneinfo import ZoneInfo
from collections import defaultdict
from otif_painel import cached_rows,INICIO_MEDICAO
from .mapa_calor_pcp import period_key


def agregar_otif(rows,periods,mode,end,grade):
    grouped=defaultdict(list)
    for row in rows:
        day=row.get('data_referencia')
        if row.get('encerrado') and day is not None and day<=end:grouped[period_key(day,mode)].append(row)
    result={}
    for period in sorted(set(periods)|set(grouped)):
        orders=grouped.get(period,[])
        evaluated=[r for r in orders if r.get('otif') is not None]
        approved=sum(r['otif'] is True for r in evaluated)
        value=approved/len(evaluated)*100 if evaluated else None
        status=grade(value,95)
        if value is None:status['situacao']='Sem pedidos avaliáveis'
        metric={'id':'otif','nome':'OTIF','meta':95,'unidade':'%','decimais':2,
                'formula':'Pedidos no prazo e sem falta documentada / pedidos avaliáveis × 100. Mesma regra do painel de Logística; somente pedidos com todas as OCs encerradas e avaliação definida. Pendências ficam fora do percentual.',
                'pedidos_avaliados':len(evaluated),'pedidos_atendidos':approved,**status}
        result[period]=[{'id':'logistica','nome':'Logística','data_limite':end.isoformat(),
                         'pedidos':len(orders),'pedidos_avaliados':len(evaluated),
                         'pedidos_atendidos':approved,'pedidos_pendentes':len(orders)-len(evaluated),
                         'indicadores':[metric]}]
    return result


def logistica_sectors(banco,start,end,mode,grade,periods=()):
    first=max(start,INICIO_MEDICAO)
    if first>end:
        result=agregar_otif([],periods,mode,end,grade)
        return adicionar_complementos(banco,result,start,end,mode,grade),None
    rows,_,sources=cached_rows(banco,first,end)
    rows=[r for r in rows if r.get('data_referencia') and first<=r['data_referencia']<=end]
    timestamps=[r.get('atualizado_em') for source in sources.values() for r in source if r.get('atualizado_em')]
    timestamps=[datetime.fromisoformat(t) if isinstance(t,str)else t for t in timestamps]
    latest=max((t if t.tzinfo else t.replace(tzinfo=ZoneInfo('America/Sao_Paulo'))for t in timestamps),default=None)
    result=agregar_otif(rows,periods,mode,end,grade)
    return adicionar_complementos(banco,result,start,end,mode,grade),latest


def adicionar_complementos(banco,result,start,end,mode,grade):
    from .mapa_calor_complemento import consultar_complementos,metrica_complemento
    from .mapa_calor_diarias import consultar_diarias,metrica_diarias
    amounts=consultar_complementos(banco,start,end,mode)
    daily=consultar_diarias(banco,start,end,mode)
    for period in set(result)|set(amounts)|set(daily):
        if period not in result:
            result.update(agregar_otif([], [period], mode, end, grade))
        result[period][0]['indicadores'].append(metrica_complemento(amounts.get(period),grade))
        result[period][0]['indicadores'].append(metrica_diarias(daily.get(period)))
    return result
