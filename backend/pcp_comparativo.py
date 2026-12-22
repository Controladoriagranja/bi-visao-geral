"""Comparativo Frigoríficos: três páginas com medidas oficiais adaptadas à API.
Somente SELECT, mesma factory/Basic do serviço 8010. Sem nova infraestrutura.
"""
from pathlib import Path
from datetime import date,timedelta,datetime,timezone
from collections import defaultdict
from contextlib import contextmanager
import json,re,math,time,threading
from fastapi import APIRouter,HTTPException,Query,Request
META=json.loads(Path(__file__).with_name('pcp_classificacao.json').read_text(encoding='utf-8-sig'))
EMPRESAS={'10':'Ave Nova','111':'Real Alimentos'}
COEFICIENTES={'file_an': 0.6677, 'file_ra': 0.66771476, 'asa_an': 0.911202, 'asa_ra': 0.9112, 'inteiro': 0.9133, 'meta_peito': 0.348, 'meta_coxa': 0.2453}
MIX_FAMILIAS={'mix_asa': ['ASA'], 'mix_cortes_asa': ['COXINHA ASA', 'MEIO ASA'], 'mix_file': ['FILE PEITO'], 'mix_peito': ['PEITO'], 'mix_coxa_solteira': ['COXA', 'SOBRECOXA'], 'mix_coxa_conjunto_an': ['COXA PORCAO DORSAL', 'COXA SOBREC'], 'mix_coxa_conjunto_ra': ['COXA SOBREC'], 'mix_pele': ['PELE'], 'mix_sambiquira': ['SAMBIQUIRA'], 'mix_pes': ['PES'], 'mix_inteiro': ['FRANGO CONGELADO', 'FRANGO RESFRIADO', 'FRANGO TEMPERADO'], 'mix_cortes_sem_samb_an': ['APERITIVO', 'ASA', 'CMS', 'CORACAO', 'COXA', 'COXA PORCAO DORSAL', 'COXA SOBREC', 'COXINHA ASA', 'DORSO', 'FIGADO', 'FILE PEITO', 'MEIO ASA', 'MOELA', 'PALETINHA', 'PASSARINHO', 'PEITO', 'PELE', 'PES', 'PESCOCO', 'SOBRECOXA'], 'mix_cortes_sem_samb_ra': ['APERITIVO', 'ASA', 'CMS', 'CORACAO', 'COXA', 'COXA SOBREC', 'COXINHA ASA', 'DORSO', 'FIGADO', 'FILE PEITO', 'MEIO ASA', 'MOELA', 'PALETINHA', 'PASSARINHO', 'PEITO', 'PELE', 'PES', 'PESCOCO', 'SOBRECOXA'], 'mix_cortes_sem_pes_an': ['APERITIVO', 'ASA', 'CMS', 'CORACAO', 'COXA', 'COXA PORCAO DORSAL', 'COXA SOBREC', 'COXINHA ASA', 'DORSO', 'FIGADO', 'FILE PEITO', 'MEIO ASA', 'MOELA', 'PALETINHA', 'PASSARINHO', 'PEITO', 'PELE', 'PESCOCO', 'SAMBIQUIRA', 'SOBRECOXA']}
TRANSLATION=str.maketrans('ÁÀÂÃÉÊÍÓÔÕÚÜÇ','AAAAEEIOOOUUC')

def empresa(value):
    text=str(value or '').strip()
    return {'AVENOVA':'Ave Nova','AVE NOVA':'Ave Nova','AVE':'Ave Nova','REAL':'Real Alimentos','REAL ALIMENTOS':'Real Alimentos','RA':'Real Alimentos'}.get(text.upper(),text)
def texto(value):return re.sub(' +',' ',str(value or '').strip(' ')).upper().translate(TRANSLATION)
def codigo(value):
    try:
        n=float(str(value).replace(',','.'));return int(n) if math.isfinite(n) and n.is_integer() else None
    except (ValueError,TypeError):return None
def semana(day):return ((day-date(day.year,1,1)).days+date(day.year,1,1).weekday())//7+1
def key(day):return f'{day.year}-{semana(day):02d}'
def numeros(values):
    items=[float(x) for x in values if x is not None]
    if any(not math.isfinite(x) for x in items):raise HTTPException(503,'Valor numérico inválido na fonte PCP')
    return sum(items) if items else None
def cadastro_codigos(rows,extra=False,mix=False):
    selected={}
    for row in rows:
        code=codigo(row['codigo'])
        if code is None:continue
        name=empresa(row['empresa']);candidate=(int(row['prioridade']),str(row['descricao'] or ''));old=selected.get((name,code))
        if old is None or candidate[0]<old[0] or (candidate[0]==old[0] and candidate[1]>old[1]):selected[name,code]=candidate
    for row in META['pmfob_produtos']:selected['*',row['codigo']]=(4,row['descricao'])
    sets={k:set() for k in ['cms','dorso','pele_an','pele_ra','peito','file','coxa_an','coxa_ra','asa','cortes_asa','inteiro','inteiro_cong','inteiro_resfr']}
    if extra:sets.update({k:set() for k in ['coracao','figado','moela','penas','sangue','visceras','inteiro_temp']})
    if mix:sets.update({k:set() for k in MIX_FAMILIAS})
    for (_,code),(_,description) in selected.items():
        normal=texto(description);family=next((r['subfamilia'] for r in META['regras'] if any(word in normal for word in r['palavras'])),'OUTROS')
        for field,families in {'peito':{'PEITO'},'file':{'FILE PEITO'},'coxa_an':{'COXA PORCAO DORSAL','COXA SOBREC','COXA','SOBRECOXA'},'coxa_ra':{'COXA SOBREC','COXA','SOBRECOXA'},'asa':{'ASA'},'cortes_asa':{'COXINHA ASA','MEIO ASA'},'inteiro':{'FRANGO CONGELADO','FRANGO RESFRIADO','FRANGO TEMPERADO'},'inteiro_cong':{'FRANGO CONGELADO'},'inteiro_resfr':{'FRANGO RESFRIADO'}}.items():
            if family in families:sets[field].add(code)
        if mix:
            for field,families in MIX_FAMILIAS.items():
                if family in families:sets[field].add(code)
        if extra:
            for field,fam in {'coracao':'CORACAO','figado':'FIGADO','moela':'MOELA','penas':'PENAS','sangue':'SANGUE','visceras':'VISCERAS','inteiro_temp':'FRANGO TEMPERADO'}.items():
                if family==fam:sets[field].add(code)
        if family=='CMS':sets['cms'].add(code)
        if family=='DORSO' and 'GRANEL' in normal:sets['dorso'].add(code)
        if family=='PELE' and 'CONG' in description.upper():sets['pele_an'].add(code)
        if family=='PELE' and 'GRANEL' in description.upper():sets['pele_ra'].add(code)
    return sets

def limite_dados():return datetime.now(timezone(timedelta(hours=-3))).date()-timedelta(days=1)

