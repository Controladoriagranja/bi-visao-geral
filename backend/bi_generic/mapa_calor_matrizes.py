"""Indicadores de Matrizes: mesmas bases e razões do relatório existente."""
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
import json
import re
from collections import defaultdict
from psycopg import sql

EXCLUDED={'id','processo','carregado_em','periodo_inicio','periodo_fim','data_inicial','data_final','descricao','resumido','empresa_unidade'}

def numeric(v):
    if v is None or v=='':return None
    try:
        s=str(v).strip().replace(' ','').replace('%','')
        if ',' in s:s=s.replace('.','').replace(',','.')
        elif re.fullmatch(r'-?\d{1,3}(\.\d{3})+',s):s=s.replace('.','')
        d=Decimal(s)
        return d if d.is_finite() else None
    except InvalidOperation:return None

def day(v):
    if isinstance(v,datetime):return v.date()
    if isinstance(v,date):return v
    for fmt in ('%Y-%m-%d','%d/%m/%Y','%d/%m/%y'):
        try:return datetime.strptime(str(v)[:10],fmt).date()
        except ValueError:pass
    return None

def period(d,mode):
    return d.replace(month=1,day=1) if mode=='ano' else d if mode=='dia' else d-timedelta(days=d.weekday()) if mode=='semana' else d.replace(day=1)

def annual_numeric(value):
    # PostgreSQL numerics are already numbers. Only text may contain thousands separators.
    if isinstance(value, (Decimal, int, float)) and not isinstance(value, bool):
        number = Decimal(str(value))
        return number if number.is_finite() else None
    return numeric(value)

def ratio(rows,num,den,parse=numeric):
    valid=[(parse(r.get(num)),parse(r.get(den)))for r in rows]
    valid=[(a,b)for a,b in valid if a is not None and b is not None and b>0]
    return sum((a for a,b in valid),Decimal(0))/sum((b for a,b in valid),Decimal(0))*100 if valid else None

def weighted(rows,key,weight,parse=numeric):
    valid=[(parse(r.get(key)),parse(r.get(weight)))for r in rows]
    valid=[(a,b)for a,b in valid if a is not None and b is not None and b>0]
    return sum((a*b for a,b in valid),Decimal(0))/sum((b for a,b in valid),Decimal(0)) if valid else None

def matrizes_sectors(banco,start,end,mode,grade):
    grouped=defaultdict(lambda:defaultdict(list));latest=None
    for table,event in [('granja','data'),('eclosao','eclosao'),('incubacao','data_incubacao')]:
        # Eclosão usa data textual; a normalização abaixo replica o frontend.
        query=sql.SQL('SELECT * FROM matrizes.{}').format(sql.Identifier(table))
        with banco()as c:records=c.execute(query).fetchall()
        seen={}
        for row in records:
            d=day(row.get(event));lot=str(row.get('cab_lote')or row.get('lote')or'').strip()
            if not d or not start<=d<=end or not lot or re.match(r'^(total|subtotal)\b',lot,re.I):continue
            key=json.dumps([(k,row[k])for k in sorted(row)if k not in EXCLUDED and not re.search('powerbi|embriodiagnostico_periodo',k)],default=str,ensure_ascii=False)
            old=seen.get(key)
            if old is None or str(row.get('carregado_em')or'')>=str(old.get('carregado_em')or''):seen[key]=row
        for row in seen.values():
            d=day(row[event]);grouped[period(d,mode)][table].append(row)
            stamp=row.get('carregado_em')
            if stamp and (latest is None or stamp>latest):latest=stamp
    result={}
    for d,tables in grouped.items():
        values=[]
        for ident,name,table,num,den,std,formula in [
            ('eclosao','% Eclosão','eclosao','nascidos','quantid','eclosao_std','SUM(nascidos) ÷ SUM(quantid) × 100; STD ponderado pelos ovos incubados.'),
            ('producao_ovos','% Produção de Ovos','granja','prod_real_pct','saldo_femeas','prod_std_pct','Produção: SUM(prod_real_pct × saldo_femeas) ÷ SUM(saldo_femeas válido). STD: SUM(prod_std_pct × saldo_femeas) ÷ SUM(saldo_femeas válido). Média ponderada pelo saldo de fêmeas; mesma regra de SOMARPRODUTO / SOMA.')]:
            rows=tables.get(table,[])
            parse=annual_numeric if mode=='ano' else numeric
            value=weighted(rows,num,den,parse) if ident=='producao_ovos' else ratio(rows,num,den,parse)
            target=weighted(rows,std,den,parse)
            status=grade(value,target)if target is not None and target>0 else {'valor':float(value)if value is not None else None,'desvio':None,'cor':'sem-dados','situacao':'Sem meta disponível','direcao':'maior'}
            values.append({'id':ident,'nome':name,'meta':float(target)if target is not None else None,'unidade':'%','decimais':2,'formula':formula,**status})
        rows=tables.get('incubacao',[]);total=Decimal(0);inside=Decimal(0);ambiguous=0
        for row in rows:
            qty=numeric(row.get('quantidade'))
            if qty is None or qty<=0:continue
            raw=str(row.get('dias_estoque')or'').strip()
            days=[numeric(raw)]if re.fullmatch(r'\d+(?:[.,]\d+)?',raw)else [Decimal(x)for x in raw[:-1].split('-')]if re.fullmatch(r'(?:\d{1,3}-)+',raw)else []
            states={3<=v<=7 for v in days if v is not None}
            if len(states)!=1:ambiguous+=1;continue
            total+=qty
            if True in states:inside+=qty
        value=float(inside/total*100)if total>0 and not ambiguous else None
        values.append({'id':'incubacao_prazo','nome':'% Inc. no Prazo (3 a 7 dias)','meta':None,'unidade':'%','decimais':2,'valor':value,'desvio':None,'cor':'sem-dados','direcao':'maior','situacao':'Faixas de estoque sem quantidade por idade'if ambiguous else 'Meta a definir'if value is not None else 'Sem dados','formula':'Ovos incubados com 3 a 7 dias ÷ ovos incubados × 100. Faixas que misturam dias dentro e fora do prazo impedem o cálculo exato; não há rateio estimado.','registros_ambiguos':ambiguous})
        result[d]=[{'id':'matrizes','nome':'Matrizes e Incubatório','abrangencia':'Todas as empresas','indicadores':values}]
    return result,latest
