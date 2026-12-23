"use strict";
(()=>{const $=id=>document.getElementById(id),number=(v,d=2)=>Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}),today=new Date(),calendarParts=Object.fromEntries(new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(today).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)])),referenceDay=new Date(Date.UTC(calendarParts.year,calendarParts.month-1,calendarParts.day-1,12)),nowYear=referenceDay.getUTCFullYear(),nowMonth=referenceDay.getUTCMonth()+1;let mode='corrente',payload=null,generation=0,controller,aveView='pcp_10',pcpState='loading',pcpError='';
for(let year=calendarParts.year;year>=2023;year--)$('heatYear').add(new Option(year,year));for(let m=1;m<=12;m++)$('heatMonth').add(new Option(new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,m-1,1))),m));$('heatYear').value=nowYear;$('heatMonth').value=nowMonth;$('heatPeriodField').hidden=true;
const metricValue=(metric,value)=>value==null?'—':metric.unidade==='R$'?Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):number(value,metric.decimais);
function dailyMetric(metric){
 if(metric.id!=='diarias')return metric;
 const target=5000,value=metric.valor,delta=value==null?null:(value-target)/target*100;
 const [color,situation]=delta==null?['sem-dados',metric.situacao==='Consulta temporariamente indisponível'?metric.situacao:'Sem lançamentos no período']:delta<=0?['verde','Meta atingida']:delta<=1?['amarelo','Até 1% acima']:delta<3?['laranja','De 1% a menos de 3% acima']:['vermelho','3% ou mais acima'];
 return {...metric,meta:target,desvio:delta,desvio_unidade:'%',cor:color,direcao:'menor',situacao:situation};
}
const dateText=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?'—':d.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});};
const missingLogistics=()=>({id:'logistica',nome:'Logística',consulta_indisponivel:true,indicadores:[['otif','OTIF',95,'%'],['ocs_complemento','OCs com complemento',null,'%'],['diarias','Diárias',5000,'R$']].map(([id,nome,meta,unidade])=>({id,nome,meta,unidade,decimais:2,valor:null,desvio:null,cor:'sem-dados',situacao:'Consulta temporariamente indisponível'}))});
function missingPcp(id){
 const ave=id==='pcp_10',loading=pcpState==='loading',failed=pcpState==='error',message=loading?'Carregando PCP\u2026':failed?'Consulta PCP indispon\u00edvel':'Sem dados no per\u00edodo';
 const specs=[['rendimento','Rendimento',72.2,'%',2],['condenacao','% Cond (Tot+Par Quilos)',3,'%',2],['eficiencia','Efici\u00eancia de abate',98,'%',2],['aves_media','Aves m\u00e9dias por dia',null,'aves/dia',0],['paradas','Paradas de produ\u00e7\u00e3o',ave?60:30,ave?'min/dia':'min/turno',1],['velocidade','Velocidade da linha',ave?11500:12000,'aves/h',0]];
 return {id,nome:ave?'PCP \u2014 Ave Nova':'PCP \u2014 Real Alimentos',consulta_carregando:loading,consulta_indisponivel:failed,indicadores:specs.map(([id,nome,meta,unidade,decimais])=>({id,nome,meta,unidade,decimais,valor:null,desvio:null,cor:'sem-dados',situacao:message,erro:failed?pcpError:null}))};
}
const sectors=row=>{
 const source=row.setores||[{id:'producao_frango',nome:'Produ\u00e7\u00e3o de Frango',indicadores:row.indicadores}];
 const complete=[...source,...(source.some(s=>s.id==='logistica')?[]:[missingLogistics()]),...['pcp_10','pcp_111'].filter(id=>!source.some(s=>s.id===id)).map(missingPcp)];
 return complete.filter(sector=>!['pcp_1','pcp_2'].includes(sector.id)).map(sector=>({...sector,indicadores:(sector.indicadores||[]).filter(metric=>metric.id!=='incubacao_prazo').map(dailyMetric)}));
};
const metricOrder=sector=>sector.id==='producao_frango'?['ca','gmd','mortalidade','idade','peso_medio']:sector.id.startsWith('pcp_')?['rendimento','condenacao','eficiencia','aves_media','paradas','velocidade']:[];
const orderedMetrics=sector=>{const order=metricOrder(sector);return [...sector.indicadores].sort((a,b)=>{const rank=id=>order.includes(id)?order.indexOf(id):order.length;return rank(a.id)-rank(b.id);});};
function makeTile(metric,row,sectorId){const tile=document.createElement('article');tile.className='heat-tile '+metric.cor;tile.dataset.metric=metric.id;const decimals=metric.id==='aves_media'?0:metric.decimais;const name=document.createElement('h3');name.textContent=metric.nome;const val=document.createElement('div');val.className='heat-value';val.textContent=metric.unidade==='R$'?metricValue(metric,metric.valor):metric.valor==null?'—':number(metric.valor,decimals);const unit=document.createElement('small');unit.textContent=metric.unidade==='R$'?'':metric.unidade;val.append(unit);const target=document.createElement('p');target.className='heat-target';target.textContent=metric.meta==null?'Meta a definir':'Meta '+number(metric.meta,decimals)+(metric.unidade?' '+metric.unidade:'');const deviation=document.createElement('span');deviation.className='heat-deviation';deviation.textContent=metric.desvio==null?'Sem base':(metric.desvio>0?'+':'')+number(metric.desvio)+(metric.desvio_unidade==='p.p.'?' p.p.':'%')+' vs. meta';const situation=document.createElement('span');situation.className='heat-situation';situation.textContent=metric.situacao;tile.append(name,val,target,deviation,situation);tile.title=metric.formula||metric.nome;tile.setAttribute('aria-label',metric.nome+': '+(metric.valor==null?'Sem dados':number(metric.valor,decimals)+' '+metric.unidade)+'. Meta '+number(metric.meta,decimals)+'. '+metric.situacao);tile.tabIndex=0;tile.setAttribute('role','button');tile.setAttribute('aria-haspopup','dialog');tile.title=metric.nome+' · '+(['ca','mortalidade','idade','paradas','condenacao'].includes(metric.id)?'Quanto menor, melhor':'Quanto maior, melhor')+' · Clique para ver o histórico do período selecionado.';if(sectorId==='logistica'&&metric.id==='otif')tile.title=metric.formula+' '+(metric.pedidos_atendidos||0)+' de '+(metric.pedidos_avaliados||0)+' pedidos avaliáveis.';if(metric.id==='ocs_complemento'){tile.classList.add('heat-complemento');tile.title=metric.formula+' '+number(metric.ocs_com_complemento||0,0)+' de '+number(metric.total_ocs||0,0)+' OCs';}if(metric.id==='diarias'){tile.classList.add('heat-diarias');target.textContent='Meta '+metricValue(metric,metric.meta);tile.title=metric.formula+' '+number(metric.registros||0,0)+' lançamentos. Quanto menor, melhor.';tile.setAttribute('aria-label',metric.nome+': '+metricValue(metric,metric.valor)+'. Meta '+metricValue(metric,metric.meta)+'. '+situation.textContent);}if(metric.erro)tile.title=metric.erro;tile.onclick=()=>openMetricHistory(metric,row,sectorId);tile.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openMetricHistory(metric,row,sectorId);}};return tile;}
let annualCostState='loading',annualCostError='';
function costCard(cost,code,label){
 const tile=document.createElement('a');tile.className='heat-tile heat-cost';tile.dataset.cost='custo_total_kg';tile.dataset.plant=code;
 const title=document.createElement('h3');title.textContent=label+' \u00b7 Custo ração';
 const value=document.createElement('div');value.className='heat-value';value.textContent=cost?.custo_total_kg==null?'\u2014':'R$ '+number(cost.custo_total_kg,2);
 const unit=document.createElement('small');unit.textContent='/kg';value.append(unit);
 const reference=document.createElement('p');reference.className='heat-target';reference.textContent=mode==='ano'?OverviewFactoryCosts.reference(cost,$('heatYear').value):cost?.ano&&cost?.mes?'Refer\u00eancia: '+String(cost.mes).padStart(2,'0')+'/'+cost.ano:'Sem m\u00eas dispon\u00edvel';
 const q=new URLSearchParams({planta_codigo:code});if(mode==='ano')q.set('ano',$('heatYear').value);else{if(cost?.ano)q.set('ano',cost.ano);if(cost?.mes)q.set('mes',cost.mes);}
 if(mode==='ano'&&!cost){reference.textContent=annualCostState==='loading'?'Carregando\u2026':annualCostState==='error'?'Custo indispon\u00edvel':reference.textContent;}
 tile.href=OverviewNavigation.link('https://controladoriagranja.github.io/bi-fabrica-racao/custo-producao.html?'+q);tile.title=mode==='ano'&&annualCostError?annualCostError:label+' \u00b7 '+reference.textContent;tile.append(title,value,reference);return tile;
}
function chosenRows(){
 const rows=OverviewPeriods.options(payload,mode);
 return mode==='corrente'||mode==='ano'?rows:OverviewPeriods.selected(payload,mode,OverviewPeriods.values($('heatPeriod')));
}
function currentRow(){
 if(!payload)return null;const rows=chosenRows();
 return rows.length>1?OverviewPeriods.aggregate(rows,rows.length+' per\u00edodos selecionados'):rows[0]||null;
}
function contextFor(row){return {key:row.chave,label:row.rotulo,mode,cutoff:payload.fim,start:payload.inicio,selection:chosenRows()};}
function renderFactoryCosts(){
 const costs=Array.isArray(payload.custos_fabrica_racao)?payload.custos_fabrica_racao:[],find=code=>costs.find(c=>String(c.planta_codigo)===code);
 const panel=document.createElement('section');panel.className='heat-sector heat-factory';panel.dataset.sector='fabrica_racao';
 const header=document.createElement('header'),title=document.createElement('h3'),note=document.createElement('p');title.textContent='F\u00e1brica de Ra\u00e7\u00e3o Igaratinga';note.textContent=(mode==='ano'?'Custo: meses dispon\u00edveis do ano · Indicadores: per\u00edodo selecionado at\u00e9 D\u22121':'Custo: \u00faltimo m\u00eas dispon\u00edvel \u00b7 Indicadores: per\u00edodo selecionado at\u00e9 D\u22121');header.append(title,note);
 const map=document.createElement('div');map.className='heat-sector-map';const igaratinga=costCard(find('3'),'3','Igaratinga');map.append(igaratinga);
 const selected=currentRow();
 const signature=selected?JSON.stringify([mode,payload.inicio,payload.fim,chosenRows().map(r=>[r.chave,r.periodos_origem?.map(p=>p.chave)])]):null;
 if(signature&&factoryMemo?.signature===signature){panel.append(header,factoryMemo.map);const oldCost=factoryMemo.map.querySelector('[data-plant="3"]');if(oldCost)oldCost.replaceWith(costCard(find('3'),'3','Igaratinga'));}
 else if(selected){const context=contextFor(selected);OverviewMixing.mount(map,context);OverviewFactory.mount(map,context);map.append(map.querySelector('.heat-mixing'),map.querySelector('[data-metric=factory_stops]'),map.querySelector('[data-metric=factory_occupation]'),igaratinga);}
 if(!panel.contains(header)){panel.append(header,map);if(signature)factoryMemo={signature,map};}
 const matrices=$('heatMap').querySelector('[data-sector="matrizes"]');
 if(matrices){matrices.querySelector('header h3').textContent='Matrizes, Incubat\u00f3rio e F\u00e1brica de Ra\u00e7\u00e3o Salom\u00e9';matrices.classList.add('heat-matrices-salome');const salome=costCard(find('5'),'5','Salom\u00e9');salome.classList.add('heat-salome');const matricesMap=matrices.querySelector('.heat-sector-map');const eggs=matricesMap.querySelector('[data-metric=producao_ovos]');if(eggs)matricesMap.prepend(eggs);matricesMap.append(salome);const column=document.createElement('div');column.className='heat-sector-stack heat-sector-stack--matrizes';matrices.replaceWith(column);column.append(matrices,panel);}
 else {const first=$('heatMap').firstChild;$('heatMap').insertBefore(panel,first);}
}
function selectPeriod(){if(!payload)return;const row=currentRow();$('heatMap').replaceChildren();if(!row){renderFactoryCosts();return;}$('heatTitle').textContent='Indicadores por setor · '+row.rotulo;$('heatContext').textContent=(mode==='ano'?'Dados até D−1 · Custos de ração: acumulado dos meses disponíveis do ano · Referência em cada quadro':'Dados até D−1 · Custos de ração: último mês fechado disponível · Referência em cada quadro');const available=new Map();for(const period of payload.periodos)for(const sector of sectors(period))if(!available.has(sector.id))available.set(sector.id,sector);for(const sector of sectors(row))available.set(sector.id,sector);for(const original of [...available.values()].sort((a,b)=>['matrizes','producao_frango','pcp_10','pcp_1','pcp_2','pcp_111','logistica'].indexOf(a.id)-['matrizes','producao_frango','pcp_10','pcp_1','pcp_2','pcp_111','logistica'].indexOf(b.id))){let sector=sectors(row).find(s=>s.id===original.id),sourceRow=row;if(!row.media_periodos&&original.id!=='logistica'&&!sector?.consulta_carregando&&!sector?.consulta_indisponivel&&(!sector||!sector.indicadores.some(m=>m.valor!=null))){const previous=payload.periodos.filter(p=>p.chave<=row.chave&&sectors(p).some(s=>s.id===original.id&&s.indicadores.some(m=>m.valor!=null))).at(-1);if(previous){sourceRow=previous;sector=sectors(previous).find(s=>s.id===original.id);}else{sector={...original,dias_com_abate:0,lotes:0,indicadores:original.indicadores.map(m=>({...m,valor:null,desvio:null,cor:'sem-dados',situacao:'Sem dados no período'}))};}}const panel=document.createElement('section');panel.className='heat-sector';panel.dataset.sector=sector.id;const header=document.createElement('header');const title=document.createElement('h3');title.textContent=sector.id==='pcp_10'?'PCP — Ave Nova':sector.nome;const subtitle=document.createElement('p');subtitle.textContent=sector.id==='producao_frango'?(sector.lotes||row.lotes||0)+' lotes · Data de abate':(sector.dias_com_abate||0)+' dias com abate · '+(sector.id==='pcp_10'?'Geral · Paradas: média por dia':'Paradas: média por turno');if(sector.id==='matrizes')subtitle.textContent='Todas as empresas · Matrizes e Incubatório';if(sector.id==='logistica')subtitle.textContent=sector.consulta_indisponivel?'Consulta temporariamente indisponível':(sector.pedidos_avaliados||0)+' pedidos avaliáveis · '+(sector.pedidos_pendentes||0)+' pendentes de avaliação';if(sector.id.startsWith('pcp_')&&(sector.consulta_carregando||sector.consulta_indisponivel))subtitle.textContent=sector.consulta_carregando?'Carregando PCP\u2026':'Consulta PCP indispon\u00edvel';header.append(title,subtitle);if(sourceRow!==row){subtitle.textContent+=' · Último período com dados: '+sourceRow.rotulo;panel.classList.add('heat-previous');}else{subtitle.textContent+=' · '+row.rotulo;} const map=document.createElement('div');map.className='heat-sector-map';for(const metric of orderedMetrics(sector).filter(m=>!(['pcp_1','pcp_2'].includes(sector.id)&&m.id==='velocidade'))){let shown=metric,metricRow=sourceRow;if(!row.media_periodos&&sector.id==='matrizes'&&metric.valor==null){const previous=payload.periodos.filter(p=>p.chave<=row.chave&&sectors(p).some(s=>s.id===sector.id&&s.indicadores.some(m=>m.id===metric.id&&m.valor!=null))).at(-1);if(previous){metricRow=previous;shown=sectors(previous).find(s=>s.id===sector.id).indicadores.find(m=>m.id===metric.id);}}const tile=makeTile(shown,metricRow,sector.id);map.append(tile);}panel.append(header,map);$('heatMap').append(panel);}renderFactoryCosts();}
const returnState=new URLSearchParams(location.search);
if(['corrente','dia','semana','ano'].includes(returnState.get('visao'))){
 mode=returnState.get('visao');
 for(const [id,key]of [['heatYear','ano'],['heatMonth','mes']]){const wanted=new Set((returnState.get(key)||'').split(','));if([...$(id).options].some(o=>wanted.has(o.value)))for(const o of $(id).options)o.selected=wanted.has(o.value);}
}
let restoredPeriod=false;
function modeFields(){
 $('heatMonthField').hidden=mode==='semana'||mode==='ano';$('heatPeriodField').hidden=mode==='corrente'||mode==='ano';
 for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
}
modeFields();