def calcular(daily,moves,products,inicio,fim,unidade=None,week=None,agrupar='semana'):
    cutoff=limite_dados()
    daily=[r for r in daily if r['data']<=cutoff];moves=[r for r in moves if r['data']<=cutoff]
    periodkey=key if agrupar=='semana' else lambda day:day.isoformat()
    sets=cadastro_codigos(products);cells=defaultdict(lambda:defaultdict(list));purchases=set();receipts=set();fact=defaultdict(lambda:defaultdict(float));heads=defaultdict(lambda:defaultdict(list))
    for row in daily:
        raw=(row['data'],str(row['empresa'] or '').strip());name=empresa(raw[1]);value=row.get('quantidade');sec=row['secao'];desc=row.get('descricao')
        if name not in EMPRESAS.values():continue
        if sec in ['Abate - Total','Recepção de Aves Vivas'] and desc=='Cabeças':heads[row['data'],name][sec].append(value)
        if sec=='Compra de Aves Vivas':purchases.add(raw)
        if sec=='Recepção de Aves Vivas':receipts.add(raw)
        if sec in ['Resumo da Produção','Recepção de Aves Vivas','Abate - Total']:
            cells[raw][sec,desc].append(value)
        if sec=='Produção' and value is not None:
            code=codigo(row.get('codigo'))
            for field in ['peito','file','coxa_an','coxa_ra','asa','cortes_asa','inteiro','inteiro_cong','inteiro_resfr']:
                if code in sets[field]:fact[row['data'],name][field]+=value
            if code in sets['cms']:fact[row['data'],name]['cms']+=value
            if code in sets['dorso']:fact[row['data'],name]['dorso']+=value
            if code in sets['pele_an' if name=='Ave Nova' else 'pele_ra']:fact[row['data'],name]['pele']+=value
    for row in moves:
        name=empresa(row['empresa']);code=codigo(row['codigo']);value=row.get('peso_liquido_mov')
        if name not in EMPRESAS.values() or value is None:continue
        cell=fact[row['data'],name]
        if codigo(row.get('transacao'))==29:
            for field in ['peito','file','coxa_an','coxa_ra','asa','cortes_asa','inteiro','inteiro_cong','inteiro_resfr']:
                if code in sets[field]:cell[field]+=value
        if name=='Ave Nova' and code in sets['cms'] and codigo(row.get('transacao'))==29:cell['cms']+=value
        if code in sets['dorso']:cell['dorso']+=value
        if code in sets['pele_an' if name=='Ave Nova' else 'pele_ra']:cell['pele']+=value
    # Critério confirmado pelo usuário: Cabeças > 0; Total tem prioridade.
    valid_days=set()
    for day_company,groups in heads.items():
        total=numeros(groups['Abate - Total']);receipt=numeros(groups['Recepção de Aves Vivas'])
        chosen=total if total is not None else receipt
        if chosen is not None and chosen>0:valid_days.add(day_company)
    weights=defaultdict(lambda:defaultdict(list))
    for raw in receipts:
        if (raw[0],empresa(raw[1])) not in valid_days:continue
        for description,target in [('Peso Vivo(-D+A)','vivo'),('Mortos Transporte (Kg)','mortos')]:
            abate=numeros(cells[raw]['Abate - Total',description]);receipt=numeros(cells[raw]['Recepção de Aves Vivas',description])
            chosen=abate if raw in purchases and abate is not None else receipt
            if chosen is not None:weights[raw[0],empresa(raw[1])][target].append(chosen)
    for (day,raw_name),fields in cells.items():
        if (day,empresa(raw_name)) not in valid_days:continue
        base=numeros(fields['Resumo da Produção','BASE PARA RENDIMENTO (KG)'])
        if base is not None:weights[day,empresa(raw_name)]['base'].append(base)
    axis=sorted({periodkey(day) for day,name in weights if inicio<=day<=fim and (not unidade or name in {EMPRESAS[u] for u in selecionados(unidade)})})
    if week:axis=[w for w in axis if (w if agrupar=='semana' else key(date.fromisoformat(w))) in selecionados(week)]
    series={name:{w:defaultdict(list) for w in axis} for name in EMPRESAS.values()}
    for (day,name),values in weights.items():
        w=periodkey(day)
        if w not in axis:continue
        # RA sem CMS usa ALL(Calendario) na medida semanal; demais respeitam o período.
        inside=inicio<=day<=fim
        target=series[name][w]
        for field in ['base','vivo','mortos']:
            value=numeros(values[field])
            if value is not None:
                target['ra_all_'+field].append(value)
                if inside:target[field].append(value)
    for (day,name),items in fact.items():
        if (day,name) not in valid_days:continue
        w=periodkey(day)
        if w not in axis:continue
        target=series[name][w]
        for field in ['cms','dorso','pele','peito','file','coxa_an','coxa_ra','asa','cortes_asa','inteiro','inteiro_cong','inteiro_resfr']:
            value=items[field];target['ra_all_'+field].append(value)
            if inicio<=day<=fim:target[field].append(value)
    output=[]
    for w in axis:
        values=[]
        for uid,name in EMPRESAS.items():
            if unidade and uid not in selecionados(unidade):continue
            fields=series[name][w];base=numeros(fields['base']);vivo=numeros(fields['vivo']);mortos=numeros(fields['mortos']);den=(vivo or 0)-(mortos or 0)
            rendimento=(base/den if base is not None and den else (0.0 if name=='Real Alimentos' else None))
            prefix='ra_all_' if name=='Real Alimentos' else ''
            b=numeros(fields[prefix+'base']);v=numeros(fields[prefix+'vivo']);m=numeros(fields[prefix+'mortos']);den2=(v or 0)-(m or 0)
            cms=numeros(fields[prefix+'cms']) or 0;dorso=numeros(fields[prefix+'dorso']) or 0;pele=numeros(fields[prefix+'pele']) or 0
            adjusted=((b or 0)-cms-dorso-pele)/den2 if den2 and (name=='Real Alimentos' or den2>0) else None
            days=sum(1 for day,company in valid_days if company==name and periodkey(day)==w and inicio<=day<=fim)
            if not days:rendimento=adjusted=None
            # Famílias: produção + transação 29. Reconstrução conforme DAX original.
            def family_parts(prefix):
                total=lambda field:numeros(fields[prefix+field]) or 0.0
                live=numeros(fields[prefix+'vivo']);dead=numeros(fields[prefix+'mortos']) or 0.0
                peito=total('peito')+total('file')/COEFICIENTES['file_an' if uid=='10' else 'file_ra']
                coxa=total('coxa_an' if uid=='10' else 'coxa_ra')
                asa=total('asa')+total('cortes_asa')/COEFICIENTES['asa_an' if uid=='10' else 'asa_ra']
                volume=None if live is None else live-dead-total('inteiro')/COEFICIENTES['inteiro']
                return peito,coxa,asa,volume
            pi,ci,ai,vi=family_parts('');pf,cf,af,vf=family_parts('ra_all_')
            divide=lambda numerator,denominator:numerator/denominator if denominator not in (None,0) else None
            dates=sorted(day for day,company in valid_days if company==name and periodkey(day)==w and inicio<=day<=fim)
            closed_day=datetime.now(timezone(timedelta(hours=-3))).date()-timedelta(days=1)
            if uid=='10':
                peito_yield=divide(pi,vi) if dates and max(dates)<=closed_day and pi!=0 and vi is not None and vi>0 else None
                coxa_yield=divide(cf,vf) if cf>0 and vf is not None and vf>0 else None
                asa_yield=None if vi is None else (divide(ai,vi) if vi else 0.0)
                peptide_for_group=peito_yield
                movement=(vivo or 0)+(mortos or 0)+(numeros(fields['cms']) or 0)+(numeros(fields['inteiro_cong']) or 0)+(numeros(fields['inteiro_resfr']) or 0)+(numeros(fields['inteiro']) or 0)+pi+(numeros(fields['cortes_asa']) or 0)/COEFICIENTES['asa_an']
                meta_peito=COEFICIENTES['meta_peito'] if len(dates)==1 and pi>0 and vi is not None and vi>0 else None
                meta_coxa=COEFICIENTES['meta_coxa'] if movement!=0 else None
            else:
                peito_yield=divide(pf,vf) if pf>0 and vf is not None and vf>0 else None
                coxa_yield=divide(cf,vf);asa_yield=divide(af,vf)
                peptide_for_group=divide(pf,vf);meta_peito=meta_coxa=None
            grouped=(peptide_for_group or 0)+(coxa_yield or 0)+(asa_yield or 0)
            if grouped==0:grouped=None
            if not days:peito_yield=coxa_yield=asa_yield=grouped=meta_peito=meta_coxa=None
            families={'rendimento_peito':peito_yield,'rendimento_coxa_sobrecoxa':coxa_yield,'rendimento_asa':asa_yield,'rendimento_agrupado':grouped,'cirurgico_peito':meta_peito,'cirurgico_coxa_sobrecoxa':meta_coxa,'componentes_familias':{'peito_kg':pf if uid=='111' else pi,'coxa_sobrecoxa_kg':cf,'asa_kg':af if uid=='111' else ai,'volume_corte_kg':vf if uid=='111' else vi}}
            values.append({**families,'dias_com_abate':days,'unidade':uid,'empresa':name,'rendimento':rendimento,'rendimento_sem_cms_dorso_pele':adjusted,'componentes':{'base_kg':base,'peso_vivo_kg':vivo,'mortos_kg':mortos,'base_ajustada_kg':b,'cms_kg':cms,'dorso_kg':dorso,'pele_kg':pele,'denominador_ajustado_kg':den2}})
        output.append({'ano':int(w[:4]),'semana':int(w[5:]) if agrupar=='semana' else semana(date.fromisoformat(w)),'data':w if agrupar=='dia' else None,'chave':w,'valores':values})
    return output


def calcular_oportunidades(daily,moves,products,turnos,inicio,fim,unidade=None,week=None,agrupar='semana'):
    cutoff=limite_dados();sets=cadastro_codigos(products,extra=True)
    cells=defaultdict(lambda:defaultdict(list));prod=defaultdict(lambda:defaultdict(list));mov=defaultdict(lambda:defaultdict(list));purchase=set();cond_turnos=defaultdict(list)
    for row in daily:
        d=row['data'];name=empresa(row['empresa']);value=row.get('quantidade')
        if d>cutoff or not inicio<=d<=fim or name not in EMPRESAS.values():continue
        pair=d,name;sec=row['secao'];desc=row['descricao']
        if sec in ['Recepção de Aves Vivas','Abate - Total']:cells[pair][sec,desc].append(value)
        if sec=='Compra de Aves Vivas':purchase.add(pair)
        if sec=='Produção':
            code=codigo(row['codigo'])
            for field in ['coracao','figado','moela','penas','sangue','visceras','inteiro_cong','inteiro_resfr','inteiro_temp']:
                if code in sets[field] and value is not None:prod[pair][field].append(value)
    for row in moves:
        d=row['data'];name=empresa(row['empresa']);value=row.get('peso_liquido_mov');trans=codigo(row.get('transacao'))
        if d>cutoff or not inicio<=d<=fim or name not in EMPRESAS.values() or trans not in {27,29,38}:continue
        pair=d,name;code=codigo(row['codigo'])
        for field in ['coracao','figado','moela','penas','sangue','visceras','inteiro_cong','inteiro_resfr','inteiro_temp']:
            if code in sets[field] and value is not None:
                mov[pair][field+'_todos'].append(value)
                if trans==29:mov[pair][field+'_29'].append(value)
    for row in turnos:
        pair=row['data'],empresa(row['empresa'])
        if row['data']<=cutoff and row['secao']=='Abate - Total' and row['descricao']=='Quilos Cond (Tot+Par)':cond_turnos[pair].append(row.get('quantidade'))
    records=defaultdict(list)
    def coalesce(*values):return next((v for v in values if v is not None),None)
    for pair,fields in cells.items():
        d,name=pair;head=coalesce(numeros(fields['Abate - Total','Cabeças']),numeros(fields['Recepção de Aves Vivas','Cabeças']))
        if head is None or head<=0:continue
        read=lambda sec,desc:numeros(fields[sec,desc])
        preferred=lambda desc:coalesce(read('Abate - Total',desc),read('Recepção de Aves Vivas',desc))
        corrected=lambda desc:coalesce(read('Abate - Total',desc) if pair in purchase else None,read('Recepção de Aves Vivas',desc))
        live=corrected('Peso Vivo(-D+A)');dead=corrected('Mortos Transporte (Kg)')
        total=lambda field,kind:(numeros(prod[pair][field]) or 0)+(numeros(mov[pair][field+'_'+kind]) or 0)
        parts={field:total(field,'29') for field in ['coracao','inteiro_cong','inteiro_resfr','inteiro_temp']}
        if name=='Ave Nova':parts['inteiro_temp']=numeros(prod[pair]['inteiro_temp']) or 0
        for field in ['figado','moela']:parts[field]=total(field,'todos') if name=='Ave Nova' else (numeros(prod[pair][field]) or 0)
        for field in ['penas','sangue','visceras']:parts[field]=total(field,'todos')
        # Conciliação por data/empresa: fonte antiga e nova também podem estar na Recepção.
        pct=preferred('% Cond (Tot+Par Quilos)');cond_pct=pct/100 if pct is not None else None
        legacy=preferred('Peso Condenação(Descon Rendi)');quilos=preferred('Quilos Cond (Tot+Par)')
        cond_live=live if name=='Ave Nova' else coalesce(preferred('Peso Vivo(-D+A)'),preferred('Peso Vivo para Rendimento'))
        new=numeros(cond_turnos[pair]) if name=='Ave Nova' else None
        if new is not None and new!=0:cond=new;cond_source='quilos_turnos'
        elif legacy is not None:cond=legacy;cond_source='peso_legado_diario'
        elif quilos is not None:cond=quilos;cond_source='quilos_diario'
        elif cond_pct is not None and cond_live is not None:cond=cond_pct*cond_live;cond_source='percentual_diario'
        else:cond=None;cond_source='sem_dado'
        w=key(d) if agrupar=='semana' else d.isoformat()
        if week and key(d) not in selecionados(week):continue
        records[w,name].append({'data':d,'vivo':live,'mortos':dead,'cond_kg':cond,'cond_vivo':cond_live,'cond_pct':cond_pct,'cond_fonte':cond_source,**parts})
    axis=sorted({w for w,name in records if not unidade or name in {EMPRESAS[u] for u in selecionados(unidade)}});out=[]
    for w in axis:
        values=[]
        for uid,name in EMPRESAS.items():
            if unidade and uid not in selecionados(unidade):continue
            rows=records[w,name];sumfield=lambda field:numeros(row[field] for row in rows)
            live=sumfield('vivo');dead=sumfield('mortos');den=(live or 0)-(dead or 0);cong=sumfield('inteiro_cong') or 0;resfr=sumfield('inteiro_resfr') or 0;temp=sumfield('inteiro_temp') or 0;whole=cong+resfr+temp
            coracao=sumfield('coracao') or 0;figado=sumfield('figado') or 0;moela=sumfield('moela') or 0
            volta_figado=((cong+temp)*4.2+resfr*2.115)*.017/.94 if uid=='10' else (cong*4+(temp+resfr)*2)*.0174/.9133
            volta_moela=whole*(.012/.94 if uid=='10' else .0117/.9133)
            subprod=(sumfield('penas') or 0)+(sumfield('visceras') or 0)+(sumfield('sangue') or 0)*(1000 if uid=='111' else 1)
            cond_rows=[row for row in rows if row['cond_kg'] is not None and row['cond_vivo'] is not None and row['cond_vivo']>0]
            cond=numeros(row['cond_kg'] for row in cond_rows);cond_live=numeros(row['cond_vivo'] for row in cond_rows);divide=lambda a,b:a/b if a is not None and b not in (None,0) else None
            cond_ratio=divide(cond,cond_live)
            if uid=='111' and len(rows)==1:cond_ratio=coalesce(rows[0]['cond_pct'],cond_ratio)
            target_live=live is not None and live-whole/.9133-(dead or 0)!=0
            available=bool(rows)
            value={'unidade':uid,'empresa':name,'dias_com_abate':len(rows),
                'rendimento_coracao':divide(coracao,live),'rendimento_figado':divide(figado+volta_figado,den),'rendimento_moela':divide(moela+volta_moela,den),
                'condenacao':cond_ratio,'subproduto':divide(subprod,live) if live not in (None,0) else (0.0 if available else None),
                'mortos_transporte':divide(dead or 0,live) if live not in (None,0) else (0.0 if available else None),
                'cirurgico_coracao':.0045 if uid=='111' and available and target_live else None,
                'cirurgico_figado':.0174 if uid=='111' and available and whole!=0 else None,
                'cirurgico_moela':.0117 if uid=='111' and available and whole!=0 else None,'meta_mortos':.002 if available else None,
                'componentes':{'peso_vivo_kg':live,'mortos_kg':dead,'coracao_kg':coracao,'figado_kg':figado,'volta_figado_kg':volta_figado,'moela_kg':moela,'volta_moela_kg':volta_moela,'inteiro_cong_kg':cong,'inteiro_resfr_kg':resfr,'inteiro_temp_kg':temp,'subproduto_kg':subprod,'condenacao_kg':cond,'peso_vivo_condenacao_kg':cond_live,'condenacao_dias_com_dados':len(cond_rows),'condenacao_fontes':{source:sum(row['cond_fonte']==source for row in rows) for source in sorted({row['cond_fonte'] for row in rows})}}}
            values.append(value)
        day=date.fromisoformat(w) if agrupar=='dia' else None
        out.append({'ano':day.year if day else int(w[:4]),'semana':semana(day) if day else int(w[5:]),'data':str(day) if day else None,'chave':w,'valores':values})
    return out


