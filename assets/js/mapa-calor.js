"use strict";
(()=>{const $=id=>document.getElementById(id),number=(v,d=2)=>Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}),today=new Date(),calendarParts=Object.fromEntries(new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(today).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)])),referenceDay=new Date(Date.UTC(calendarParts.year,calendarParts.month-1,calendarParts.day-1,12)),nowYear=referenceDay.getUTCFullYear(),nowMonth=referenceDay.getUTCMonth()+1;let mode='corrente',payload=null,generation=0,controller,aveView='pcp_10';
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
const sectors=row=>[...(row.setores||[{id:'producao_frango',nome:'Produção de Frango',indicadores:row.indicadores}]),...((row.setores||[]).some(s=>s.id==='logistica')?[]:[missingLogistics()])].filter(sector=>!['pcp_1','pcp_2'].includes(sector.id)).map(sector=>({...sector,indicadores:(sector.indicadores||[]).filter(metric=>metric.id!=='incubacao_prazo').map(dailyMetric)}));
const metricOrder=sector=>sector.id==='producao_frango'?['ca','gmd','mortalidade','idade','peso_medio']:sector.id.startsWith('pcp_')?['rendimento','condenacao','eficiencia','aves_media','paradas','velocidade']:[];
const orderedMetrics=sector=>{const order=metricOrder(sector);return [...sector.indicadores].sort((a,b)=>{const rank=id=>order.includes(id)?order.indexOf(id):order.length;return rank(a.id)-rank(b.id);});};
function makeTile(metric,row,sectorId){const tile=document.createElement('article');tile.className='heat-tile '+metric.cor;tile.dataset.metric=metric.id;const decimals=metric.id==='aves_media'?0:metric.decimais;const name=document.createElement('h3');name.textContent=metric.nome;const val=document.createElement('div');val.className='heat-value';val.textContent=metric.unidade==='R$'?metricValue(metric,metric.valor):metric.valor==null?'—':number(metric.valor,decimals);const unit=document.createElement('small');unit.textContent=metric.unidade==='R$'?'':metric.unidade;val.append(unit);const target=document.createElement('p');target.className='heat-target';target.textContent=metric.meta==null?'Meta a definir':'Meta '+number(metric.meta,decimals)+(metric.unidade?' '+metric.unidade:'');const deviation=document.createElement('span');deviation.className='heat-deviation';deviation.textContent=metric.desvio==null?'Sem base':(metric.desvio>0?'+':'')+number(metric.desvio)+(metric.desvio_unidade==='p.p.'?' p.p.':'%')+' vs. meta';const situation=document.createElement('span');situation.className='heat-situation';situation.textContent=metric.situacao;tile.append(name,val,target,deviation,situation);tile.title=metric.formula||metric.nome;tile.setAttribute('aria-label',metric.nome+': '+(metric.valor==null?'Sem dados':number(metric.valor,decimals)+' '+metric.unidade)+'. Meta '+number(metric.meta,decimals)+'. '+metric.situacao);tile.tabIndex=0;tile.setAttribute('role','button');tile.setAttribute('aria-haspopup','dialog');tile.title=metric.nome+' · '+(['ca','mortalidade','idade','paradas','condenacao'].includes(metric.id)?'Quanto menor, melhor':'Quanto maior, melhor')+' · Clique para ver o histórico do período selecionado.';if(sectorId==='logistica'&&metric.id==='otif')tile.title=metric.formula+' '+(metric.pedidos_atendidos||0)+' de '+(metric.pedidos_avaliados||0)+' pedidos avaliáveis.';if(metric.id==='ocs_complemento'){tile.classList.add('heat-complemento');tile.title=metric.formula+' '+number(metric.ocs_com_complemento||0,0)+' de '+number(metric.total_ocs||0,0)+' OCs';}if(metric.id==='diarias'){tile.classList.add('heat-diarias');target.textContent='Meta '+metricValue(metric,metric.meta);tile.title=metric.formula+' '+number(metric.registros||0,0)+' lançamentos. Quanto menor, melhor.';tile.setAttribute('aria-label',metric.nome+': '+metricValue(metric,metric.valor)+'. Meta '+metricValue(metric,metric.meta)+'. '+situation.textContent);}tile.onclick=()=>openMetricHistory(metric,row,sectorId);tile.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openMetricHistory(metric,row,sectorId);}};return tile;}
function costCard(cost,code,label){
 const tile=document.createElement('a');tile.className='heat-tile heat-cost';tile.dataset.cost='custo_total_kg';tile.dataset.plant=code;
 const title=document.createElement('h3');title.textContent=label+' \u00b7 Custo ração';
 const value=document.createElement('div');value.className='heat-value';value.textContent=cost?.custo_total_kg==null?'\u2014':'R$ '+number(cost.custo_total_kg,2);
 const unit=document.createElement('small');unit.textContent='/kg';value.append(unit);
 const reference=document.createElement('p');reference.className='heat-target';reference.textContent=cost?.ano&&cost?.mes?'Refer\u00eancia: '+String(cost.mes).padStart(2,'0')+'/'+cost.ano:'Sem m\u00eas dispon\u00edvel';
 const q=new URLSearchParams({planta_codigo:code});if(cost?.ano)q.set('ano',cost.ano);if(cost?.mes)q.set('mes',cost.mes);
 tile.href=OverviewNavigation.link('https://controladoriagranja.github.io/bi-fabrica-racao/custo-producao.html?'+q);tile.title=label+' \u00b7 '+reference.textContent;tile.append(title,value,reference);return tile;
}
function renderFactoryCosts(){
 const costs=Array.isArray(payload.custos_fabrica_racao)?payload.custos_fabrica_racao:[],find=code=>costs.find(c=>String(c.planta_codigo)===code);
 const panel=document.createElement('section');panel.className='heat-sector heat-factory';panel.dataset.sector='fabrica_racao';
 const header=document.createElement('header'),title=document.createElement('h3'),note=document.createElement('p');title.textContent='F\u00e1brica de Ra\u00e7\u00e3o Igaratinga';note.textContent='Custo: \u00faltimo m\u00eas dispon\u00edvel \u00b7 Indicadores: per\u00edodo selecionado at\u00e9 D\u22121';header.append(title,note);
 const map=document.createElement('div');map.className='heat-sector-map';const igaratinga=costCard(find('3'),'3','Igaratinga');map.append(igaratinga);
 const selected=payload.periodos.find(p=>p.chave===$('heatPeriod').value);
 if(selected){const context={key:selected.chave,label:selected.rotulo,mode,cutoff:payload.fim,start:payload.inicio};OverviewMixing.mount(map,context);OverviewFactory.mount(map,context);map.append(map.querySelector('.heat-mixing'),map.querySelector('[data-metric=factory_stops]'),map.querySelector('[data-metric=factory_occupation]'),igaratinga);}
 panel.append(header,map);
 const matrices=$('heatMap').querySelector('[data-sector="matrizes"]');
 if(matrices){matrices.querySelector('header h3').textContent='Matrizes, Incubat\u00f3rio e F\u00e1brica de Ra\u00e7\u00e3o Salom\u00e9';matrices.classList.add('heat-matrices-salome');const salome=costCard(find('5'),'5','Salom\u00e9');salome.classList.add('heat-salome');const matricesMap=matrices.querySelector('.heat-sector-map');const eggs=matricesMap.querySelector('[data-metric=producao_ovos]');if(eggs)matricesMap.prepend(eggs);matricesMap.append(salome);const column=document.createElement('div');column.className='heat-sector-stack heat-sector-stack--matrizes';matrices.replaceWith(column);column.append(matrices,panel);}
 else $('heatMap').append(panel);
}
function selectPeriod(){if(!payload)return;const row=payload.periodos.find(p=>p.chave===$('heatPeriod').value);$('heatMap').replaceChildren();if(!row){renderFactoryCosts();return;}$('heatTitle').textContent='Indicadores por setor · '+row.rotulo;$('heatContext').textContent='Dados até D−1 · Custos de ração: último mês fechado disponível · Referência em cada quadro';const available=new Map();for(const period of payload.periodos)for(const sector of sectors(period))if(!available.has(sector.id))available.set(sector.id,sector);for(const sector of sectors(row))available.set(sector.id,sector);for(const original of [...available.values()].sort((a,b)=>['matrizes','producao_frango','pcp_10','pcp_1','pcp_2','pcp_111','logistica'].indexOf(a.id)-['matrizes','producao_frango','pcp_10','pcp_1','pcp_2','pcp_111','logistica'].indexOf(b.id))){let sector=sectors(row).find(s=>s.id===original.id),sourceRow=row;if(original.id!=='logistica'&&(!sector||!sector.indicadores.some(m=>m.valor!=null))){const previous=payload.periodos.filter(p=>p.chave<=row.chave&&sectors(p).some(s=>s.id===original.id&&s.indicadores.some(m=>m.valor!=null))).at(-1);if(previous){sourceRow=previous;sector=sectors(previous).find(s=>s.id===original.id);}else{sector={...original,dias_com_abate:0,lotes:0,indicadores:original.indicadores.map(m=>({...m,valor:null,desvio:null,cor:'sem-dados',situacao:'Sem dados no período'}))};}}const panel=document.createElement('section');panel.className='heat-sector';panel.dataset.sector=sector.id;const header=document.createElement('header');const title=document.createElement('h3');title.textContent=sector.id==='pcp_10'?'PCP — Ave Nova':sector.nome;const subtitle=document.createElement('p');subtitle.textContent=sector.id==='producao_frango'?(sector.lotes||row.lotes||0)+' lotes · Data de abate':(sector.dias_com_abate||0)+' dias com abate · '+(sector.id==='pcp_10'?'Geral · Paradas: média por dia':'Paradas: média por turno');if(sector.id==='matrizes')subtitle.textContent='Todas as empresas · Matrizes e Incubatório';if(sector.id==='logistica')subtitle.textContent=sector.consulta_indisponivel?'Consulta temporariamente indisponível':(sector.pedidos_avaliados||0)+' pedidos avaliáveis · '+(sector.pedidos_pendentes||0)+' pendentes de avaliação';header.append(title,subtitle);if(sourceRow!==row){subtitle.textContent+=' · Último período com dados: '+sourceRow.rotulo;panel.classList.add('heat-previous');}else{subtitle.textContent+=' · '+row.rotulo;} const map=document.createElement('div');map.className='heat-sector-map';for(const metric of orderedMetrics(sector).filter(m=>!(['pcp_1','pcp_2'].includes(sector.id)&&m.id==='velocidade'))){let shown=metric,metricRow=sourceRow;if(sector.id==='matrizes'&&metric.valor==null){const previous=payload.periodos.filter(p=>p.chave<=row.chave&&sectors(p).some(s=>s.id===sector.id&&s.indicadores.some(m=>m.id===metric.id&&m.valor!=null))).at(-1);if(previous){metricRow=previous;shown=sectors(previous).find(s=>s.id===sector.id).indicadores.find(m=>m.id===metric.id);}}const tile=makeTile(shown,metricRow,sector.id);map.append(tile);}panel.append(header,map);$('heatMap').append(panel);}renderFactoryCosts();}
const returnState=new URLSearchParams(location.search);if(['corrente','dia','semana'].includes(returnState.get('visao'))){mode=returnState.get('visao');if([...$('heatYear').options].some(o=>o.value===returnState.get('ano')))$('heatYear').value=returnState.get('ano');if(Number(returnState.get('mes'))>=1&&Number(returnState.get('mes'))<=12)$('heatMonth').value=returnState.get('mes');$('heatMonthField').hidden=mode==='semana';for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));}let restoredPeriod=false;
let historyChart=null,historyGeneration=0,historyController=null;const historyCache=new Map();
const historyDialog=document.createElement('dialog');historyDialog.className='heat-history-dialog';historyDialog.innerHTML='<header><div><h2 id="metricHistoryTitle"></h2><p id="metricHistorySector"></p></div><div><a class="button" id="metricIndicatorLink">Ir para indicador →</a> <button type="button" id="metricHistoryClose">Fechar</button></div></header><div class="heat-chart-body"><p id="metricHistoryStatus" role="status"></p><div id="metricHistoryChart" role="img" aria-label="Histórico do indicador"></div><div id="metricHistoryScroll" class="heat-history-scroll" tabindex="0" role="region" aria-label="Rolar histórico para os lados"><div></div></div><p id="metricHistoryFormula"></p><p id="metricHistoryNote" class="heat-chart-note">Períodos sem base não são substituídos por zero. Passe o mouse nos pontos para consultar os valores.</p></div>';
document.body.append(historyDialog);$('metricHistoryClose').onclick=()=>historyDialog.close();historyDialog.onclick=e=>{if(e.target===historyDialog)historyDialog.close();};historyDialog.onclose=()=>{historyGeneration++;historyController?.abort();historyChart?.dispose();historyChart=null;};window.addEventListener('resize',()=>historyChart?.resize());
async function monthlyHistory(year,signal){const cached=historyCache.get(year);if(cached&&Date.now()-cached.at<300000)return cached.data;const base=await apiGet(APP_CONFIG.endpoints.desempenho,{mapa_calor:'mes',ano:year,mes:1},{signal});const data=await OverviewEfficiency.enrich(base,'mes',signal);historyCache.set(year,{at:Date.now(),data});return data;}
function indicatorLink(metric,row,sectorId){
 const start=row.chave.slice(0,10),date=new Date(start+'T12:00:00Z');
 let end=start;
 if(mode==='corrente'||mode==='mes')end=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).toISOString().slice(0,10);
 else if(mode==='semana'){date.setUTCDate(date.getUTCDate()+6);end=date.toISOString().slice(0,10);}
 const back=new URLSearchParams({visao:mode,ano:$('heatYear').value,mes:$('heatMonth').value,periodo:$('heatPeriod').value});const q=new URLSearchParams({origem:'visao-geral',retorno:back.toString(),ano:start.slice(0,4),mes:String(Number(start.slice(5,7))),data_inicio:start,data_fim:end});
 if(sectorId==='producao_frango'){q.set('indicador',metric.id);return 'https://controladoriagranja.github.io/bi-zootecnico/detalhes.html?'+q;}
 if(sectorId==='logistica'&&metric.id==='diarias')return 'https://controladoriagranja.github.io/bi-Logistica/index.html?'+new URLSearchParams({relatorio:'diarias',inicio:payload.inicio&&start<payload.inicio?payload.inicio:start,fim:end>payload.fim?payload.fim:end,periodo:mode==='corrente'?'mes':mode});
 if(sectorId==='logistica'&&metric.id==='ocs_complemento')return 'https://controladoriagranja.github.io/bi-Logistica/index.html?'+new URLSearchParams({relatorio:'frete',inicio:payload.inicio&&start<payload.inicio?payload.inicio:start,fim:end>payload.fim?payload.fim:end,periodo:mode==='corrente'?'mes':mode})+'#frete-complemento';
 if(sectorId==='logistica')return 'https://controladoriagranja.github.io/bi-Logistica/otif.html?'+new URLSearchParams({inicio:start,fim:end>payload.fim?payload.fim:end});
 if(sectorId==='matrizes')return 'https://controladoriagranja.github.io/Bi-Matrizes/'+(metric.id==='producao_ovos'?'producao.html':'incubatorio.html')+'?'+q;
 if(metric.id==='eficiencia'&&['pcp_10','pcp_111'].includes(sectorId)){q.set('relatorio','g5');q.set('unidade',sectorId==='pcp_111'?'111':'10');q.set('indicador','eficiencia');q.set('resumo',mode==='corrente'||mode==='mes'?'mes':'semana');if(payload.fim&&end>payload.fim)q.set('data_fim',payload.fim);return 'https://controladoriagranja.github.io/BI-PCP/index.html?'+q;}
 q.set('relatorio',metric.id==='velocidade'?'g5':'g8');q.set('unidade',sectorId==='pcp_111'?'111':'10');q.set('indicador',metric.id);
 return 'https://controladoriagranja.github.io/BI-PCP/index.html?'+q;
}
async function openMetricHistory(metric,row,sectorId){row=payload.periodos.find(p=>p.chave===$('heatPeriod').value)||row;const historyMode=mode==='corrente'?'mes':mode,historyLabel={mes:'mensal',semana:'semanal',dia:'diário'}[historyMode],periodName={mes:'Meses',semana:'Semanas',dia:'Dias'}[historyMode];$('metricHistoryNote').textContent=periodName+' sem base não são substituídos por zero. Arraste a barra abaixo do gráfico para ver os outros períodos. Passe o mouse nos pontos para consultar os valores.';$('metricHistoryChart').setAttribute('aria-label','Histórico '+historyLabel+' do indicador');$('metricIndicatorLink').href=OverviewNavigation.link(indicatorLink(metric,row,sectorId));const id=++historyGeneration;historyController?.abort();historyController=new AbortController();historyChart?.dispose();historyChart=null;$('metricHistoryChart').replaceChildren();$('metricHistoryScroll').hidden=true;$('metricHistoryTitle').textContent=metric.nome+' · Histórico '+historyLabel;$('metricHistorySector').textContent=sectors(row).find(s=>s.id===sectorId)?.nome||sectorId;$('metricHistoryFormula').textContent=(metric.formula||'Mesma fórmula e base do relatório do setor; consolidação do período selecionado na API.')+' '+(metric.id==='diarias'?'Quanto menor, melhor.':metric.id==='ocs_complemento'?'Quanto maior, melhor.':['ca','mortalidade','idade','paradas','condenacao'].includes(metric.id)?'Quanto menor, melhor.':'Quanto maior, melhor.');$('metricHistoryStatus').textContent='Carregando histórico…';if(!historyDialog.open)historyDialog.showModal();try{const anchor=new Date(row.chave+'T12:00:00Z'),first=new Date(anchor);
let answers;
if(historyMode==='mes'){
 anchor.setUTCDate(1);first.setUTCDate(1);first.setUTCMonth(first.getUTCMonth()-11);
 const years=[...new Set([first.getUTCFullYear(),anchor.getUTCFullYear()])].filter(y=>y>=2023);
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
const variableBirdTarget=metric.id==='aves_media'&&['pcp_10','pcp_111'].includes(sectorId);
const variableEggTarget=sectorId==='matrizes'&&metric.id==='producao_ovos',variableTarget=variableBirdTarget||variableEggTarget,targetName=variableEggTarget?'STD Produção de Ovos':'Meta';
const labels=[],values=[],targets=[];
for(let d=new Date(first);d<=anchor;){
 const r=periods.get(key(d)),m=r&&sectors(r).find(s=>s.id===sectorId)?.indicadores.find(m=>m.id===metric.id);
 let label;
 if(historyMode==='mes')label=key(d).slice(5,7)+'/'+key(d).slice(0,4);
 else if(historyMode==='dia')label=key(d).split('-').reverse().join('/');
 else{
  const iso=new Date(d);iso.setUTCDate(iso.getUTCDate()+3-((iso.getUTCDay()+6)%7));
  const isoYear=iso.getUTCFullYear(),week=Math.ceil((((iso-new Date(Date.UTC(isoYear,0,1,12)))/86400000)+1)/7);
  label='SEM'+String(week).padStart(2,'0')+'/'+String(isoYear).slice(-2);
 }
 labels.push(label);values.push(m?.valor??null);targets.push(m?.valor!=null&&Number.isFinite(m?.meta)&&(variableEggTarget?m.meta>=0:m.meta>0)?m.meta:null);
 if(historyMode==='mes')d.setUTCMonth(d.getUTCMonth()+1);
 else d.setUTCDate(d.getUTCDate()+(historyMode==='semana'?7:1));
}
const targetValues=targets.filter(Number.isFinite),targetMin=variableTarget?(targetValues.length?Math.min(...targetValues):null):metric.meta,targetMax=variableTarget?(targetValues.length?Math.max(...targetValues):null):metric.meta;
const available=values.filter(v=>v!=null).length;$('metricHistoryStatus').textContent=available?(historyMode==='mes'?'':row.chave.slice(5,7)+'/'+row.chave.slice(0,4)+' · ')+labels[0]+' a '+labels.at(-1)+' · '+available+' '+periodName.toLowerCase()+' com dados':(metric.id==='velocidade'&&['pcp_1','pcp_2'].includes(sectorId)?'Velocidade por turno indisponível: a fonte não informa as horas trabalhadas de cada turno.':'Sem base disponível para este indicador no período.');historyChart=echarts.init($('metricHistoryChart'));const visiblePoints=Math.max(2,Math.floor((historyChart.getWidth()-(metric.unidade==='R$'?145:110))/105)),lastPoint=Math.max(0,labels.length-1),firstPoint=Math.max(0,labels.length-visiblePoints);historyChart.setOption({animationDuration:250,textStyle:{fontFamily:'Geist, Arial, sans-serif'},legend:{top:4,data:variableTarget?[metric.nome,targetName]:[metric.nome],textStyle:{fontSize:11,color:'#666'}},grid:{left:metric.unidade==='R$'?110:75,right:35,top:55,bottom:45},dataZoom:[{type:'inside',disabled:true,xAxisIndex:0,filterMode:'none',startValue:firstPoint,endValue:lastPoint}],tooltip:{trigger:'axis',valueFormatter:v=>v==null?'Sem dados':metric.unidade==='R$'?metricValue(metric,v):number(v,metric.decimais)+' '+metric.unidade},xAxis:{type:'category',data:labels,boundaryGap:true,axisLabel:{fontSize:12,interval:0,hideOverlap:false}},yAxis:{type:'value',scale:true,min:v=>Math.min(v.min,targetMin??v.min)-Math.max(v.max-v.min,Math.abs(targetMax??v.max??0)*.02)*.15,max:v=>Math.max(v.max,targetMax??v.max)+Math.max(v.max-v.min,Math.abs(targetMax??v.max??0)*.02)*.2,axisLabel:{fontSize:11,formatter:v=>metric.unidade==='R$'?metricValue(metric,v):number(v,Math.min(metric.decimais,2))+(metric.unidade==='%'?'%':'')},splitNumber:5,splitLine:{lineStyle:{color:'#e7e7e7'}}},series:[{name:metric.nome,type:'line',data:values,connectNulls:false,symbol:'circle',symbolSize:7,lineStyle:{color:'#7c1c2b',width:2},itemStyle:{color:'#7c1c2b'},label:{show:true,position:'top',fontSize:11,fontWeight:500,color:'#7c1c2b',backgroundColor:'#fff',padding:[2,4],distance:8,formatter:p=>p.value==null?'':metricValue(metric,p.value)},markLine:{symbol:'none',lineStyle:{color:'#ac8642',type:'dashed'},label:{formatter:'Meta '+(metric.unidade==='R$'?metricValue(metric,metric.meta):number(metric.meta,metric.decimais)),position:'insideEndTop'},data:variableTarget||metric.meta==null?[]:[{yAxis:metric.meta}]}},...(variableTarget?[{name:targetName,type:'line',data:targets,connectNulls:false,step:false,symbol:'circle',symbolSize:3,lineStyle:{color:'#ac8642',type:'dashed',width:1},itemStyle:{color:'#ac8642'},label:{show:true,position:'top',fontSize:11,fontWeight:500,color:'#ac8642',backgroundColor:'#fff',padding:[2,4],distance:8,formatter:p=>p.value==null?'':metricValue(metric,p.value)}}]:[])]});const scroll=$('metricHistoryScroll'),scrollSpan=Math.max(0,labels.length-visiblePoints);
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
function applyEfficiency(data,id){
 if(id!==generation)return;
 payload=data;
 const row=payload.periodos.find(p=>p.chave===$('heatPeriod').value);
 for(const sector of row?sectors(row):[]){
  if(!['pcp_10','pcp_111'].includes(sector.id))continue;
  const metric=sector.indicadores.find(m=>m.id==='eficiencia');
  const current=$('heatMap').querySelector('[data-sector="'+sector.id+'"] [data-metric="eficiencia"]');
  if(metric&&current)current.replaceWith(makeTile(metric,row,sector.id));
 }
}
async function load(){
 if(window.PortalFilterUI?.defer(()=>load(),2))return;
 OverviewMixing.cancel();const id=++generation;controller?.abort();controller=new AbortController();
 const signal=controller.signal,view=mode;
 centerLoading(true,id);$('heatStatus').textContent='';$('heatStatus').classList.remove('heat-error','heat-failure');
 try{
  const base=await apiGet(APP_CONFIG.endpoints.desempenho,{mapa_calor:view,ano:$('heatYear').value,mes:$('heatMonth').value},{signal});
  if(id!==generation)return;
  // Render the first confirmed response now; complementary indicators load independently.
  const data=OverviewEfficiency.combine(base,null,view,'Carregando\u2026');
  data.eficiencia_erro=null;
  for(const period of data.periodos)for(const sector of period.setores||[])for(const metric of sector.indicadores||[]){
   if(['pcp_10','pcp_111'].includes(sector.id)&&metric.id==='eficiencia')metric.situacao='Carregando\u2026';
  }
  payload=data;$('heatContent').hidden=!data.periodos.length&&!data.custos_fabrica_racao?.length;
  $('heatUpdated').textContent=dateText(data.atualizado_em);
  $('heatPeriod').replaceChildren(...data.periodos.map(p=>new Option(p.rotulo,p.chave)));
  if(data.periodos.length)$('heatPeriod').value=!restoredPeriod&&data.periodos.some(p=>p.chave===returnState.get('periodo'))?returnState.get('periodo'):data.periodos.at(-1).chave;
  restoredPeriod=true;$('heatPeriodField').hidden=view==='corrente';selectPeriod();centerLoading(false,id);
  if(!data.periodos.length&&!data.custos_fabrica_racao?.length){$('heatStatus').classList.add('heat-failure');$('heatStatus').textContent='Sem dados no per\u00edodo selecionado.';}
  void OverviewEfficiency.enrich(base,view,signal).then(answer=>applyEfficiency(answer,id)).catch(error=>{
   if(id!==generation||error.name==='AbortError')return;
   if([401,403].includes(error.status)||error.code==='SESSION_CHANGED'){
    payload=null;$('heatContent').hidden=true;$('heatStatus').classList.add('heat-error','heat-failure');$('heatStatus').textContent=error.message;
   }
  });
 }catch(e){
  if(id!==generation)return;
  centerLoading(false,id);
  if(e.name==='AbortError')return;
  const keep=payload&&![401,403].includes(e.status)&&e.code!=='SESSION_CHANGED';if(!keep)payload=null;
  $('heatContent').hidden=!keep;$('heatStatus').classList.add('heat-error','heat-failure');
  $('heatStatus').textContent=(keep?'Mantida a \u00faltima consulta confirmada; os novos filtros ainda n\u00e3o foram aplicados. ':'')+(e.status===403?'Acesso restrito aos usu\u00e1rios autorizados durante o desenvolvimento.':e.message);
 }
}
window.PortalFilterUI?.setApplyTask(()=>load());for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{mode=b.dataset.mode;if(mode==='corrente'){$('heatYear').value=nowYear;$('heatMonth').value=nowMonth;$('heatPeriodField').hidden=true;}$('heatMonthField').hidden=mode==='semana'||mode==='mes';for(const btn of document.querySelectorAll('[data-mode]'))btn.setAttribute('aria-pressed',String(btn===b));load();};$('heatPeriod').onchange=()=>{if(!window.PortalFilterUI?.defer(()=>selectPeriod(),1))selectPeriod();};$('heatYear').onchange=load;$('heatMonth').onchange=load;$('heatRefresh').onclick=()=>{OverviewMixing.invalidate();OverviewFactory.invalidate();load();};load();})();
