/* Igaratinga: mesmas fontes, escopo e dias visíveis do Diário da Fábrica. */
window.OverviewFactory=(()=>{
 'use strict';
 const endpoint='/api/portal/fabrica_racao/diario',occupationId='indicador:transporte:ocupacao_carga';
 const transport=['distancia_ida_volta','distancia_media_ida_volta','ocupacao_carga','numero_viagens','toneladas_media_viagens','frete_racao','custo_frete_por_tonelada','movimento_racao','valor_nf_remessas_transferencias_devolucoes_final_transi'].map(k=>k==='movimento_racao'?'calculado:balanca:movimento_racao':'indicador:transporte:'+k);
 const specs=[{id:'factory_occupation',name:'% Ocupação Carga',unit:'%',target:95,mean:true,formula:'Média aritmética dos valores diários válidos de Ocupação Carga no período. Zero registrado entra; ausências não entram. Meta 95%; quanto maior, melhor.',columns:['fabrica_racao.diario_fabrica_indicadores_atuais','secao = transporte','indicador_codigo = ocupacao_carga','valor']},{id:'factory_stops',name:'Paradas de produção',unit:'min/dia',target:30,mean:false,formula:'Soma dos minutos dividida pelo número de dias nas mesmas datas visíveis do Diário da Fábrica, empresa 1/unidade 53. Após consulta bem-sucedida, dia sem registro de parada vale zero. Falha de consulta não é zero. Meta 30 min/dia; quanto menor, melhor.',columns:['fabrica_racao.paradas_producao_dias_atuais','empresa_codigo = 1','unidade_codigo = 53','data_referencia','minutos']}];
 const entries=specs.map(s=>({id:s.id,title:s.name,formula:(s.mean?'SOMA(ocupação diária válida) / CONTAGEM(dias com ocupação válida)':'SOMA(minutos dos dias selecionados) / CONTAGEM(dias considerados)')+'\nMeta: '+s.target+' '+s.unit,description:s.formula,columns:s.columns,rules:['Aplicar o período selecionado, até D−1 em America/Sao_Paulo.','Usar as views atuais, sem duplicar versões da origem.','Arredondar somente a apresentação.','Faixas do portal pelo desvio relativo à meta: até 1% fora amarelo; mais de 1% e menos de 3% laranja; 3% ou mais vermelho.'],steps:['Selecionar os mesmos dias do Diário da Fábrica.','Usar somente empresa 1/unidade 53 (Igaratinga).',s.formula],apiRule:'GET '+endpoint+'; paradas pela view diária existente.'}));
 window.FormulaRegistry={get:id=>entries.find(e=>e.id===id),reportEntries:()=>[...entries],mounts:()=>[]};
 const cache=new Map();let scope='',epoch=0,controller=new AbortController();
 const format=(v,unit)=>v==null?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+(unit?' '+unit:'');
 const stopsFormat=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
 const valueFormat=(v,spec)=>spec.mean?format(v,spec.unit):stopsFormat(v)+' '+spec.unit;
 const targetLabel=spec=>spec.mean?format(spec.target,spec.unit):'30,0 min/dia';
 const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
 function period(context){
  if(!context.selection?.length)return OverviewMixing.range(context.key,context.mode,context.cutoff,context.start);
  const ranges=OverviewPeriods.leaves(context.selection).flatMap(row=>OverviewPeriods.bounds(row,context.mode,context.cutoff,context.start));
  return {inicio:ranges.map(r=>r.inicio).sort()[0],fim:ranges.map(r=>r.fim).sort().at(-1)};
 }
 function invalidate(){epoch++;controller.abort();controller=new AbortController();cache.clear();}
 function check(token){if(getPortalToken()!==token)throw Error('A sessão foi alterada. Abra novamente pela Central.');}
 async function read(url,params,options={}){
  const token=getPortalToken();if(!token)throw Error('Abra o relatório pela Central.');if(scope!==token){invalidate();scope=token;}
  const key=JSON.stringify([url,params]),hit=cache.get(key);if(hit&&Date.now()-hit.at<120000)return hit.promise;
  const request=new AbortController(),abort=()=>request.abort(),source=controller.signal;
  source.addEventListener('abort',abort,{once:true});options.signal?.addEventListener('abort',abort,{once:true});
  if(source.aborted||options.signal?.aborted)request.abort();const revision=epoch;
  const promise=(async()=>{try{const data=await apiGet(url,params,{signal:request.signal});check(token);if(request.signal.aborted||revision!==epoch)throw new DOMException('Consulta substituída','AbortError');return data;}catch(error){cache.delete(key);throw error;}finally{source.removeEventListener('abort',abort);options.signal?.removeEventListener('abort',abort);}})();cache.set(key,{promise,at:Date.now()});while(cache.size>48)cache.delete(cache.keys().next().value);return promise;
 }
 function validate(main,extra){
  if(main?.contrato!=='diario-fabrica-v1'||extra?.contrato!=='diario-fabrica-series-v1'||![main,extra].every(d=>Array.isArray(d.periodos)&&Array.isArray(d.linhas)))throw Error('Resposta incompatível com o Diário da Fábrica.');
  const matches=extra.linhas.filter(r=>r.id===occupationId);if(matches.length>1)throw Error('Ocupação duplicada na consulta.');
  return matches[0]?.valores||{};
 }
 function activeDays(main,extra,cutoff){return [...new Set([...main.periodos,...extra.periodos])].filter(d=>day(d)&&d<=cutoff&&[...main.linhas,...extra.linhas].some(r=>r.valores?.[d]!=null)).sort();}
 function aggregate(snapshot,range,spec){
  const days=snapshot.days.filter(d=>d>=range.inicio&&d<=range.fim),values=days.map(d=>snapshot[spec.mean?'occupation':'stops']?.[d]).filter(v=>typeof v==='number'&&Number.isFinite(v));
  return values.length?values.reduce((a,b)=>a+b,0)/(spec.mean?values.length:days.length):null;
 }
 function targetFor(snapshot,range,spec){return spec.target;}
 function grade(value,spec,target=spec.target){
  if(value==null||target<=0)return {color:'sem-dados',delta:null,situation:'Sem dados'};
  const delta=(value-target)/target*100,adverse=spec.mean?-delta:delta,side=spec.mean?'abaixo':'acima';
  const [color,situation]=adverse<=1e-10?['verde','Meta atingida']:adverse<=1+1e-10?['amarelo','Até 1% '+side]:adverse<3-1e-10?['laranja','De 1% a menos de 3% '+side]:['vermelho','3% ou mais '+side];return {color,delta,situation};
 }
 async function snapshot(month,cutoff){
  const params={ano:month.slice(0,4),mes:String(Number(month.slice(5,7))),unidade:'53',agrupamento:'dia'};
  const [main,extra]=await Promise.all([read(endpoint,params),read(endpoint,{...params,linhas:transport.join(',')})]);
  const occupation=validate(main,extra),days=activeDays(main,extra,cutoff);
  for(const d of days){const v=occupation[d];if(v!=null&&(typeof v!=='number'||!Number.isFinite(v)))throw Error('Ocupação inválida na fonte.');}
  let stops=null,stopsError=null;
  try{stops=(await DiarioParadas.load(days,'dia',controller.signal,read)).daily;}catch(error){if(error.name==='AbortError')throw error;stopsError=error.message;}
  return {days,occupation,stops,stopsError};
 }
 async function load(range,cutoff){
  if(range.inicio>range.fim)return {days:[],occupation:{},stops:{}};
  const months=[],start=new Date(range.inicio+'T12:00:00Z');start.setUTCDate(1);
  for(let d=new Date(start);d.toISOString().slice(0,10)<=range.fim;d.setUTCMonth(d.getUTCMonth()+1))months.push(d.toISOString().slice(0,7));
  const snapshots=await OverviewPeriods.mapLimit(months,3,m=>snapshot(m,cutoff));
  return {days:[...new Set(snapshots.flatMap(s=>s.days))].sort(),occupation:Object.assign({},...snapshots.map(s=>s.occupation)),stops:snapshots.some(s=>s.stopsError)?null:Object.assign({},...snapshots.map(s=>s.stops)),stopsError:snapshots.find(s=>s.stopsError)?.stopsError};
 }
 function fullLink(context){const p=period(context);return OverviewNavigation.link('https://controladoriagranja.github.io/bi-fabrica-racao/diario-da-fabrica.html?'+new URLSearchParams({origem:'visao-geral',data_inicio:p.inicio,data_fim:p.fim,periodo:context.mode==='corrente'||context.mode==='ano'?'mes':context.mode}));}
 async function open(spec,context){
  const dialog=document.createElement('dialog');dialog.className='heat-history-dialog';
  dialog.innerHTML='<header><div><h2></h2><p>Fábrica de Ração Igaratinga</p></div><div class="factory-history-actions"><a class="button">Ir para indicador →</a><button type="button">Fechar</button></div></header><div class="heat-chart-body"><p role="status">Carregando histórico…</p><div class="factory-history-chart" style="height:340px"></div><p class="factory-history-formula"></p></div>';
  dialog.querySelector('h2').textContent=spec.name+' · Histórico'+(context.mode==='ano'?' anual':'');dialog.querySelector('a').href=fullLink(context);dialog.querySelector('.factory-history-formula').textContent=spec.formula;
  const fx=IndicatorFormulaUI.button(spec.id);dialog.querySelector('.factory-history-actions').prepend(fx);dialog.querySelector('button:not(.if-button)').onclick=()=>dialog.close();
  let chart=null;const resize=()=>chart?.resize();dialog.onclose=()=>{chart?.dispose();window.removeEventListener('resize',resize);dialog.remove();};document.body.append(dialog);dialog.showModal();
  try{
   const range=OverviewMixing.historyRange(context.key,context.mode,context.cutoff),data=await load(range,context.cutoff);if(!dialog.open)return;
   if(!spec.mean&&data.stopsError)throw Error(data.stopsError);
   const keys=[],values=[],targets=[],last=new Date(range.fim+'T12:00:00Z');
   for(let d=new Date(range.inicio+'T12:00:00Z');d<=last;){const key=d.toISOString().slice(0,10),p=OverviewMixing.range(key,range.group,context.cutoff);keys.push(key);values.push(aggregate(data,p,spec));targets.push(targetFor(data,p,spec)||null);if(range.group==='ano')d.setUTCFullYear(d.getUTCFullYear()+1);else if(range.group==='mes')d.setUTCMonth(d.getUTCMonth()+1);else d.setUTCDate(d.getUTCDate()+(range.group==='semana'?7:1));}
   dialog.querySelector('[role=status]').textContent=values.some(v=>v!=null)?'Histórico do período selecionado':'Sem dados no período selecionado';chart=echarts.init(dialog.querySelector('.factory-history-chart'));
   chart.setOption({tooltip:{trigger:'axis',valueFormatter:v=>valueFormat(v,spec)},grid:{left:75,right:35,top:40,bottom:45},xAxis:{type:'category',data:keys.map(k=>range.group==='ano'?k.slice(0,4):range.group==='mes'?k.slice(5,7)+'/'+k.slice(0,4):k.split('-').reverse().join('/'))},yAxis:{type:'value',scale:spec.mean,min:spec.mean?(v=>Math.min(v.min,spec.target)-Math.max(v.max-v.min,Math.abs(spec.target)*.02)*.15):0,max:spec.mean?(v=>Math.max(v.max,spec.target)+Math.max(v.max-v.min,Math.abs(spec.target)*.02)*.2):(v=>Math.max(v.max,...targets.filter(v=>v!=null),spec.target)*1.1),axisLabel:{formatter:v=>format(v,'')}},series:[{name:spec.name,type:'line',connectNulls:false,data:values,lineStyle:{color:'#7c1c2b'},itemStyle:{color:'#7c1c2b'},label:{show:true,position:'top',formatter:p=>spec.mean?format(p.value,''):stopsFormat(p.value)},markLine:{symbol:'none',label:{formatter:'Meta '+spec.target+' '+spec.unit},data:spec.mean?[{yAxis:spec.target}]:[]}},...(!spec.mean?[{name:'Meta 30 min/dia',type:'line',data:targets,symbol:'none',connectNulls:false,lineStyle:{color:'#ac8642',type:'dashed'},tooltip:{valueFormatter:v=>stopsFormat(v)+' min/dia'}}]:[])]});OverviewHistoryScroll(chart,dialog.querySelector('.factory-history-chart'),keys.length);window.addEventListener('resize',resize);
  }catch(error){if(dialog.open)dialog.querySelector('[role=status]').textContent=error.message;}
 }
 function mount(host,context){
  const token=getPortalToken();if(scope!==token){invalidate();scope=token;}const revision=epoch,range=period(context),request=load(range,context.cutoff);
  for(const spec of specs){
   const tile=document.createElement('article');tile.className='heat-tile heat-factory-metric sem-dados';tile.dataset.metric=spec.id;tile.tabIndex=0;tile.setAttribute('role','button');tile.setAttribute('aria-haspopup','dialog');
   tile.innerHTML='<header><h3></h3></header><div class="heat-value">—</div><p class="heat-target"></p><span class="heat-deviation" hidden></span><span class="heat-situation">Carregando…</span>';
   tile.querySelector('h3').textContent=spec.name;tile.querySelector('.heat-target').textContent='Meta '+targetLabel(spec);
   tile.onclick=e=>{if(e.target.closest('[data-formula-id]'))return;void open(spec,context);};tile.onkeydown=e=>{if(e.target===tile&&['Enter',' '].includes(e.key)){e.preventDefault();void open(spec,context);}};host.append(tile);
   request.then(data=>{if(!tile.isConnected||revision!==epoch)return;check(token);if(!spec.mean&&data.stopsError)throw Error(data.stopsError);const value=context.selection?.length?OverviewPeriods.averageRows(context.selection,row=>aggregate(data,OverviewPeriods.bounds(row,context.mode,context.cutoff,context.start)[0],spec)):aggregate(data,range,spec),status=grade(value,spec,targetFor(data,range,spec));tile.className='heat-tile heat-factory-metric '+status.color;tile.querySelector('.heat-value').textContent=spec.mean?valueFormat(value,spec):stopsFormat(value);if(!spec.mean){const unit=document.createElement('small');unit.textContent=spec.unit;tile.querySelector('.heat-value').append(unit);}const delta=tile.querySelector('.heat-deviation');delta.hidden=false;delta.textContent=status.delta==null?'Sem base':(status.delta>0?'+':'')+format(status.delta,'%')+' vs. meta';tile.querySelector('.heat-situation').textContent=status.situation;tile.setAttribute('aria-label',spec.name+': '+valueFormat(value,spec)+'. Meta '+targetLabel(spec)+'. '+status.situation);}).catch(error=>{if(tile.isConnected){tile.querySelector('.heat-situation').textContent='Indisponível';tile.title=error.message;}});
  }
 }
 return Object.freeze({mount,invalidate,grade,aggregate,targetFor,activeDays,validate,specs,period,fullLink});
})();