def calcular_mix(daily,moves,products,inicio,fim,unidade=None,week=None,agrupar='semana'):
    cutoff=limite_dados();sets=cadastro_codigos(products,mix=True);heads=defaultdict(lambda:defaultdict(list));base=defaultdict(list);fact=defaultdict(lambda:defaultdict(list))
    for row in daily:
        d=row['data'];name=empresa(row['empresa']);pair=d,name;value=row.get('quantidade')
        if not inicio<=d<=min(fim,cutoff) or name not in EMPRESAS.values():continue
        if row['secao'] in ['Abate - Total','Recepção de Aves Vivas'] and row['descricao']=='Cabeças':heads[pair][row['secao']].append(value)
        if row['secao']=='Resumo da Produção' and row['descricao']=='BASE PARA RENDIMENTO (KG)':base[pair].append(value)
        if row['secao']=='Produção' and value is not None:
            code=codigo(row.get('codigo'))
            for field in MIX_FAMILIAS:
                if code in sets[field]:fact[pair][field+'_29'].append(value);fact[pair][field+'_todos'].append(value)
    valid=set()
    for pair,values in heads.items():
        total=numeros(values['Abate - Total']);received=numeros(values['Recepção de Aves Vivas']);chosen=total if total is not None else received
        if chosen is not None and chosen>0:valid.add(pair)
    for row in moves:
        pair=row['data'],empresa(row['empresa']);trans=codigo(row.get('transacao'));value=row.get('peso_liquido_mov')
        if pair not in valid or value is None or trans not in {27,29,38}:continue
        code=codigo(row.get('codigo'))
        for field in MIX_FAMILIAS:
            if code in sets[field]:
                fact[pair][field+'_todos'].append(value)
                if trans==29:fact[pair][field+'_29'].append(value)
    records=defaultdict(list)
    for d,name in valid:
        if week and key(d) not in selecionados(week):continue
        records[key(d) if agrupar=='semana' else d.isoformat(),name].append((d,name))
    axis=sorted({w for w,name in records if not unidade or name in {EMPRESAS[u] for u in selecionados(unidade)}});output=[]
    for w in axis:
        values=[]
        for uid,name in EMPRESAS.items():
            if unidade and uid not in selecionados(unidade):continue
            days=records[w,name]
            def total(field,kind='29',blank=False):
                value=numeros(v for pair in days for v in fact[pair][field+'_'+kind])
                return value if blank else value or 0.0
            asa=total('mix_asa');cortes_asa=total('mix_cortes_asa');file=total('mix_file');peito=total('mix_peito');coxa=total('mix_coxa_solteira');conjunto=total('mix_coxa_conjunto_an' if uid=='10' else 'mix_coxa_conjunto_ra')
            pele=total('mix_pele','todos',blank=True) if uid=='10' else total('mix_pele');samb=total('mix_sambiquira','todos' if uid=='10' else '29');pes=total('mix_pes')
            cortes_samb=total('mix_cortes_sem_samb_an' if uid=='10' else 'mix_cortes_sem_samb_ra','todos',blank=True)
            cortes_pes=total('mix_cortes_sem_pes_an') if uid=='10' else (cortes_samb or 0)+samb-pes
            inteiro=total('mix_inteiro','todos',blank=uid=='10');base_kg=numeros(v for pair in days for v in base[pair])
            divide=lambda a,b:a/b if days and a is not None and b not in (None,0) else None
            metrics={'mix_cortes_asa':divide(cortes_asa,asa+cortes_asa),'mix_file':divide(file,file+peito),'mix_cortes_coxa':divide(coxa,coxa+conjunto),'mix_pele_file':divide(pele,file),'mix_sambiquira':divide(samb,cortes_samb),'mix_pes':divide(pes,cortes_pes),'mix_inteiro':divide(inteiro,base_kg)}
            values.append({'unidade':uid,'empresa':name,'dias_com_abate':len(days),**metrics,'componentes':{'asa_kg':asa,'cortes_asa_kg':cortes_asa,'file_kg':file,'peito_kg':peito,'coxa_solteira_kg':coxa,'coxa_conjunto_kg':conjunto,'pele_kg':pele,'sambiquira_kg':samb,'pes_kg':pes,'cortes_sem_sambiquira_kg':cortes_samb,'cortes_sem_pes_kg':cortes_pes,'inteiro_kg':inteiro,'base_producao_kg':base_kg}})
        day=date.fromisoformat(w) if agrupar=='dia' else None
        output.append({'ano':day.year if day else int(w[:4]),'semana':semana(day) if day else int(w[5:]),'data':str(day) if day else None,'chave':w,'valores':values})
    return output


def calcular_rendimento_geral(daily,inicio,fim,unidade=None,mes_diario=None):
    # Reutiliza recepção corrigida por compra/abate e a máscara D−1 já validadas.
    original=calcular(daily,[],[],inicio,fim,agrupar='dia');daily_weights={}
    for day in original:
        daily_weights[day['chave']]={}
        for value in day['valores']:
            p=value['componentes'];den=(p['peso_vivo_kg'] or 0)-(p['mortos_kg'] or 0)
            if value['dias_com_abate'] and p['base_kg'] is not None and p['peso_vivo_kg'] is not None and den!=0:
                daily_weights[day['chave']][value['unidade']]={'base_kg':p['base_kg'],'peso_vivo_kg':p['peso_vivo_kg'],'mortos_kg':p['mortos_kg'] or 0,'dias_com_abate':value['dias_com_abate']}
    def aggregate(groups):
        out=[]
        for key,days in sorted(groups.items()):
            values=[];parts={}
            for uid in ['10','111']:
                items=[daily_weights[d][uid] for d in days if uid in daily_weights[d]]
                if items:parts[uid]={k:sum(x[k] for x in items) for k in ['base_kg','peso_vivo_kg','mortos_kg','dias_com_abate']}
            if parts:parts['geral']={k:sum(x[k] for x in parts.values()) for k in ['base_kg','peso_vivo_kg','mortos_kg','dias_com_abate']}
            if parts:parts['geral']['dias_com_abate']=sum(bool(daily_weights[d]) for d in days)
            for uid,name in {**EMPRESAS,'geral':'Geral (consolidado)'}.items():
                if unidade and uid not in selecionados(unidade):continue
                p=parts.get(uid);den=p['peso_vivo_kg']-p['mortos_kg'] if p else None
                values.append({'unidade':uid,'empresa':name,'rendimento':p['base_kg']/den if p and den else None,'dias_com_abate':p['dias_com_abate'] if p else 0,'componentes':p})
            if any(v['rendimento'] is not None for v in values):out.append({'chave':key,'valores':values})
        return out
    months={}
    for day in daily_weights:months.setdefault(day[:7],[]).append(day)
    monthly=aggregate(months);available=[{'chave':row['chave'],'nome':row['chave'][5:]+'/'+row['chave'][:4]} for row in monthly]
    selected=mes_diario or (available[-1]['chave'] if available else None)
    days=aggregate({day:[day] for day in daily_weights if day[:7] in selecionados(selected)})
    weeks={}
    for day in daily_weights:
        if day[:7] in selecionados(selected):weeks.setdefault(key(date.fromisoformat(day)),[]).append(day)
    return {'meses':monthly,'dias':days,'semanal':aggregate(weeks),'meses_disponiveis':available,'mes_diario':selected}


def horario_tara(row):
    try:
        parts=str(row.get('hr_tara') or '').strip().split(':')
        if len(parts) not in (2,3) or row.get('dt_tara') is None:return None
        return datetime.combine(row['dt_tara'],datetime.min.time()).replace(hour=int(parts[0]),minute=int(parts[1]),second=int(float(parts[2])) if len(parts)==3 else 0)
    except (ValueError,TypeError,OverflowError):return None

from pcp_eficiencia_capacidade import aplicar_formula_capacidade