let historyChart=null,historyGeneration=0,historyController=null;const historyCache=new Map();
const historyDialog=document.createElement('dialog');historyDialog.className='heat-history-dialog';historyDialog.innerHTML='<header><div><h2 id="metricHistoryTitle"></h2><p id="metricHistorySector"></p></div><div><a class="button" id="metricIndicatorLink">Ir para indicador →</a> <button type="button" id="metricHistoryClose">Fechar</button></div></header><div class="heat-chart-body"><p id="metricHistoryStatus" role="status"></p><div id="metricHistoryChart" role="img" aria-label="Histórico do indicador"></div><div id="metricHistoryScroll" class="heat-history-scroll" tabindex="0" role="region" aria-label="Rolar histórico para os lados"><div></div></div><p id="metricHistoryFormula"></p><p id="metricHistoryNote" class="heat-chart-note">Períodos sem base não são substituídos por zero. Passe o mouse nos pontos para consultar os valores.</p></div>';
document.body.append(historyDialog);$('metricHistoryClose').onclick=()=>historyDialog.close();historyDialog.onclick=e=>{if(e.target===historyDialog)historyDialog.close();};historyDialog.onclose=()=>{historyGeneration++;historyController?.abort();historyChart?.dispose();historyChart=null;};window.addEventListener('resize',()=>historyChart?.resize());
async function monthlyHistory(year,signal){const cached=historyCache.get(year);if(cached&&Date.now()-cached.at<300000)return cached.data;const base=await apiGet(APP_CONFIG.endpoints.desempenho,{mapa_calor:'mes',ano:year,mes:1},{signal});const data=await OverviewEfficiency.enrich(base,'mes',signal);historyCache.set(year,{at:Date.now(),data});return data;}
async function annualHistory(year,sectorId,signal){
 const stage=sectorId.startsWith('pcp_')?'pcp':sectorId==='matrizes'?'matrizes':sectorId==='logistica'?'logistica':'producao_frango',key='ano|'+stage+'|'+year;
 const cached=historyCache.get(key);if(cached&&Date.now()-cached.at<300000)return cached.data;
 const base=await apiGet(APP_CONFIG.endpoints.desempenho,{mapa_calor:'ano',ano:year,mes:1,etapa:stage},{signal});
 const data=stage==='pcp'?await OverviewEfficiency.enrich(base,'ano',signal):base;
 historyCache.set(key,{at:Date.now(),data});return data;
}
function indicatorLink(metric,row,sectorId){
 const start=row.chave.slice(0,10),date=new Date(start+'T12:00:00Z');
 let end=start;
 if(mode==='ano')end=date.getUTCFullYear()+'-12-31';
 else if(mode==='corrente'||mode==='mes')end=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).toISOString().slice(0,10);
 else if(mode==='semana'){date.setUTCDate(date.getUTCDate()+6);end=date.toISOString().slice(0,10);}
 const back=new URLSearchParams({visao:mode,ano:OverviewPeriods.values($('heatYear')).join(','),mes:OverviewPeriods.values($('heatMonth')).join(','),periodo:OverviewPeriods.values($('heatPeriod')).join(',')});const q=new URLSearchParams({origem:'visao-geral',retorno:back.toString(),ano:start.slice(0,4),mes:String(Number(start.slice(5,7))),data_inicio:start,data_fim:end});
 if(sectorId==='producao_frango'){q.set('indicador',metric.id);return 'https://controladoriagranja.github.io/bi-zootecnico/detalhes.html?'+q;}
 if(sectorId==='logistica'&&metric.id==='diarias')return 'https://controladoriagranja.github.io/bi-Logistica/index.html?'+new URLSearchParams({relatorio:'diarias',inicio:payload.inicio&&start<payload.inicio?payload.inicio:start,fim:end>payload.fim?payload.fim:end,periodo:mode==='corrente'||mode==='ano'?'mes':mode});
 if(sectorId==='logistica'&&metric.id==='ocs_complemento')return 'https://controladoriagranja.github.io/bi-Logistica/index.html?'+new URLSearchParams({relatorio:'frete',inicio:payload.inicio&&start<payload.inicio?payload.inicio:start,fim:end>payload.fim?payload.fim:end,periodo:mode==='corrente'||mode==='ano'?'mes':mode})+'#frete-complemento';
 if(sectorId==='logistica')return 'https://controladoriagranja.github.io/bi-Logistica/otif.html?'+new URLSearchParams({inicio:start,fim:end>payload.fim?payload.fim:end});
 if(sectorId==='matrizes')return 'https://controladoriagranja.github.io/Bi-Matrizes/'+(metric.id==='producao_ovos'?'producao.html':'incubatorio.html')+'?'+q;
 if(metric.id==='eficiencia'&&['pcp_10','pcp_111'].includes(sectorId)){q.set('relatorio','g5');q.set('unidade',sectorId==='pcp_111'?'111':'10');q.set('indicador','eficiencia');q.set('resumo',mode==='corrente'||mode==='mes'||mode==='ano'?'mes':'semana');if(payload.fim&&end>payload.fim)q.set('data_fim',payload.fim);return 'https://controladoriagranja.github.io/BI-PCP/index.html?'+q;}
 q.set('relatorio',metric.id==='velocidade'?'g5':'g8');q.set('unidade',sectorId==='pcp_111'?'111':'10');q.set('indicador',metric.id);
 return 'https://controladoriagranja.github.io/BI-PCP/index.html?'+q;
}
async function openMetricHistory(metric,row,sectorId){row=currentRow()||row;const historyMode=mode==='corrente'?'mes':mode,historyLabel={ano:'anual',mes:'mensal',semana:'semanal',dia:'diário'}[historyMode],periodName={ano:'Anos',mes:'Meses',semana:'Semanas',dia:'Dias'}[historyMode];$('metricHistoryNote').textContent=periodName+' sem base não são substituídos por zero. Arraste a barra abaixo do gráfico para ver os outros períodos. Passe o mouse nos pontos para consultar os valores.';$('metricHistoryChart').setAttribute('aria-label','Histórico '+historyLabel+' do indicador');$('metricIndicatorLink').href=OverviewNavigation.link(indicatorLink(metric,row,sectorId));const id=++historyGeneration;historyController?.abort();historyController=new AbortController();historyChart?.dispose();historyChart=null;$('metricHistoryChart').replaceChildren();$('metricHistoryScroll').hidden=true;$('metricHistoryTitle').textContent=metric.nome+' · Histórico '+historyLabel;$('metricHistorySector').textContent=sectors(row).find(s=>s.id===sectorId)?.nome||sectorId;$('metricHistoryFormula').textContent=(metric.formula||'Mesma fórmula e base do relatório do setor; consolidação do período selecionado na API.')+' '+(metric.id==='diarias'?'Quanto menor, melhor.':metric.id==='ocs_complemento'?'Quanto maior, melhor.':['ca','mortalidade','idade','paradas','condenacao'].includes(metric.id)?'Quanto menor, melhor.':'Quanto maior, melhor.');$('metricHistoryStatus').textContent='Carregando histórico…';if(!historyDialog.open)historyDialog.showModal();try{const anchorKey=OverviewPeriods.leaves(chosenRows()).map(r=>r.chave).sort().at(-1)||row.chave,anchor=new Date(anchorKey+'T12:00:00Z'),first=new Date(anchor);
let answers;
if(historyMode==='ano'){
 first.setUTCFullYear(2023,0,1);anchor.setUTCMonth(0,1);
 const years=Array.from({length:anchor.getUTCFullYear()-2023+1},(_,i)=>2023+i);
 answers=await Promise.all(years.map(year=>annualHistory(year,sectorId,historyController.signal)));
}else if(historyMode==='mes'){
 anchor.setUTCDate(1);first.setUTCDate(1);first.setUTCMonth(mode==='ano'?0:first.getUTCMonth()-11);if(mode==='ano'){first.setUTCFullYear(Number(OverviewPeriods.values($('heatYear')).sort()[0]));anchor.setUTCMonth(11);}
 const years=(mode==='ano'?OverviewPeriods.values($('heatYear')).map(Number):[...new Set([first.getUTCFullYear(),anchor.getUTCFullYear()])]).filter(y=>y>=2023);
 answers=await Promise.all(years.map(year=>monthlyHistory(year,historyController.signal)));
}else{
 // The dashboard already loaded the API's daily or weekly aggregation.
 // Reuse it instead of requesting and relabeling monthly values.
 answers=[payload];
 first.setUTCDate(1);
 // Show the whole selected month up to the API's D-1 cutoff, even when
 // the user clicked an earlier day or week in that month.
 anchor.setUTCMonth(anchor.getUTCMonth()+1,0);
 const cutoff=new Date(payload.fim+'T12:00:00Z');
 if(!Number.isNaN(cutoff.getTime())&&cutoff<anchor)anchor.setTime(cutoff.getTime());
 if(historyMode==='semana'){
  first.setUTCDate(first.getUTCDate()-((first.getUTCDay()+6)%7));
 }
}
if(id!==historyGeneration||!historyDialog.open)return;
const key=d=>d.toISOString().slice(0,10),periods=new Map(answers.flatMap(a=>a.periodos).map(p=>[p.chave,p]));
const variableBirdTarget=historyMode==='ano'||metric.id==='aves_media'&&['pcp_10','pcp_111'].includes(sectorId);
const variableEggTarget=sectorId==='matrizes'&&metric.id==='producao_ovos',variableTarget=variableBirdTarget||variableEggTarget,targetName=variableEggTarget?'STD Produção de Ovos':'Meta';
const labels=[],values=[],targets=[];
for(let d=new Date(first);d<=anchor;){
 const r=periods.get(key(d)),m=r&&sectors(r).find(s=>s.id===sectorId)?.indicadores.find(m=>m.id===metric.id);
 let label;
 if(historyMode==='ano')label=key(d).slice(0,4);
 else if(historyMode==='mes')label=key(d).slice(5,7)+'/'+key(d).slice(0,4);
 else if(historyMode==='dia')label=key(d).split('-').reverse().join('/');
 else{
  const iso=new Date(d);iso.setUTCDate(iso.getUTCDate()+3-((iso.getUTCDay()+6)%7));
  const isoYear=iso.getUTCFullYear(),week=Math.ceil((((iso-new Date(Date.UTC(isoYear,0,1,12)))/86400000)+1)/7);
  label='SEM'+String(week).padStart(2,'0')+'/'+String(isoYear).slice(-2);
 }
 labels.push(label);values.push(m?.valor??null);targets.push(m?.valor!=null&&Number.isFinite(m?.meta)&&(variableEggTarget?m.meta>=0:m.meta>0)?m.meta:null);
 if(historyMode==='ano')d.setUTCFullYear(d.getUTCFullYear()+1);
 else if(historyMode==='mes')d.setUTCMonth(d.getUTCMonth()+1);
 else d.setUTCDate(d.getUTCDate()+(historyMode==='semana'?7:1));
}
const targetValues=targets.filter(Number.isFinite),targetMin=variableTarget?(targetValues.length?Math.min(...targetValues):null):metric.meta,targetMax=variableTarget?(targetValues.length?Math.max(...targetValues):null):metric.meta;
const available=values.filter(v=>v!=null).length;$('metricHistoryStatus').textContent=available?(['mes','ano'].includes(historyMode)?'':row.chave.slice(5,7)+'/'+row.chave.slice(0,4)+' · ')+labels[0]+' a '+labels.at(-1)+' · '+available+' '+periodName.toLowerCase()+' com dados':(metric.id==='velocidade'&&['pcp_1','pcp_2'].includes(sectorId)?'Velocidade por turno indisponível: a fonte não informa as horas trabalhadas de cada turno.':'Sem base disponível para este indicador no período.');historyChart=echarts.init($('metricHistoryChart'));const visiblePoints=Math.max(2,Math.floor((historyChart.getWidth()-(metric.unidade==='R$'?145:110))/105)),lastPoint=Math.max(0,labels.length-1),firstPoint=Math.max(0,labels.length-visiblePoints);historyChart.setOption({animationDuration:250,textStyle:{fontFamily:'Geist, Arial, sans-serif'},legend:{top:4,data:variableTarget?[metric.nome,targetName]:[metric.nome],textStyle:{fontSize:11,color:'#666'}},grid:{left:metric.unidade==='R$'?110:75,right:35,top:55,bottom:45},dataZoom:[{type:'inside',disabled:true,xAxisIndex:0,filterMode:'none',startValue:firstPoint,endValue:lastPoint}],tooltip:{trigger:'axis',valueFormatter:v=>v==null?'Sem dados':metric.unidade==='R$'?metricValue(metric,v):number(v,metric.decimais)+' '+metric.unidade},xAxis:{type:'category',data:labels,boundaryGap:true,axisLabel:{fontSize:12,interval:0,hideOverlap:false}},yAxis:{type:'value',scale:true,min:v=>Math.min(v.min,targetMin??v.min)-Math.max(v.max-v.min,Math.abs(targetMax??v.max??0)*.02)*.15,max:v=>Math.max(v.max,targetMax??v.max)+Math.max(v.max-v.min,Math.abs(targetMax??v.max??0)*.02)*.2,axisLabel:{fontSize:11,formatter:v=>metric.unidade==='R$'?metricValue(metric,v):number(v,Math.min(metric.decimais,2))+(metric.unidade==='%'?'%':'')},splitNumber:5,splitLine:{lineStyle:{color:'#e7e7e7'}}},series:[{name:metric.nome,type:'line',data:values,connectNulls:false,symbol:'circle',symbolSize:7,lineStyle:{color:'#7c1c2b',width:2},itemStyle:{color:'#7c1c2b'},label:{show:true,position:'top',fontSize:11,fontWeight:500,color:'#7c1c2b',backgroundColor:'#fff',padding:[2,4],distance:8,formatter:p=>p.value==null?'':metricValue(metric,p.value)},markLine:{symbol:'none',lineStyle:{color:'#ac8642',type:'dashed'},label:{formatter:'Meta '+(metric.unidade==='R$'?metricValue(metric,metric.meta):number(metric.meta,metric.decimais)),position:'insideEndTop'},data:variableTarget||metric.meta==null?[]:[{yAxis:metric.meta}]}},...(variableTarget?[{name:targetName,type:'line',data:targets,connectNulls:false,step:false,symbol:'circle',symbolSize:3,lineStyle:{color:'#ac8642',type:'dashed',width:1},itemStyle:{color:'#ac8642'},label:{show:true,position:'top',fontSize:11,fontWeight:500,color:'#ac8642',backgroundColor:'#fff',padding:[2,4],distance:8,formatter:p=>p.value==null?'':metricValue(metric,p.value)}}]:[])]});const scroll=$('metricHistoryScroll'),scrollSpan=Math.max(0,labels.length-visiblePoints);
scroll.hidden=scrollSpan===0;scroll.style.marginLeft=metric.unidade==='R$'?'110px':'';
if(scrollSpan){
 scroll.firstElementChild.style.width=(scroll.clientWidth*labels.length/visiblePoints)+'px';
 scroll.onscroll=()=>{if(!historyChart)return;const max=scroll.scrollWidth-scroll.clientWidth;if(max<=0)return;const start=Math.round(scroll.scrollLeft/max*scrollSpan);historyChart.dispatchAction({type:'dataZoom',startValue:start,endValue:start+visiblePoints-1});};
 scroll.scrollLeft=scroll.scrollWidth;
}
}catch(e){if(e.name==='AbortError'||id!==historyGeneration)return;$('metricHistoryStatus').textContent='Não foi possível consultar o histórico. '+(e.message||'Tente novamente.');}}
let loadingFrame=0;
function centerLoading(show,id=generation){
 cancelAnimationFrame(loadingFrame);
 const overlay=$('heatLoading');if(!overlay)return;
 if(show)overlay.hidden=false;
 else loadingFrame=requestAnimationFrame(()=>{if(id===generation)overlay.hidden=true;});
}
let sourceAnswers=new Map(),factoryMemo=null;
function renderProgress(id){
 if(id!==generation)return;
 const combined=OverviewPeriods.merge([...sourceAnswers.values()]);if(!combined)return;
 payload={...combined,...selectionWindow(),consultas:queryPlan()};
 const previous=OverviewPeriods.values($('heatPeriod'));
 const rows=OverviewPeriods.options(payload,mode);
 if(rows.length){
  const requested=!restoredPeriod?(returnState.get('periodo')||'').split(','):previous;
  const kept=rows.filter(r=>requested.includes(r.chave)).map(r=>r.chave);
  const selected=new Set(mode==='corrente'||mode==='ano'?rows.map(r=>r.chave):kept.length?kept:[rows.at(-1).chave]);
  $('heatPeriod').replaceChildren(...rows.map(r=>new Option(r.rotulo,r.chave,false,selected.has(r.chave))));
  restoredPeriod=true;
 }
 $('heatUpdated').textContent=dateText(payload.atualizado_em);modeFields();
 $('heatContent').hidden=!payload.periodos.length&&!payload.custos_fabrica_racao?.length;
 if(!$('heatContent').hidden){selectPeriod();centerLoading(false,id);}
}
function selectionWindow(){
 const cutoff=referenceDay.toISOString().slice(0,10),scopes=queryPlan();
 const ranges=scopes.map(scope=>{
  const yearly=scope.mapa_calor==='ano'||scope.mapa_calor==='mes'||scope.mapa_calor==='semana',year=Number(scope.ano),month=yearly?1:Number(scope.mes);
  const inicio=scope.ano+'-'+String(month).padStart(2,'0')+'-01',last=yearly?scope.ano+'-12-31':new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
  return {inicio,fim:last<cutoff?last:cutoff};
 });
 return {inicio:ranges.map(r=>r.inicio).sort()[0],fim:ranges.map(r=>r.fim).sort().at(-1)};
}
function queryPlan(){
 const years=OverviewPeriods.values($('heatYear')),months=OverviewPeriods.values($('heatMonth')),plan=[];
 for(const year of years){
  if(mode==='ano'||mode==='semana')plan.push({mapa_calor:mode==='ano'?'ano':'semana',ano:year,mes:'1'});
  else for(const month of months)plan.push({mapa_calor:mode,ano:year,mes:month});
 }
 return plan;
}
async function load(){
 if(window.PortalFilterUI?.defer(()=>load(),2))return;
 OverviewMixing.cancel();const id=++generation;controller?.abort();controller=new AbortController();
 const signal=controller.signal,view=mode,plan=queryPlan(),finish=ApiActivity.begin();
 sourceAnswers=new Map();factoryMemo=null;pcpState='loading';pcpError='';annualCostState='loading';annualCostError='';
 centerLoading(true,id);$('heatStatus').textContent='';$('heatStatus').classList.remove('heat-error','heat-failure');
 if(!plan.length){finish();payload=null;$('heatContent').hidden=true;centerLoading(false,id);$('heatStatus').classList.add('heat-failure');$('heatStatus').textContent='Selecione ao menos um ano e um per\u00edodo.';return;}
 const stages=['producao_frango','matrizes','fabrica','pcp','logistica'],jobs=stages.flatMap(etapa=>(etapa==='fabrica'?plan.slice(0,1):plan).map(params=>({...params,etapa}))),errors=[];
 let next=0,fatal=false;
 async function worker(){
  while(next<jobs.length&&!signal.aborted&&!fatal){
   const params=jobs[next++],key=JSON.stringify(params);
   try{
    const base=params.etapa==='fabrica'&&view==='ano'?await OverviewFactoryCosts.read({year:params.ano,...selectionWindow(),signal}):await apiGet(APP_CONFIG.endpoints.desempenho,params,{signal});if(id!==generation||fatal||signal.aborted)return;
    if(params.etapa==='fabrica'&&view==='ano')annualCostState='ready';
    if(params.etapa==='pcp'){pcpState=base.indisponibilidades?.some(item=>item.setor==='PCP')?'error':'ready';pcpError=base.indisponibilidades?.find(item=>item.setor==='PCP')?.mensagem||'';}
    const data=params.etapa==='pcp'?OverviewEfficiency.combine(base,null,params.mapa_calor,'Carregando\u2026'):base;
    if(params.etapa==='pcp')for(const p of data.periodos)for(const s of p.setores||[])for(const m of s.indicadores||[])if(m.id==='eficiencia')m.situacao='Carregando\u2026';
    sourceAnswers.set(key,data);renderProgress(id);
    if(params.etapa==='pcp'){
     const enriched=await OverviewEfficiency.enrich(base,params.mapa_calor,signal);if(id!==generation||fatal||signal.aborted)return;
     sourceAnswers.set(key,enriched);renderProgress(id);
    }
   }catch(error){
    if(id!==generation||signal.aborted)return;
    errors.push(error);
    if(params.etapa==='fabrica'&&view==='ano'){annualCostState='error';annualCostError=error.message;if(sourceAnswers.size)renderProgress(id);}
    if(params.etapa==='pcp'){pcpState='error';pcpError=(error.status?'HTTP '+error.status+': ':'')+error.message;if(sourceAnswers.size)renderProgress(id);}
    if([401,403].includes(error.status)||error.code==='SESSION_CHANGED'){fatal=true;controller.abort();payload=null;$('heatContent').hidden=true;}
   }
  }
 }
 try{
  await Promise.all(Array.from({length:Math.min(4,jobs.length)},worker));
  if(id!==generation)return;
  if(fatal||!sourceAnswers.size){
   $('heatStatus').classList.add('heat-error','heat-failure');$('heatStatus').textContent=errors[0]?.message||'N\u00e3o foi poss\u00edvel consultar os dados.';
  }else if($('heatContent').hidden){$('heatStatus').classList.add('heat-failure');$('heatStatus').textContent='Sem dados no per\u00edodo selecionado.';}
 }finally{finish();if(id===generation)centerLoading(false,id);}
}
window.PortalFilterUI?.setApplyTask(()=>load());
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{
 mode=b.dataset.mode;
 if(mode==='corrente'){$('heatYear').value=nowYear;$('heatMonth').value=nowMonth;}
 $('heatPeriod').replaceChildren();restoredPeriod=true;modeFields();load();
};
$('heatPeriod').onchange=()=>{if(!window.PortalFilterUI?.defer(()=>selectPeriod(),1))selectPeriod();};
$('heatYear').onchange=load;$('heatMonth').onchange=load;
$('heatRefresh').onclick=()=>{historyCache.clear();OverviewMixing.invalidate();OverviewFactory.invalidate();load();};load();})();
