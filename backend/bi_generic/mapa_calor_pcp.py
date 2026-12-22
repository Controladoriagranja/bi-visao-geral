"""Adaptador somente leitura: reaproveita os cálculos oficiais do comparativo PCP."""
from datetime import date,timedelta
from collections import defaultdict
from .mapa_calor_meta_aves import meta_media_calendario
from pcp_comparativo import calcular_cirurgico,calcular_eficiencia,MOVIMENTOS_DISTINTOS,limite_dados

def period_key(d,mode):
    return d.replace(month=1,day=1)if mode=='ano'else d if mode=='dia'else d-timedelta(days=d.weekday())if mode=='semana'else d.replace(day=1)

def dias_operacionais(period,mode,start,end):
    first=max(period,start)
    if mode=='ano':last=period.replace(month=12,day=31)
    elif mode=='dia':last=period
    elif mode=='semana':last=period+timedelta(days=6)
    else:last=(period.replace(day=28)+timedelta(days=4)).replace(day=1)-timedelta(days=1)
    last=min(last,end)
    return [first+timedelta(days=i) for i in range(max(0,(last-first).days+1)) if (first+timedelta(days=i)).weekday()!=6]


def _cirurgico_rows(rows, field):
    """The official calculator uses float accumulators; psycopg numeric is Decimal."""
    return [{**row, field: float(row[field]) if row.get(field) is not None else None}
            for row in rows]