def calcular_eficiencia(daily,weighings,inicio,fim,unidade=None,semanas=None):
    cutoff=limite_dados();cells=defaultdict(lambda:defaultdict(list));tickets=defaultdict(list)
    for row in daily:
        d=row['data'];name=empresa(row['empresa'])
        if inicio<=d<=min(fim,cutoff) and name in EMPRESAS.values():cells[d,name][row['secao'],row['descricao']].append(row.get('quantidade'))
    for row in weighings:
        d=row.get('data_abate');name=empresa(row.get('empresa'));tara=horario_tara(row)
        if d is None or not inicio<=d<=min(fim,cutoff) or name not in EMPRESAS.values() or tara is None or not row.get('pesagem'):continue
        tickets[d,name].append((tara,str(row['pesagem']),row))
    days=[]
    for (d,name),fields in sorted(cells.items()):
        uid=next(uid for uid,n in EMPRESAS.items() if n==name)
        if unidade and uid not in selecionados(unidade):continue
        total=numeros(fields['Abate - Total','Cabeças']);receipt=numeros(fields['Recepção de Aves Vivas','Cabeças']);heads=total if total is not None else receipt
        if heads is None or heads<=0:continue
        source='Abate - Total' if total is not None else 'Recepção de Aves Vivas';dead=numeros(fields[source,'Mortos Transporte (Cab)']);net=heads-dead if dead is not None else None
        actual=ideal=None;selected=sorted(tickets[d,name],key=lambda x:(-x[0].timestamp(),x[1]))[0] if tickets[d,name] else None
        if selected:
            # Mesmo cálculo do helper: somente horas/minutos, com a data completa.
            elapsed=(selected[0].replace(second=0,microsecond=0)-datetime.combine(d,datetime.min.time()).replace(hour=6)).total_seconds()/3600
            actual=elapsed-(132 if uid=='10' else 70)/60
            if actual<=0:actual=None
        if net is not None and net>=0:
            ideal=net/(10800 if uid=='10' else 9500)
        days.append({'data':d,'chave_semana':key(d),'ano':d.year,'semana':semana(d),'unidade':uid,'empresa':name,'ticket':selected[1] if selected else None,'data_tara':selected[0].date() if selected else None,'horario_tara':selected[0].strftime('%H:%M:%S') if selected else None,'cabecas':heads,'mortos_transporte_cab':dead,'tempo_real_horas':actual,'tempo_ideal_horas':ideal,'eficiencia':ideal/actual if ideal is not None and actual else None,'fonte_cabecas':source,'ajuste_manual_aplicado':False,'situacao':'calculado' if ideal is not None and actual else 'sem_pesagem_valida' if not selected else 'tempo_invalido' if actual is None else 'sem_mortos_ou_tempo_ideal'})
    available=[{'chave':w,'ano':int(w[:4]),'semana':int(w[5:])} for w in sorted({row['chave_semana'] for row in days})]
    if semanas:days=[row for row in days if row['chave_semana'] in semanas]
    summary=[]
    for week in sorted({row['chave_semana'] for row in days}):
        values=[]
        for uid,name in EMPRESAS.items():
            if unidade and uid not in selecionados(unidade):continue
            selected=[row for row in days if row['chave_semana']==week and row['unidade']==uid]
            valid=[row for row in selected if row['tempo_ideal_horas'] is not None and row['tempo_ideal_horas']>0 and row['tempo_real_horas'] is not None and row['tempo_real_horas']>0]
            speeds=[row for row in selected if row['cabecas']>0 and row['tempo_real_horas'] is not None and row['tempo_real_horas']>0]
            ideal=sum(row['tempo_ideal_horas'] for row in valid);actual=sum(row['tempo_real_horas'] for row in valid);heads=sum(row['cabecas'] for row in speeds);hours=sum(row['tempo_real_horas'] for row in speeds)
            values.append({'unidade':uid,'empresa':name,'eficiencia':ideal/actual if valid and actual else None,'velocidade_linha':heads/hours if speeds and hours else None,'dias_com_abate':len(selected),'dias_validos_eficiencia':len(valid),'tempo_ideal_horas':ideal if valid else None,'tempo_real_horas':actual if valid else None,'cabecas_velocidade':heads if speeds else None,'horas_velocidade':hours if speeds else None})
        summary.append({'chave':week,'ano':int(week[:4]),'semana':int(week[5:]),'meta':.95,'valores':values})
    return aplicar_formula_capacidade({'dias':days,'resumo_semanal':summary,'semanas':available})


def calcular_estoque_pa(stocks,plans,unidade,produto=None):
    name=EMPRESAS[unidade];limits={(row['empresa'],row['codigo']):row['limite'] for row in META.get('limites_estoque',[])}
    grouped=defaultdict(lambda:defaultdict(list));plan_groups=defaultdict(lambda:defaultdict(list))
    for row in stocks:
        code=codigo(row.get('codigo'))
        if code is None or row.get('secao')!='Estoque':continue
        g=grouped[code];g['descricao'].append(str(row.get('descricao_produto') or ''));g['saldo'].append(row.get('saldo_atual'));g['sequestro'].append(row.get('peso_sequestrado'))
    for row in plans:
        label=str(row.get('plano_producao_produto') or '');match=re.match(r'^\s*(\d+)\s*-',label)
        if not match:continue
        code=int(match[1]);g=plan_groups[code];g['descricao'].append(label);g['pmp'].append(row.get('plano_ate'));g['producao'].append(row.get('producao_ate'))
    stock=[];plan=[];query=texto(produto) if produto else '';query_code=codigo(query) if query and query.isdigit() else None
    for code,g in grouped.items():
        description=max(g['descricao']);label=str(code)+' - '+description
        if query and not (code==query_code if query_code is not None else query in texto(label)):continue
        saldo=numeros(g['saldo']);seq=numeros(g['sequestro']);limit=limits.get((name,code),0.0)
        stock.append({'codigo':str(code),'produto':label,'estoque_kg':saldo,'sequestro_kg':seq,'percentual_sequestro':seq/saldo if seq is not None and seq>0 and saldo else 0.0,'limite_kg':limit,'acima_capacidade':(saldo-limit)/limit if saldo is not None and saldo>0 and limit>0 else 0.0,'limite_cadastrado':(name,code) in limits})
    for code,g in plan_groups.items():
        label=max(g['descricao'])
        if query and not (code==query_code if query_code is not None else query in texto(label)):continue
        pmp=numeros(g['pmp']);production=numeros(g['producao'])
        if pmp is None and production is None:continue
        delta=(production or 0)-(pmp or 0)
        plan.append({'codigo':str(code),'produto':label,'pmp_kg':pmp,'producao_kg':production,'diferenca_kg':delta,'diferenca_percentual':delta/pmp if pmp else 0.0,'sem_pmp':pmp in (None,0)})
    stock.sort(key=lambda x:(-x['acima_capacidade'],x['produto']));plan.sort(key=lambda x:(-x['diferenca_percentual'],x['produto']))
    return {'estoque':stock,'aderencia_plano':plan}


def precos_gestao(rows):
    exact=defaultdict(list);alternative=defaultdict(list)
    for row in rows:
        code=codigo(row.get('codigo'))
        if code is None:continue
        weight=row.get('peso_total');revenue=row.get('faturamento_fob');item=row.get('pm_fob_item')
        if weight not in (None,0) and revenue is not None:exact[code].append(revenue/weight)
        if item is not None:alternative[code].append(item)
    return {c:max(v) for c,v in exact.items()},{c:max(v) for c,v in alternative.items()}

def calcular_gestao(moves,inicio,fim,unidade=None,week=None):
    cutoff=limite_dados();exact,alternative=precos_gestao(META.get('pmfob_valores',[]));cells=defaultdict(lambda:defaultdict(list));missing=[]
    axis=set()
    for row in moves:
        d=row['data'];name=empresa(row['empresa']);code=codigo(row.get('codigo'));trans=codigo(row.get('transacao'));weight=row.get('peso_liquido_mov')
        if name not in EMPRESAS.values() or d>cutoff or weight is None or weight==0 or trans not in {27,29}:continue
        uid=next(u for u,n in EMPRESAS.items() if n==name)
        if unidade and uid not in selecionados(unidade):continue
        w=key(d)
        if week and w not in selecionados(week):continue
        inside=inicio<=d<=fim
        if inside:axis.add(w)
        if trans==29:cells[w,uid]['retorno'].append(weight)
        elif inside and d.weekday()<=5:
            price=exact.get(code);source='faturamento/peso'
            if price is None and uid=='10':price=alternative.get(code);source='PM FOB Item'
            if price is None:
                missing.append({'data':d,'semana':w,'unidade':uid,'empresa':name,'codigo':str(code),'descricao':row.get('descricao') or '', 'peso_kg':weight});cells[w,uid]['sem_preco'].append(weight)
            else:cells[w,uid]['graxaria'].append(weight*price);cells[w,uid]['peso_valorizado'].append(weight)
    out=[]
    for w in sorted(axis):
        vals=[]
        for uid,name in EMPRESAS.items():
            if unidade and uid not in selecionados(unidade):continue
            c=cells[w,uid];money=numeros(c['graxaria']);returned=numeros(c['retorno']);unpriced=numeros(c['sem_preco']);bad=[x for x in missing if x['semana']==w and x['unidade']==uid]
            vals.append({'unidade':uid,'empresa':name,'envio_graxaria_rs':abs(money) if money is not None else None,'retorno_producao_kg':abs(returned) if returned is not None else None,'graxaria_parcial':bool(bad),'codigos_sem_valorizacao':sorted({x['codigo'] for x in bad}),'peso_sem_valorizacao_kg':abs(unpriced) if unpriced is not None else 0.0})
        out.append({'chave':w,'ano':int(w[:4]),'semana':int(w[5:]),'valores':vals})
    return {'serie':out,'itens_sem_valorizacao':missing}


# Identity is the original Agrosys report row, excluding ingestion metadata.
MOVIMENTOS_DISTINTOS="SELECT DISTINCT codigo,descricao,data,turno,peso_liquido_mov,volumes_mov,usuario,nota_fiscal,cliente,galpao,lote,observacao,dt_sistema,hr_sistema,transacao,descricao_produto,empresa,armazem FROM pcp.estoque_por_transacao WHERE data BETWEEN %s AND %s AND transacao IN ('27','29','38')"

def calcular_cirurgico(daily,turnos,moves,products,agrupar_domingo=False,agrupar_ano=False):
    codes=cadastro_codigos(products,extra=True,mix=True)
    family_codes={}
    for r in products:
        c=codigo(r.get('codigo'));normal=texto(r.get('descricao'))
        if c is not None:family_codes[c]=next((x['subfamilia'] for x in META['regras'] if any(w in normal for w in x['palavras'])),'OUTROS')
    # Use the same global product classification for all company/shift facts.
    for r in META['pmfob_produtos']:
        c=codigo(r['codigo'])
        if c not in family_codes:
            normal=texto(r['descricao']);family_codes[c]=next((x['subfamilia'] for x in META['regras'] if any(w in normal for w in x['palavras'])),'OUTROS')
    cells=defaultdict(lambda:defaultdict(float));seen=defaultdict(set)
    def add(row,col):
        d=row['data'];v=row.get('quantidade');sec=row['secao'];desc=row.get('descricao')
        if d>limite_dados() or v is None:return
        k=(d,col);seen[k].add((sec,desc));cells[k][sec,desc]+=v
        if sec=='Produção':
            familia=family_codes.get(codigo(row.get('codigo')),'OUTROS')
            cells[k]['familia',familia]+=v
            if familia=='CMS':cells[k]['producao_cms','kg']+=v
    for r in daily:
        if empresa(r['empresa'])=='Real Alimentos':add(r,'111')
    for r in turnos:
        if empresa(r['empresa'])=='Ave Nova' and str(r['turno_codigo']) in {'1','2'}:add(r,str(r['turno_codigo']))
    for r in moves:
        d=r['data'];name=empresa(r['empresa']);t=codigo(r['transacao']);f=family_codes.get(codigo(r['codigo']),'OUTROS');v=r.get('peso_liquido_mov')
        if d>limite_dados() or v is None:continue
        col='111' if name=='Real Alimentos' else str(codigo(r.get('turno'))) if name=='Ave Nova' else None
        if col not in {'1','2','111'}:continue
        # AN leaf measures use transaction 29; RA CMS/whole facts also include 27/38.
        if t==29 or (col=='111' and f in {'CMS','DORSO','FRANGO CONGELADO','FRANGO RESFRIADO','FRANGO TEMPERADO'}):cells[d,col]['familia',f]+=v
    facts={}
    for (d,col),c in cells.items():
        present=seen[d,col]
        h=c['Abate - Total','Cabeças'] if ('Abate - Total','Cabeças') in present else c['Recepção de Aves Vivas','Cabeças']
        if h<=0:continue
        if col=='111':
            sec='Abate - Total' if ('Compra de Aves Vivas','Peso Vivo(-D+A)') in present and ('Abate - Total','Peso Vivo(-D+A)') in present else 'Recepção de Aves Vivas'
            vivo=c[sec,'Peso Vivo(-D+A)'];dead=c[sec,'Mortos Transporte (Kg)']
        else:
            vivo=c['Recepção de Aves Vivas','Peso Vivo(-D+A)']+c['Compra de Aves Vivas','Peso Vivo(-D+A)'];dead=c['Recepção de Aves Vivas','Mortos Transporte (Kg)']+c['Compra de Aves Vivas','Mortos Transporte (Kg)']
        net=vivo-dead
        if net<=0:continue
        F=lambda f:c['familia',f]
        cong=F('FRANGO CONGELADO');resfr=F('FRANGO RESFRIADO');temp=F('FRANGO TEMPERADO');whole=cong+resfr+temp;equiv=whole/.9133
        cuts=F('COXINHA ASA')+F('MEIO ASA');file=F('FILE PEITO')
        asa=F('ASA')+cuts+cuts*(.00784/.08048 if col!='111' else .08876811594/.9112318841)+equiv*.0883
        coxa=F('COXA')+F('COXA SOBREC')+F('SOBRECOXA')+(F('COXA PORCAO DORSAL') if col!='111' else 0)+equiv*.2453
        peito=F('PEITO')+file*(.3482/.2251 if col!='111' else 1+(.09640484101+.02616279070)/.2251)+equiv*.3482
        pes=F('PES')+(whole*.0352*2 if col=='1' else equiv*.0352)
        figado=F('FIGADO')+(whole*.0174*4 if col!='111' else ((cong+resfr)*4+temp)*.0174/.9133)
        base=c['Resumo da Produção','BASE PARA RENDIMENTO (KG)']
        # CMS real do Diario: somente producao, sem dorso ou movimentos de estoque.
        cms=c['producao_cms','kg']
        cond=None;cond_den=vivo
        for sec in ['Abate - Total','Recepção de Aves Vivas']:
            for desc in ['Peso Condenação(Descon Rendi)','Quilos Cond (Tot+Par)']:
                if (sec,desc) in present and c[sec,desc]!=0:cond=c[sec,desc];break
            if cond is not None:break
        if cond is None:
            for sec in ['Abate - Total','Recepção de Aves Vivas']:
                if (sec,'% Cond (Tot+Par Quilos)') in present:cond=c[sec,'% Cond (Tot+Par Quilos)']/100*vivo;break
        nums=[asa,coxa,peito,F('SAMBIQUIRA')+equiv*.0081,pes,F('MOELA')+equiv*.0117,figado,F('CORACAO'),cms,F('PELE'),cond,base,base,base-cms]
        dens=[net]*8+[vivo,file,cond_den,vivo,net,vivo]
        facts[d,col]={'numeradores':nums,'denominadores':dens}
    def aggregate(keys):
        selected=[facts[k] for k in keys if k in facts]
        values=[]
        for i in range(14):
            matched=[r for r in selected if r['numeradores'][i] is not None and r['denominadores'][i]>0]
            den=sum(r['denominadores'][i] for r in matched);values.append(sum(r['numeradores'][i] for r in matched)/den if den else None)
        return values
    source_dates=sorted({d for d,_ in facts})
    destination=dia_cirurgico if agrupar_domingo else lambda d:d
    dates=sorted({destination(d)for d in source_dates});months=sorted({d.strftime('%Y-%m') for d in dates})
    columns=['1','2','10','111']
    def block(ds):return {col:aggregate([(d,t) for d in source_dates if destination(d)in ds for t in (['1','2'] if col=='10' else [col])]) for col in columns}
    weekly=[]
    for wk in sorted({key(d) for d in dates}):
        ds=[d for d in dates if key(d)==wk]
        weekly.append({'chave':wk,'ano':int(wk[:4]),'semana':int(wk[5:]),'inicio':ds[0],'fim':ds[-1],'dias':ds,'valores':block(ds)})
    result={'dias':[{'data':d,'valores':block([d])} for d in dates],'semanal':weekly,'mensal':[{'mes':m,'valores':block([d for d in dates if d.strftime('%Y-%m')==m])} for m in months],'indicadores':META['cirurgico_indicadores']}
    if agrupar_ano:result['anual']=[{'ano':year,'valores':block([d for d in dates if d.year==year])}for year in sorted({d.year for d in dates})]
    return result

def selecionados(value):
    return {v for v in str(value or '').split(',') if v}


def completar_calendario_cirurgico(result,years,months,cutoff):
    """Não criar colunas vazias; zero informado continua sendo uma informação."""
    result['dias']=[b for b in result['dias'] if any(v is not None for values in b['valores'].values() for v in values)]
    for b in result['dias']:
        d=date.fromisoformat(str(b['data'])[:10])
        b['datas_origem']=[x.isoformat()for x in dias_origem_cirurgico([d])]
    result['dias'].sort(key=lambda b:str(b['data']))
    return result


def dia_cirurgico(value):
    d=date.fromisoformat(str(value)[:10])
    return d+timedelta(days=1)if d.weekday()==6 else d


def dias_origem_cirurgico(days):
    """Segunda reúne domingo e segunda; demais dias mantêm a data original."""
    return sorted({source for value in days for d in [date.fromisoformat(str(value)[:10])]
        if d.weekday()!=6 for source in ([d-timedelta(days=1),d]if d.weekday()==0 else[d])})


def agrupar_domingo_cirurgico(rows,years,months,cutoff,field='data',preservar_data=False):
    # Transformar os fatos antes das razões: não somar ou tirar média de percentuais.
    return [{**r,field:r[field]if preservar_data else d}for r in rows if (d:=dia_cirurgico(r[field]))<=cutoff
        and d.year in years and d.month in months]


def cobertura_domingo_cirurgico(coverage,first,last):
    """Só declarar segunda completa quando ambas as datas originais foram coletadas."""
    result=[]
    for offset in range(max(0,(last-first).days+1)):
        d=first+timedelta(days=offset)
        if d.weekday()==6:continue
        for unit,shift in {(c['unidade'],c['turno_filtro'])for c in coverage}:
            if all(any(c['unidade']==unit and c['turno_filtro']==shift and c['inicio']<=source<=c['fim']for c in coverage)
                for source in dias_origem_cirurgico([d])):
                result.append({'unidade':unit,'turno_filtro':shift,'inicio':d,'fim':d})
    return result


def acrescentar_aderencia(result, plans):
    """Daily product compliance, consolidated by counts rather than average percentages."""
    from decimal import Decimal
    counts=defaultdict(lambda:[0,0])
    for row in plans:
        label=str(row.get('plano_producao_produto') or '')
        if not re.match(r'^\s*\d+\s*-',label):continue
        target=Decimal(str(row.get('plano_ate') or 0))
        if target<=0:continue
        actual=Decimal(str(row.get('producao_ate') or 0))
        count=counts[row['data_referencia'],str(row['unidade_codigo'])]
        count[1]+=1
        if abs(actual-target)<=target*Decimal('.05'):count[0]+=1
    def as_date(value):return value if isinstance(value,date)else date.fromisoformat(str(value)[:10])
    daily=[as_date(b['data'])for b in result['dias']]
    # The industrial indicators only have a base on that unit's slaughter days.
    # Ignore stop minutes: a zero stop total can exist on a day without slaughter.
    production_days={col:{as_date(b['data']) for b in result['dias']
        if any(v is not None for v in b['valores'].get(col,[])[:14])}
        for col in ('10','111')}
    for kind in ['dias','semanal','mensal']:
        for block in result[kind]:
            days=[as_date(block['data'])]if kind=='dias'else[as_date(d)for d in block['dias']]if kind=='semanal'else[d for d in daily if d.strftime('%Y-%m')==block['mes']]
            block['aderencia_base']={}
            for col,values in block['valores'].items():
                # Source has no shift breakdown; never copy whole-unit results into shifts.
                applicable=col in {'10','111'}
                expected=[d for d in days if d in production_days[col]]if applicable else []
                available=[counts[d,col]for d in expected if (d,col)in counts]
                inside=sum(n[0]for n in available);total=sum(n[1]for n in available)
                complete=bool(expected)and len(available)==len(expected)
                while len(values)<16:values.append(None)
                values[15]=inside/total if total and complete else None
                block['aderencia_base'][col]={'dentro':inside,'total':total,'dias_com_base':len(available),'dias_esperados':len(expected),'completa':complete,'por_turno_disponivel':False}
    indicator={'ordem':16,'nome':'Aderência ao plano','meta':0.85,'unidade':'%','sentido':'maior','agregacao':'contagem_produto_dia','meta_descricao':'Meta 85%. Produtos planejados dentro de ±5% do Plano Até / total de produtos planejados × 100. Mensal: soma das contagens diárias, sem média simples. Sem base por turno; períodos incompletos sem percentual.'}
    result['indicadores']=[r for r in result['indicadores'] if r['ordem']!=16]
    index=next((i for i,r in enumerate(result['indicadores'])if r['ordem']==15),len(result['indicadores']))
    result['indicadores'].insert(index,indicator)
    return result