def pcp_sectors(banco,start,end,mode,grade):
    end=min(end,limite_dados())
    with banco()as c:
        c.execute('SET LOCAL max_parallel_workers_per_gather=0')
        daily=c.execute("SELECT data,empresa,secao,descricao,codigo,sum(quantidade) quantidade FROM pcp.diario_industria WHERE data BETWEEN %s AND %s AND empresa='Real Alimentos' GROUP BY data,empresa,secao,descricao,codigo",(start,end)).fetchall()
        shifts=c.execute("SELECT data,empresa,turno_codigo,secao,descricao,codigo,sum(quantidade) quantidade FROM pcp.diario_industria_turnos WHERE data BETWEEN %s AND %s AND empresa='Ave Nova' GROUP BY data,empresa,turno_codigo,secao,descricao,codigo",(start,end)).fetchall()
        moves=c.execute(MOVIMENTOS_DISTINTOS,(start,end)).fetchall()
        products=c.execute("SELECT empresa,codigo,max(descricao) descricao,1 prioridade FROM pcp.diario_industria WHERE secao='Produção' AND codigo IS NOT NULL GROUP BY empresa,codigo UNION ALL SELECT empresa,codigo,max(descricao),2 FROM pcp.diario_industria_turnos WHERE secao='Produção' AND codigo IS NOT NULL GROUP BY empresa,codigo").fetchall()
        heads=c.execute("SELECT data,empresa,secao,descricao,max(quantidade) quantidade FROM pcp.diario_industria WHERE data BETWEEN %s AND %s AND secao IN ('Abate - Total','Recepção de Aves Vivas') AND descricao IN ('Cabeças','Mortos Transporte (Cab)') GROUP BY data,empresa,secao,descricao",(start,end)).fetchall()
        calendar_shifts=c.execute("SELECT data,empresa,turno_codigo,secao,max(quantidade) quantidade FROM pcp.diario_industria_turnos WHERE data BETWEEN %s AND %s AND descricao='Cabeças' AND secao IN ('Abate - Total','Recepção de Aves Vivas') GROUP BY data,empresa,turno_codigo,secao",(start,end)).fetchall()
        weighings=c.execute("SELECT data_abate,empresa,pesagem,dt_tara,hr_tara FROM pcp.movimento_geral_pesagem WHERE data_abate BETWEEN %s AND %s AND dt_tara IS NOT NULL AND operacao='ENTRADA DE AVES VIVAS'",(start,end)).fetchall()
        targets=c.execute("SELECT referencia_mes,indicador_codigo,valor_meta FROM pcp.metas WHERE ativo=true AND tela='calendario_producao_produtividade' AND referencia_mes BETWEEN %s AND %s",(start.replace(day=1),end)).fetchall()
        stops=c.execute("SELECT data,unidade,turno_filtro,sum(minutos) minutos FROM pcp.paradas_producao WHERE data BETWEEN %s AND %s GROUP BY data,unidade,turno_filtro",(start,end)).fetchall()
        coverage=c.execute("SELECT unidade,turno_filtro,inicio,fim FROM pcp.paradas_producao_cargas WHERE status='OK'AND inicio<=%s AND fim>=%s",(end,start)).fetchall()
        latest=c.execute("SELECT max(importado_em) ultima FROM pcp.diario_industria WHERE data BETWEEN %s AND %s",(start,end)).fetchone()['ultima']
        weighing_latest=c.execute("SELECT max(importado_em) ultima FROM pcp.movimento_geral_pesagem WHERE data_abate BETWEEN %s AND %s",(start,end)).fetchone()['ultima']
        latest=max((v for v in (latest,weighing_latest) if v is not None),default=None)
    daily = _cirurgico_rows(daily, 'quantidade')
    shifts = _cirurgico_rows(shifts, 'quantidade')
    moves = _cirurgico_rows(moves, 'peso_liquido_mov')
    calculated=calcular_cirurgico(daily,shifts,moves,products,agrupar_ano=True)if mode=='ano'else calcular_cirurgico(daily,shifts,moves,products)
    yields={}
    blocks=calculated['anual'if mode=='ano'else'dias'if mode=='dia'else'semanal'if mode=='semana'else'mensal']
    for block in blocks:
        d=date(int(block['ano']),1,1)if mode=='ano'else block['data']if mode=='dia'else block['inicio']if mode=='semana'else date.fromisoformat(block['mes']+'-01')
        yields[period_key(d,mode)]=block['valores']
    efficiency=calcular_eficiencia(heads,weighings,start,end)['dias']if start<=end else []
    grouped=defaultdict(list)
    for row in efficiency:grouped[period_key(row['data'],mode),row['unidade']].append(row)
    target_index={(str(r['referencia_mes'])[:10],r['indicador_codigo']):float(r['valor_meta'])for r in targets}
    stop_index={(r['data'],r['unidade'],r['turno_filtro']):float(r['minutos'])for r in stops}
    shift_heads=defaultdict(dict)
    for r in shifts:
        if r['descricao']=='Cabeças' and r['secao']in ('Abate - Total','Recepção de Aves Vivas') and str(r['turno_codigo'])in ('1','2'):
            shift_heads[r['data'],str(r['turno_codigo'])][r['secao']]=float(r['quantidade']or 0)
    result=defaultdict(list)
    for period in sorted(set(yields)|{k[0]for k in grouped}):
        for column,uid,title,rate in [('10','10','PCP — Ave Nova',11500),('1','10','PCP — Ave Nova — 1º turno',11500),('2','10','PCP — Ave Nova — 2º turno',11500),('111','111','PCP — Real Alimentos',12000)]:
            rows=grouped.get((period,uid),[])
            if column in ('1','2'):
                rows=[{'data':d,'cabecas':v.get('Abate - Total',v.get('Recepção de Aves Vivas',0)),'tempo_real_horas':None}for (d,t),v in shift_heads.items()if t==column and period_key(d,mode)==period and v.get('Abate - Total',v.get('Recepção de Aves Vivas',0))>0]
            count=len(rows)
            calendar_days=dias_operacionais(period,mode,start,end);media_days=len(calendar_days)
            operational_rows=[r for r in rows if r['data']in calendar_days]
            qty=sum(float(r['cabecas'])for r in operational_rows)
            period_values=yields.get(period,{}).get(column)or[None]*14
            yield_value=period_values[13]
            condemnation_value=period_values[10]
            speeds=[r for r in operational_rows if r['tempo_real_horas'] is not None and r['tempo_real_horas']>0]
            speed=sum(float(r['cabecas'])for r in speeds)/sum(float(r['tempo_real_horas'])for r in speeds)if speeds else None
            covered=bool(calendar_days) and all(any(c['unidade']==uid and c['turno_filtro']==(column if column in ('1','2')else'todos') and c['inicio']<=d<=c['fim']for c in coverage)for d in calendar_days)
            avg_stops=sum(stop_index.get((d,uid,column if column in ('1','2')else'todos'),0)for d in calendar_days)/media_days if covered else None
            planned=[];missing=False
            for d in calendar_days:
                if d.weekday()==6:continue
                suffix=['SEG','TER','QUA','QUI','SEX','SAB'][d.weekday()];month=str(d.replace(day=1))
                codes=['PROD_AN_T'+column+'_'+suffix]if column in ('1','2')else ['PROD_AN_T1_'+suffix,'PROD_AN_T2_'+suffix]if uid=='10'else['PROD_RA_'+suffix]
                values=[target_index.get((month,code))for code in codes]
                # O calendário soma somente as metas cadastradas (sábado pode ter só T1).
                prefix='PROD_AN_'if uid=='10'else'PROD_RA_'
                if not any(ref==month and code.startswith(prefix)for ref,code in target_index):missing=True
                else:planned.extend(v for v in values if v is not None)
            meta_heads=sum(planned)if planned and not missing else None
            birds_target=meta_media_calendario(column,period,mode,start,end,heads,calendar_shifts,target_index) if column in ('10','111') else None
            specs=[('rendimento','Rendimento',yield_value*100 if yield_value is not None else None,72.2,'%',2,'Rendimento Comercial do Comparativo x Cirúrgico; somas dos componentes, sem média simples.'),('paradas','Paradas de produção',avg_stops,60 if column=='10'else 30,'min/dia'if column=='10'else'min/turno',1,'Minutos acumulados de segunda a sabado divididos pelos mesmos dias decorridos no periodo ate D-1; domingos excluidos. Geral Ave Nova: 60 min/dia; cada turno e Real: 30 min. Cobertura incompleta fica sem dados.'),('velocidade','Velocidade da linha',speed,rate,'aves/h',0,'Cabeças divididas pelas horas válidas; mesma apuração da Eficiência de Abate do PCP. Por turno: sem dados, pois a fonte de horários não discrimina os turnos.'),('produtividade','Produtividade',qty/meta_heads*100 if meta_heads and operational_rows else None,100,'%',2,'Aves realizadas de segunda a sabado divididas pela soma das metas dos mesmos dias decorridos ate D-1, incluindo sabados sem abate. Meta do período: '+(f'{meta_heads:,.0f} aves'if meta_heads else'base não disponível')+'.'),('aves_media','Aves médias por dia',qty/media_days if operational_rows and media_days else None,(birds_target['meta_media'] if birds_target else meta_heads/media_days if meta_heads is not None and media_days else None),'aves/dia',0,'Realizado preservado conforme a apuração atual. Meta = meta total do Calendário de Produção / dias distintos com aves abatidas > 0 da própria empresa, no período até D-1. Ave Nova considera os turnos produzidos e a referência SAB quando apenas o primeiro turno produz. Sem dias produzidos: Sem dados.')]
            specs.append(('condenacao','% Cond (Tot+Par Quilos)',condemnation_value*100 if condemnation_value is not None else None,3,'%',2,'Peso condenado total e parcial dividido pelo peso vivo de referência × 100. Mesma apuração do Comparativo x Cirúrgico Geral, consolidada pelas somas dos componentes até D−1. Quanto menor, melhor.'))
            if column in ('1','2'):specs=[spec for spec in specs if spec[0]!='velocidade']
            result[period].append({'id':'pcp_'+column,'nome':title,'dias_com_abate':count,'dias_media':media_days,'dias_meta':media_days,'datas_media':[d.isoformat()for d in calendar_days],'aves_realizadas_media':qty if operational_rows else None,'meta_aves_periodo':meta_heads,'data_limite':end.isoformat(),'indicadores':[{'id':key,'nome':name,'meta':target,'unidade':unit,'decimais':dec,'formula':formula,**(grade(value,target,key in {'paradas','condenacao'})if target is not None and target>0 else grade(None,1,key in {'paradas','condenacao'}))}for key,name,value,target,unit,dec,formula in specs]})
            if birds_target is not None:
                result[period][-1]['aves_media_calendario']=birds_target
            if speed is None and operational_rows and column not in ('1','2'):
                indicator=next(i for i in result[period][-1]['indicadores'] if i['id']=='velocidade')
                missing=[r['data'].isoformat() for r in operational_rows if r.get('data_tara') is None]
                if missing:
                    indicator.update(situacao='Aguardando pesagens',motivo_sem_dados='Falta horario de tara valido no Movimento Geral de Pesagem.',datas_sem_pesagem=missing)
    return result,latest