def criar_router_comparativo(banco):
    router=APIRouter(prefix='/api/pcp/comparativo',tags=['PCP — Comparativo Frigoríficos'])
    @router.get('/frigorificos')
    def dados(inicio:date|None=None,fim:date|None=None,unidade:str|None=Query(None,max_length=30),semana_filtro:str|None=Query(None,max_length=800,pattern=r'^\d{4}-\d{2}(,\d{4}-\d{2})*$'),pagina:int=Query(1,ge=1,le=3),agrupar:str=Query('semana',pattern=r'^(dia|semana)$'),relatorio:str=Query('frigorificos',pattern=r'^(frigorificos|rendimentos|mix)$')):
        if not selecionados(unidade)<={'10','111'}:raise HTTPException(422,'Unidade não disponível neste comparativo')
        cutoff=limite_dados()
        with banco() as conn:
            conn.execute('SET LOCAL max_parallel_workers_per_gather=0')
            meta=conn.execute("SELECT min(data) FILTER (WHERE data<=%s) inicio,max(data) FILTER (WHERE data<=%s) fim,max(importado_em) ultima FROM pcp.diario_industria WHERE secao='Resumo da Produção' AND descricao='BASE PARA RENDIMENTO (KG)'",(cutoff,cutoff)).fetchone()
            if not meta['fim']:return {'ok':True,'fonte':'PostgreSQL PCP','contrato':'oportunidades-mix-v1' if relatorio=='mix' else 'oportunidades-rendimentos-v1' if relatorio=='rendimentos' else 'comparativo-frigorificos-v1','pagina':pagina,'agrupar':agrupar,'data_limite':cutoff,'serie_diaria':[],'serie':[],'semanas':[],'unidades':[{'codigo':k,'nome':v} for k,v in EMPRESAS.items()],'ultima_atualizacao':None,'periodo':{'inicio':None,'fim':None},'periodo_disponivel':{'inicio':None,'fim':None}}
            end=min(fim or meta['fim'],meta['fim'],cutoff);start=inicio or max(meta['inicio'],end-timedelta(days=end.weekday()+15*7))
            if start>end:raise HTTPException(422,'Data inicial deve ser anterior à data final')
            # Datas expandidas apenas para reproduzir o ALL(Calendario) da segunda série RA.
            a=start-timedelta(days=start.weekday());b=min(cutoff,end+timedelta(days=6-end.weekday()))
            daily=conn.execute("SELECT data,empresa,secao,descricao,codigo,sum(quantidade) quantidade FROM pcp.diario_industria WHERE data BETWEEN %s AND %s GROUP BY data,empresa,secao,descricao,codigo",(a,b)).fetchall()
            products=conn.execute("SELECT empresa,codigo,max(descricao) descricao,1 prioridade FROM pcp.diario_industria WHERE secao='Produção' AND codigo IS NOT NULL GROUP BY empresa,codigo UNION ALL SELECT empresa,codigo,max(descricao),2 FROM pcp.diario_industria_turnos WHERE secao='Produção' AND codigo IS NOT NULL GROUP BY empresa,codigo UNION ALL SELECT empresa,codigo,max(descricao),3 FROM pcp.estoque_por_transacao WHERE codigo IS NOT NULL AND transacao IN ('27','29','38') GROUP BY empresa,codigo").fetchall()
            codes=cadastro_codigos(products,extra=relatorio=='rendimentos',mix=relatorio=='mix');wanted=sorted(set().union(*codes.values()))
            moves=conn.execute("SELECT data,empresa,codigo,transacao,sum(peso_liquido_mov) peso_liquido_mov FROM pcp.estoque_por_transacao WHERE data BETWEEN %s AND %s AND transacao IN ('27','29','38') AND CASE WHEN codigo ~ '^[0-9]+$' THEN codigo::bigint END=ANY(%s) GROUP BY data,empresa,codigo,transacao",(a,b,wanted)).fetchall()
            turnos=conn.execute("SELECT data,empresa,secao,descricao,sum(quantidade) quantidade FROM pcp.diario_industria_turnos WHERE data BETWEEN %s AND %s AND secao='Abate - Total' AND descricao='Quilos Cond (Tot+Par)' GROUP BY data,empresa,secao,descricao",(a,b)).fetchall() if relatorio=='rendimentos' else []
        calculate=(lambda week=None:calcular_mix(daily,moves,products,start,end,unidade,week,agrupar)) if relatorio=='mix' else (lambda week=None:calcular_oportunidades(daily,moves,products,turnos,start,end,unidade,week,agrupar)) if relatorio=='rendimentos' else (lambda week=None:calcular(daily,moves,products,start,end,unidade,week,agrupar))
        data=calculate(semana_filtro)
        daily_series=calcular_mix(daily,moves,products,start,end,unidade,semana_filtro,'dia') if relatorio=='mix' else calcular_oportunidades(daily,moves,products,turnos,start,end,unidade,semana_filtro,'dia') if relatorio=='rendimentos' else calcular(daily,moves,products,start,end,unidade,semana_filtro,'dia')
        return {'ok':True,'fonte':'PostgreSQL PCP','contrato':'oportunidades-mix-v1' if relatorio=='mix' else 'oportunidades-rendimentos-v1' if relatorio=='rendimentos' else 'comparativo-frigorificos-v1','pagina':pagina,'agrupar':agrupar,'data_limite':cutoff,'serie':data,'serie_diaria':daily_series,'periodo':{'inicio':start,'fim':end},'periodo_disponivel':{'inicio':meta['inicio'],'fim':meta['fim']},'ultima_atualizacao':meta['ultima'],'unidades':[{'codigo':k,'nome':v} for k,v in EMPRESAS.items()],'semanas':[{'chave':r['chave'],'ano':r['ano'],'semana':r['semana']} for r in (calcular_mix(daily,moves,products,start,end,unidade) if relatorio=='mix' else calcular_oportunidades(daily,moves,products,turnos,start,end,unidade) if relatorio=='rendimentos' else calcular(daily,moves,products,start,end,unidade))],'filtro_dias_abate':'Cabeças > 0 em Abate - Total; Recepção somente se Total estiver ausente','regra':'Medidas oficiais do PBIX: razões de pesos acumulados; recepção corrigida por compra/abate; classificação Cadastro_Produtos_PCP.'}
    @router.get('/rendimentos')
    def oportunidades(inicio:date|None=None,fim:date|None=None,unidade:str|None=Query(None,max_length=30),semana_filtro:str|None=Query(None,max_length=800,pattern=r'^\d{4}-\d{2}(,\d{4}-\d{2})*$'),pagina:int=Query(1,ge=1,le=3)):
        return dados(inicio,fim,unidade,semana_filtro,pagina,'semana','rendimentos')
    @router.get('/mix')
    def mix(inicio:date|None=None,fim:date|None=None,unidade:str|None=Query(None,max_length=30),semana_filtro:str|None=Query(None,max_length=800,pattern=r'^\d{4}-\d{2}(,\d{4}-\d{2})*$'),pagina:int=Query(1,ge=1,le=4)):
        return dados(inicio,fim,unidade,semana_filtro,pagina,'semana','mix')
    @router.get('/rendimento-geral')
    def rendimento_geral(inicio:date|None=None,fim:date|None=None,unidade:str|None=Query(None,max_length=30),mes_diario:str|None=Query(None,max_length=800,pattern=r'^\d{4}-\d{2}(,\d{4}-\d{2})*$')):
        if not selecionados(unidade)<={'10','111','geral'}:raise HTTPException(422,'Unidade não disponível')
        if mes_diario:
            try:
                for month in selecionados(mes_diario):date.fromisoformat(month+'-01')
            except ValueError:raise HTTPException(422,'Mês inválido') from None
        cutoff=limite_dados()
        with banco() as conn:
            conn.execute('SET LOCAL max_parallel_workers_per_gather=0')
            meta=conn.execute("SELECT min(data) FILTER(WHERE data<=%s) inicio,max(data) FILTER(WHERE data<=%s) fim,max(importado_em) ultima FROM pcp.diario_industria WHERE secao='Resumo da Produção' AND descricao='BASE PARA RENDIMENTO (KG)'",(cutoff,cutoff)).fetchone()
            start=inicio or (cutoff+timedelta(days=1)).replace(day=1);end=min(fim or meta['fim'],meta['fim'],cutoff) if meta['fim'] else None
            if inicio and start and end and start>end:raise HTTPException(422,'Data inicial deve ser anterior à data final')
            rows=conn.execute("SELECT data,empresa,secao,descricao,NULL::text codigo,sum(quantidade) quantidade FROM pcp.diario_industria WHERE data BETWEEN %s AND %s AND secao IN ('Resumo da Produção','Recepção de Aves Vivas','Abate - Total','Compra de Aves Vivas') GROUP BY data,empresa,secao,descricao",(start,end)).fetchall() if end and start<=end else []
        data=calcular_rendimento_geral(rows,start,end,unidade,mes_diario) if end else {'meses':[],'dias':[],'meses_disponiveis':[],'mes_diario':None}
        return {'ok':True,'contrato':'rendimento-geral-v1','fonte':'PostgreSQL PCP',**data,'serie':data['meses'],'periodo':{'inicio':start,'fim':end},'periodo_disponivel':{'inicio':meta['inicio'],'fim':meta['fim']},'data_limite':cutoff,'ultima_atualizacao':meta['ultima'],'regra':'Base acumulada / (peso vivo acumulado - mortos no transporte); consolidado ponderado pelos pesos das unidades; somente dias com abate até D−1.'}
    @router.get('/eficiencia-abate')
    def eficiencia(inicio:date|None=None,fim:date|None=None,unidade:str|None=Query(None,max_length=30),semanas:str|None=Query(None,max_length=800,pattern=r'^\d{4}-\d{2}(,\d{4}-\d{2})*$')):
        if not selecionados(unidade)<={'10','111'}:raise HTTPException(422,'Unidade não disponível')
        cutoff=limite_dados()
        with banco() as conn:
            conn.execute('SET LOCAL max_parallel_workers_per_gather=0')
            meta=conn.execute("SELECT min(data) FILTER(WHERE data<=%s) inicio,max(data) FILTER(WHERE data<=%s) fim,max(importado_em) ultima FROM pcp.diario_industria WHERE descricao='Cabeças' AND secao IN ('Abate - Total','Recepção de Aves Vivas')",(cutoff,cutoff)).fetchone()
            end=min(fim or meta['fim'],meta['fim'],cutoff) if meta['fim'] else None
            start=inicio or max(meta['inicio'],end-timedelta(days=end.weekday()+3*7)) if end else None
            if start and end and start>end:raise HTTPException(422,'Data inicial deve ser anterior à data final')
            daily=conn.execute("SELECT data,empresa,secao,descricao,sum(quantidade) quantidade FROM pcp.diario_industria WHERE data BETWEEN %s AND %s AND secao IN ('Abate - Total','Recepção de Aves Vivas') AND descricao IN ('Cabeças','Mortos Transporte (Cab)') GROUP BY data,empresa,secao,descricao",(start,end)).fetchall() if end else []
            weighings=conn.execute("SELECT data_abate,empresa,pesagem,dt_tara,hr_tara FROM pcp.movimento_geral_pesagem WHERE data_abate BETWEEN %s AND %s AND dt_tara IS NOT NULL AND operacao='ENTRADA DE AVES VIVAS'",(start,end)).fetchall() if end else []
            latest=conn.execute("SELECT max(importado_em) ultima FROM pcp.movimento_geral_pesagem WHERE data_abate BETWEEN %s AND %s",(start,end)).fetchone()['ultima'] if end else None
        data=calcular_eficiencia(daily,weighings,start,end,unidade,set(semanas.split(',')) if semanas else None) if end else {'dias':[],'resumo_semanal':[],'semanas':[]}
        return {'ok':True,'contrato':'eficiencia-abate-v1','fonte':'PostgreSQL PCP',**data,'periodo':{'inicio':start,'fim':end},'periodo_disponivel':{'inicio':meta['inicio'],'fim':meta['fim']},'data_limite':cutoff,'ultima_atualizacao':max(x for x in [meta['ultima'],latest] if x is not None) if meta['ultima'] or latest else None,'regras':{'inicio_abate':'06:00','AN_limite_turno_1':None,'AN_velocidade_turno_1':10800,'AN_velocidade_turno_2':10800,'RA_velocidade':9500,'meta':.95,'semanal':'soma das aves abatidas líquidas / soma das capacidades de abate dos mesmos dias válidos; velocidade da linha informativa = cabeças / horas','ajustes_manuais_aplicados':False}}
    @router.get('/estoque-produto-acabado')
    def estoque_pa(unidade:str=Query('10',max_length=30),data:date|None=None,produto:str|None=Query(None,max_length=200)):
        units=sorted(selecionados(unidade) or set(EMPRESAS))
        if not set(units)<=set(EMPRESAS):raise HTTPException(422,'Unidade não disponível')
        if len(units)>1:
            parts=[estoque_pa(uid,data,produto) for uid in units]
            result={**parts[0], 'unidade':','.join(units),'empresa':' / '.join(p['empresa'] for p in parts),'posicoes':[{'unidade':p['unidade'],'empresa':p['empresa'],'data_estoque':p['data_estoque'],'data_plano':p['data_plano']} for p in parts]}
            for name in ['estoque','aderencia_plano']:
                result[name]=[{**row,'unidade':part['unidade'],'empresa':part['empresa'],'produto':part['empresa']+' · '+row['produto']} for part in parts for row in part[name]]
            result['ultima_atualizacao']=max((p['ultima_atualizacao'] for p in parts if p['ultima_atualizacao']),default=None)
            result['inicio_disponivel']=min((p['inicio_disponivel'] for p in parts if p['inicio_disponivel']),default=None)
            return result
        unidade=units[0]
        cutoff=limite_dados();position=min(data or cutoff,cutoff)
        with banco() as conn:
            conn.execute('SET LOCAL max_parallel_workers_per_gather=0')
            dates={};available=[];updated=[]
            for table in ['estoque_online','plano_producao']:
                meta=conn.execute('SELECT min(data_referencia) inicio,max(data_referencia) fim,max(data_referencia) FILTER(WHERE data_referencia<=%s) posicao,max(importado_em) ultima FROM pcp.'+table+' WHERE unidade_codigo=%s AND data_referencia<=%s',(position,unidade,cutoff)).fetchone()
                dates[table]=meta['posicao']
                if meta['inicio']:available.append(meta['inicio'])
                if meta['ultima']:updated.append(meta['ultima'])
            stocks=conn.execute("SELECT codigo,descricao_produto,secao,saldo_atual,peso_sequestrado FROM pcp.estoque_online WHERE unidade_codigo=%s AND data_referencia=%s AND secao='Estoque'",(unidade,dates['estoque_online'])).fetchall() if dates['estoque_online'] else []
            plans=conn.execute('SELECT plano_producao_produto,plano_ate,producao_ate FROM pcp.plano_producao WHERE unidade_codigo=%s AND data_referencia=%s',(unidade,dates['plano_producao'])).fetchall() if dates['plano_producao'] else []
        result=calcular_estoque_pa(stocks,plans,unidade,produto)
        return {'ok':True,'contrato':'estoque-produto-acabado-v1','fonte':'PostgreSQL PCP','unidade':unidade,'empresa':EMPRESAS[unidade],**result,'data_consulta':position,'data_estoque':dates['estoque_online'],'data_plano':dates['plano_producao'],'data_limite':cutoff,'inicio_disponivel':min(available) if available else None,'ultima_atualizacao':max(updated) if updated else None,'fonte_limites':'Parâmetros oficiais param_limite_estoque','regra':'Última posição por unidade até a data escolhida/D−1; sem somar snapshots históricos. PMP=Plano Até; Produção=Produção Até; Diferença=Produção−PMP.'}
    @router.get('/gestao-produto-acabado')
    def gestao_pa(inicio:date|None=None,fim:date|None=None,unidade:str|None=Query(None,max_length=30),semana_filtro:str|None=Query(None,max_length=800,pattern=r'^\d{4}-\d{2}(,\d{4}-\d{2})*$'),semanas:str|None=Query(None,max_length=800,pattern=r'^\d{4}-\d{2}(,\d{4}-\d{2})*$')):
        if not selecionados(unidade)<={'10','111'}:raise HTTPException(422,'Unidade não disponível')
        cutoff=limite_dados()
        with banco() as conn:
            conn.execute('SET LOCAL max_parallel_workers_per_gather=0')
            meta=conn.execute("SELECT min(data) FILTER(WHERE data<=%s) inicio,max(data) FILTER(WHERE data<=%s) fim,max(importado_em) ultima FROM pcp.estoque_por_transacao WHERE transacao IN ('27','29') AND peso_liquido_mov<>0",(cutoff,cutoff)).fetchone()
            start=inicio or meta['inicio'];end=min(fim or meta['fim'],meta['fim'],cutoff) if meta['fim'] else None
            if start and end and start>end:raise HTTPException(422,'Data inicial deve ser anterior à data final')
            a=start-timedelta(days=start.weekday()) if start else None;b=min(cutoff,end+timedelta(days=6-end.weekday())) if end else None
            moves=conn.execute("SELECT data,empresa,codigo,max(descricao) descricao,transacao,sum(peso_liquido_mov) peso_liquido_mov FROM (SELECT DISTINCT codigo,descricao,data,turno,peso_liquido_mov,volumes_mov,usuario,nota_fiscal,cliente,galpao,lote,observacao,dt_sistema,hr_sistema,transacao,descricao_produto,empresa,armazem FROM pcp.estoque_por_transacao WHERE data BETWEEN %s AND %s AND transacao IN ('27','29') AND peso_liquido_mov<>0) movimentos GROUP BY data,empresa,codigo,transacao",(a,b)).fetchall() if end else []
        data=calcular_gestao(moves,start,end,unidade,semana_filtro) if end else {'serie':[],'itens_sem_valorizacao':[]}
        if semanas:
            if semana_filtro:raise HTTPException(422,'Use semanas ou semana_filtro, sem combinar os dois')
            keys=set(semanas.split(','))
            data['serie']=[w for w in data['serie'] if w['chave'] in keys]
            data['itens_sem_valorizacao']=[w for w in data['itens_sem_valorizacao'] if w['semana'] in keys]
        by_day=defaultdict(list)
        for movement in moves:
            d=movement['data']
            if start<=d<=end and (not semana_filtro or key(d) in selecionados(semana_filtro)) and (not semanas or key(d) in keys):by_day[d].append(movement)
        data['dias']=[]
        for d,items in sorted(by_day.items()):
            calculated=calcular_gestao(items,d,d,unidade)
            if calculated['serie']:data['dias'].append({**calculated['serie'][0],'chave':d.isoformat(),'data':d})
        allweeks=calcular_gestao(moves,start,end,unidade)['serie'] if end else []
        return {'ok':True,'contrato':'gestao-produto-acabado-v1','fonte':'PostgreSQL PCP + PMFOB.xlsx',**data,'semanas':[{'chave':w['chave'],'ano':w['ano'],'semana':w['semana']} for w in allweeks],'periodo':{'inicio':start,'fim':end},'periodo_disponivel':{'inicio':meta['inicio'],'fim':meta['fim']},'data_limite':cutoff,'ultima_atualizacao':meta['ultima'],'pmfob_fonte':META.get('pmfob_fonte'),'regra':'Movimentos distintos pelos campos originais do relatório Agrosys, antes dos acumulados. Graxaria: transação27, segunda a sábado, peso × faturamento/peso FOB; alternativa PM FOB Item somente AN. Retorno: abs do saldo da transação29 na semana inteira, limitado a D−1. Valores com itens sem preço sinalizados como parciais.'}
    @router.get('/aderencia-plano')
    def aderencia_plano(inicio:date,fim:date,unidade:str=Query('10,111',max_length=30),mes:str|None=Query(None,max_length=40,pattern=r'^\d{1,2}(,\d{1,2})*$'),dias:str|None=Query(None,max_length=4000,pattern=r'^\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2})*$')):
        from decimal import Decimal
        units=sorted(selecionados(unidade))or['10','111']
        if not set(units)<={'10','111'}:raise HTTPException(422,'Unidade não disponível')
        cutoff=limite_dados();end=min(fim,cutoff)
        if inicio>end:raise HTTPException(422,'Período sem datas até D−1')
        if (end-inicio).days>3660:raise HTTPException(422,'Selecione até dez anos')
        months={int(m)for m in selecionados(mes)}
        if any(m<1 or m>12 for m in months):raise HTTPException(422,'Mês inválido')
        selected_days=selecionados(dias)
        with banco()as conn:
            rows=conn.execute("SELECT DISTINCT ON (data_referencia,unidade_codigo,plano_producao_produto) data_referencia,unidade_codigo,plano_producao_produto,plano_ate,producao_ate,importado_em FROM pcp.plano_producao WHERE data_referencia BETWEEN %s AND %s AND unidade_codigo=ANY(%s) AND turno_codigo IS NULL ORDER BY data_referencia,unidade_codigo,plano_producao_produto,importado_em DESC",(inicio,end,units)).fetchall()
        items=[];updated=[]
        for r in rows:
            d=r['data_referencia']
            if months and d.month not in months or selected_days and d.isoformat()not in selected_days:continue
            product=str(r['plano_producao_produto']or'');target=Decimal(str(r['plano_ate']or 0))
            if target<=0 or not re.match(r'^\s*\d+\s*-',product):continue
            actual=Decimal(str(r['producao_ate']or 0));diff=actual-target;inside=abs(diff)<=target*Decimal('.05')
            family=next((rule['subfamilia'] for rule in META['regras'] if any(word in texto(product) for word in rule['palavras'])),'OUTROS')
            items.append({'data':d,'unidade':EMPRESAS[r['unidade_codigo']],'familia':family,'produto':product,'pmp_kg':float(target),'producao_kg':float(actual),'diferenca_kg':float(diff),'diferenca_percentual':float(diff/target),'dentro_tolerancia':inside,'situacao':'Dentro da tolerância'if inside else'Fora da tolerância','sem_pmp':False})
            if r['importado_em']:updated.append(r['importado_em'])
        inside=sum(i['dentro_tolerancia']for i in items)
        return {'ok':True,'contrato':'estoque-produto-acabado-v1','estoque':[],'aderencia_plano':items,'aderencia':inside/len(items)if items else None,'dentro':inside,'total':len(items),'meta':.85,'unidade':','.join(units),'empresa':' + '.join(EMPRESAS[u]for u in units),'data_consulta':end,'data_plano':end,'data_estoque':None,'inicio_disponivel':None,'data_limite':cutoff,'inicio':inicio,'fim':end,'ultima_atualizacao':max(updated,default=None),'regra':'Produtos/dia com plano positivo, dentro de ±5% / produtos/dia planejados. Mesma base do Comparativo x Cirúrgico.'}

    @router.get('/cirurgico-geral')
    def cirurgico(request:Request,ano:str|None=Query(None,max_length=500,pattern=r'^\d{4}(,\d{4})*$'),mes:str|None=Query(None,max_length=40,pattern=r'^\d{1,2}(,\d{1,2})*$')):
        cutoff=limite_dados();years=sorted(int(x) for x in selecionados(ano)) or [cutoff.year];months=sorted(int(x) for x in selecionados(mes)) or [cutoff.month]
        if any(y<2020 or y>2100 for y in years) or any(m<1 or m>12 for m in months):raise HTTPException(422,'Ano ou mês inválido')
        year=','.join(map(str,years));month=','.join(map(str,months))
        start=date(min(years),min(months),1);lastyear=max(years);lastmonth=max(months);end=min(cutoff,date(lastyear+lastmonth//12,lastmonth%12+1,1)-timedelta(days=1))
        source_start=start-timedelta(days=1)
        with banco() as conn:
            conn.execute('SET LOCAL max_parallel_workers_per_gather=0')
            daily=conn.execute("SELECT data,empresa,secao,descricao,codigo,sum(quantidade) quantidade FROM pcp.diario_industria WHERE data BETWEEN %s AND %s AND empresa='Real Alimentos' GROUP BY data,empresa,secao,descricao,codigo",(source_start,end)).fetchall()
            shifts=conn.execute("SELECT data,empresa,turno_codigo,secao,descricao,codigo,sum(quantidade) quantidade FROM pcp.diario_industria_turnos WHERE data BETWEEN %s AND %s AND empresa='Ave Nova' GROUP BY data,empresa,turno_codigo,secao,descricao,codigo",(source_start,end)).fetchall()
            moves=conn.execute(MOVIMENTOS_DISTINTOS,(source_start,end)).fetchall()
            products=conn.execute("SELECT empresa,codigo,max(descricao) descricao,1 prioridade FROM pcp.diario_industria WHERE secao='Produção' AND codigo IS NOT NULL GROUP BY empresa,codigo UNION ALL SELECT empresa,codigo,max(descricao),2 FROM pcp.diario_industria_turnos WHERE secao='Produção' AND codigo IS NOT NULL GROUP BY empresa,codigo").fetchall()
            meta=conn.execute("SELECT max(importado_em) ultima,min(extract(year FROM data)) ano_inicio,max(extract(year FROM data)) ano_fim FROM pcp.diario_industria WHERE data<=%s",(cutoff,)).fetchone()
            plans=conn.execute("SELECT DISTINCT ON (data_referencia,unidade_codigo,plano_producao_produto) data_referencia,unidade_codigo,plano_producao_produto,plano_ate,producao_ate FROM pcp.plano_producao WHERE data_referencia BETWEEN %s AND %s AND unidade_codigo IN ('10','111') AND turno_codigo IS NULL ORDER BY data_referencia,unidade_codigo,plano_producao_produto,importado_em DESC",(source_start,end)).fetchall()
            from pcp_paradas import acesso_autorizado
            try:mostrar_paradas=acesso_autorizado(request)
            except HTTPException:mostrar_paradas=False
            paradas=[];cobertura_paradas=[];conciliacao_historico=None
            if mostrar_paradas:
                from pcp_paradas import conciliar_historico
                conciliacao_historico=conciliar_historico(conn,cutoff)
                paradas=conn.execute("SELECT data,unidade,turno_filtro,minutos FROM pcp.paradas_producao WHERE data BETWEEN %s AND %s",(source_start,end)).fetchall()
                cobertura_paradas=conn.execute("SELECT unidade,turno_filtro,inicio,fim FROM pcp.paradas_producao_cargas WHERE status='OK' AND inicio<=%s AND fim>=%s",(end,source_start)).fetchall()
        daily=agrupar_domingo_cirurgico(daily,years,months,cutoff,preservar_data=True)
        shifts=agrupar_domingo_cirurgico(shifts,years,months,cutoff,preservar_data=True)
        moves=agrupar_domingo_cirurgico(moves,years,months,cutoff,preservar_data=True)
        from pcp_paradas import acrescentar_paradas
        paradas=agrupar_domingo_cirurgico(paradas,years,months,cutoff)
        cobertura_paradas=cobertura_domingo_cirurgico(cobertura_paradas,start,end)
        resultado=calcular_cirurgico(daily,shifts,moves,products,agrupar_domingo=True)
        # Paradas positivas também são informação, mesmo sem base de abate.
        existing={str(b['data'])[:10]for b in resultado['dias']}
        for d in sorted({r['data']for r in paradas if r['minutos']>0}):
            if d.isoformat()not in existing:
                resultado['dias'].append({'data':d,'valores':{c:[None]*14 for c in ('1','2','10','111')}})
        for m in sorted({str(b['data'])[:7]for b in resultado['dias']}-{b['mes']for b in resultado['mensal']}):
            resultado['mensal'].append({'mes':m,'valores':{c:[None]*14 for c in ('1','2','10','111')}})
        resultado['mensal'].sort(key=lambda b:b['mes'])
        if mostrar_paradas:resultado=acrescentar_paradas(resultado,paradas,cobertura_paradas,cutoff)
        if conciliacao_historico is not None:resultado['conciliacao_paradas_historico']=conciliacao_historico
        plans=agrupar_domingo_cirurgico(plans,years,months,cutoff,'data_referencia')
        resultado=acrescentar_aderencia(resultado,plans)
        from pcp_balanca import acesso_autorizado as acesso_balanca,ler,acrescentar
        try:mostrar_balanca=acesso_balanca(request)
        except HTTPException:mostrar_balanca=False
        if mostrar_balanca:
            with banco() as conn:balanca,cobertura_balanca=ler(conn,source_start,end,cutoff)
            meta['ultima']=max([v for v in [meta['ultima'],*[c['importado_em']for c in cobertura_balanca]] if v is not None],default=None)
            resultado=acrescentar(resultado,balanca,cobertura_balanca,start,end,{(y,m)for y in years for m in months},agrupar_domingo=True)
            from pcp_carregamento import acrescentar as acrescentar_tempo
            resultado=acrescentar_tempo(resultado,balanca)
        resultado=completar_calendario_cirurgico(resultado,years,months,cutoff)
        return {'ok':True,'contrato':'cirurgico-geral-v1','fonte':'PostgreSQL PCP',**resultado,'ano':year,'mes':month,'anos':list(range(int(meta['ano_inicio'] or years[0]),int(meta['ano_fim'] or years[-1])+1)),'data_limite':cutoff,'ultima_atualizacao':meta['ultima'],'regra':'Medidas oficiais por turno AN e total RA; acumulados calculados pelas somas dos pesos até D−1. Dias sem informação são ocultados. Domingo é acumulado na segunda-feira, pelas somas dos pesos e contagens originais; D−1 é preservado. Condenação menor ou igual à meta; demais indicadores maiores ou iguais à meta.'}
    @router.get('/paradas')
    def paradas(request:Request,ano:str|None=Query(None,max_length=500,pattern=r'^\d{4}(,\d{4})*$'),mes:str|None=Query(None,max_length=40,pattern=r'^\d{1,2}(,\d{1,2})*$'),dias:str|None=Query(None,max_length=4000,pattern=r'^\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2})*$'),visao:str=Query('geral',pattern=r'^(geral|1|2|10|111)(,(geral|1|2|10|111))*$')):
        from pcp_paradas import acesso_autorizado
        if not acesso_autorizado(request):raise HTTPException(403,'Abra o relatório pelo portal para validar sua sessão.')
        cutoff=limite_dados();years=sorted(int(x)for x in selecionados(ano))or[cutoff.year];months=sorted(int(x)for x in selecionados(mes))or[cutoff.month]
        if any(y<2020 or y>2100 for y in years)or any(m<1 or m>12 for m in months):raise HTTPException(422,'Ano ou mês inválido')
        where=' WHERE data<=%s AND extract(year FROM data)=ANY(%s) AND extract(month FROM data)=ANY(%s)';args=[cutoff,years,months]
        if dias:
            try:days=[date.fromisoformat(x)for x in selecionados(dias)]
            except ValueError:raise HTTPException(422,'Dia inválido')
            where+=' AND data=ANY(%s)';args.append(days)
        views=set(visao.split(','));sources=[]
        if 'geral'in views or '10'in views:sources.append(('10','todos'))
        else:
            for shift in ('1','2'):
                if shift in views:sources.append(('10',shift))
        if 'geral'in views or '111'in views:sources.append(('111','todos'))
        where+=' AND ('+' OR '.join('(unidade=%s AND turno_filtro=%s)'for _ in sources)+')'
        for unit,shift in sources:args.extend([unit,shift])
        with banco()as conn:
            rows=conn.execute('SELECT data,unidade,turno_filtro,minutos,dados_originais FROM pcp.paradas_producao'+where+' ORDER BY data,unidade,turno_filtro,linha',args).fetchall()
            coverage=conn.execute("SELECT unidade,turno_filtro,inicio,fim FROM pcp.paradas_producao_cargas WHERE status='OK'").fetchall()
        expected=[]
        for y in years:
            for m in months:
                d=date(y,m,1)
                while d.month==m and d<=cutoff:
                    if not dias or d in days:expected.append(d)
                    d+=timedelta(days=1)

        complete=bool(expected)and all(any(c['unidade']==u and c['turno_filtro']==t and c['inicio']<=d<=c['fim']for c in coverage)for d in expected for u,t in sources)
        from pcp_paradas import detalhar_paradas,dias_meta_mes
        target_days=sum(d.weekday()!=6 for d in expected)if dias else sum(dias_meta_mes(y,m,cutoff)for y in years for m in months)
        rates={}
        for u,t in sources:rates[u]=rates.get(u,0)+(60 if u=='10'and t=='todos'else 30)
        daily_target=sum(rates.values());target_minutes=daily_target*target_days
        return {'ok':True,'visao':visao,'data_limite':cutoff,'cobertura_completa':complete,'dias_meta':target_days,'meta_periodo':target_minutes,'metas_por_unidade':{u:r*target_days for u,r in rates.items()},'meta_rotulo':'Meta do período'if dias else'Meta mensal','meta_diaria':daily_target,'meta_por_unidade':len(rates)>1,**detalhar_paradas(rows)}
    from pcp_condenacoes import criar_router
    router.include_router(criar_router(banco,limite_dados))
    from pcp_balanca import criar_router as criar_router_balanca
    router.include_router(criar_router_balanca(banco,limite_dados))
    return router
