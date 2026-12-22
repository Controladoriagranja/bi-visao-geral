/* Mesma fonte e cálculo do relatório Eficiência de Dosagem (empresa 1 / unidade 53). */
window.OverviewMixing=(()=>{
 'use strict';
 const endpoint='/api/portal/fabrica_racao/dados/producao_formula_realizado_bi';
 const cache=new Map(),pending=new Map();let scope='',chart=null,cardRequest=null,mountId=0,latestTiming=null;
 const fmt=v=>v==null?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
 const target=50;
 function grade(v){return v==null?'sem-dados':v>=49?'verde':v>=47?'amarelo':v>=45?'laranja':'vermelho';}
 function historyCeiling(points){
  const maximum=points.reduce((top,p)=>typeof p.value==='number'&&Number.isFinite(p.value)?Math.max(top,p.value):top,0);
  if(maximum<=0)return 1;
  const step=10**(Math.floor(Math.log10(maximum))-1);
  return Number((Math.ceil(maximum*1.1/step-1e-10)*step).toPrecision(12));
 }
 function presentation(v){const deviation=v==null?null:v-target;return {deviation:deviation==null?'Sem base':(deviation>0?'+':'')+fmt(deviation).slice(0,-1)+' p.p. vs. meta',situation:v==null?'Sem dados':v>=target?'Meta atingida':'Abaixo da meta'};}
 function range(key,mode,cutoff,lower){
  const d=new Date(key+'T12:00:00Z');let end=key;
  if(mode==='ano')end=d.getUTCFullYear()+'-12-31';
  else if(mode==='corrente'||mode==='mes')end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).toISOString().slice(0,10);
  else if(mode==='semana'){d.setUTCDate(d.getUTCDate()+6);end=d.toISOString().slice(0,10);}
  return {inicio:lower&&lower>key?lower:key,fim:cutoff&&cutoff<end?cutoff:end};
 }
 const empty=()=>({value:null,totalOrders:0,approvedOrders:0,rejectedOrders:0,unavailableOrders:0});
 const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
 function validateEfficiency(mix){
  if(!mix||['totalOrders','approvedOrders','rejectedOrders','unavailableOrders'].some(k=>!Number.isSafeInteger(mix[k])||mix[k]<0)||mix.totalOrders!==mix.approvedOrders+mix.rejectedOrders+mix.unavailableOrders||
   (mix.totalOrders?typeof mix.value!=='number'||!Number.isFinite(mix.value)||Math.abs(mix.value-mix.approvedOrders/mix.totalOrders*100)>1e-7:mix.value!==null))throw Error('Eficiência incompatível com as contagens.');
  return mix;
 }
 function validate(p,period,group){
  if(p?.contract!=='eficiencia-mistura-resumo-v1')throw Error('A API precisa receber a atualização do resumo leve de Eficiência de Dosagem.');
  if(p.empresa_codigo!=='1'||p.unidade_codigo!=='53'||p.meta!==100||p.context?.relatorio_inicio!==period.inicio||p.context?.relatorio_fim!==period.fim||p.agrupamento!==group||!Array.isArray(p.periodos)||p.items!==undefined||p.options!==undefined)throw Error('Resumo incompatível com o período ou a fonte solicitada.');
  validateEfficiency(p.summary?.eficiencia_mistura);
  const seen=new Set(),sums=empty();
  for(const row of p.periodos){
   if(!group||!validDay(row.chave)||seen.has(row.chave)||row.chave>period.fim)throw Error('Histórico de mistura incompatível.');
   const d=new Date(row.chave+'T12:00:00Z'),end=new Date(d);
   if(group==='mes'){if(d.getUTCDate()!==1)throw Error('Período mensal inválido.');end.setUTCMonth(end.getUTCMonth()+1,0);}
   if(group==='semana'){if(d.getUTCDay()!==1)throw Error('Período semanal inválido.');end.setUTCDate(end.getUTCDate()+6);}
   if(end.toISOString().slice(0,10)<period.inicio)throw Error('Histórico fora do período.');
   seen.add(row.chave);validateEfficiency(row.eficiencia_mistura);for(const k of ['totalOrders','approvedOrders','rejectedOrders','unavailableOrders'])sums[k]+=row.eficiencia_mistura[k];
  }
  if(group&&['totalOrders','approvedOrders','rejectedOrders','unavailableOrders'].some(k=>sums[k]!==p.summary.eficiencia_mistura[k]))throw Error('Histórico não confere com o resumo.');
  return p;
 }
 function cancel(){mountId++;cardRequest?.abort();cardRequest=null;for(const job of pending.values())job.controller.abort();pending.clear();}
 function invalidate(){cancel();cache.clear();}
 async function query(period,{group=null,signal,force=false,get=requestApi,token=getPortalToken,filters={}}={}){
  const current=token();if(!current)throw Error('Abra o relatório pela Central.');
  if(current!==scope){cache.clear();for(const job of pending.values())job.controller.abort();pending.clear();scope=current;}
  if(!validDay(period.inicio)||!validDay(period.fim)||period.inicio>period.fim)throw Error('Período inválido para a eficiência.');
  if(![null,'dia','semana','mes'].includes(group))throw Error('Agrupamento inválido.');
  const body={inicio:period.inicio,fim:period.fim,faixa:null};
  for(const k of ['produto_produzido','codigo_formula_ordem','ordem_producao']){
   const list=filters[k]||[];if(!Array.isArray(list)||list.some(v=>typeof v!=='string'||!v))throw Error('Filtros de mistura inválidos.');body[k]=[...new Set(list)].sort();
  }
  const key=JSON.stringify({body,group}),assertSession=()=>{if(token()!==current||scope!==current)throw Object.assign(Error('A sessão foi alterada.'),{code:'SESSION_CHANGED'});};
  if(signal?.aborted)throw new DOMException('Consulta cancelada.','AbortError');
  if(force){cache.delete(key);pending.get(key)?.controller.abort();pending.delete(key);}
  const hit=cache.get(key);if(hit&&Date.now()-hit.at<15000){assertSession();return hit.data;}
  if(pending.get(key)?.controller.signal.aborted)pending.delete(key);
  if(pending.has(key))return pending.get(key).promise;
  const finish=typeof ApiActivity==='undefined'?()=>{}:ApiActivity.begin();
  const controller=new AbortController(),job={controller,promise:null};
  const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});
  job.promise=(async()=>{
   let stop;
   try{
    const started=performance.now(),aborted=new Promise((_,reject)=>{stop=()=>reject(new DOMException('Consulta cancelada.','AbortError'));controller.signal.addEventListener('abort',stop,{once:true});});
    const p=await Promise.race([Promise.resolve().then(()=>get(endpoint,{resumo:'1',...(group?{agrupamento:group}:{})},{json:body,signal:controller.signal})),aborted]);
    if(controller.signal.aborted)throw new DOMException('Consulta cancelada.','AbortError');assertSession();validate(p,period,group);
    latestTiming={apiMs:Math.round(performance.now()-started),bytes:new TextEncoder().encode(JSON.stringify(p)).length,period:{...period},group};
    const data={...p,assertSession,timings:latestTiming};cache.set(key,{at:Date.now(),data});while(cache.size>24)cache.delete(cache.keys().next().value);return data;
   }catch(error){
    if([404,405].includes(error.status))throw Error('A API precisa receber a atualização do resumo leve de Eficiência de Dosagem.');throw error;
   }finally{finish();signal?.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',stop);if(pending.get(key)===job)pending.delete(key);}
  })();pending.set(key,job);return job.promise;
 }
 function historyRange(key,mode,cutoff){
  if(mode==='ano'){const end=key.slice(0,4)+'-12-31';return {inicio:'2023-01-01',fim:cutoff&&cutoff<end?cutoff:end,group:'ano'};}
  const monthly=mode==='corrente'||mode==='mes'||mode==='ano',anchor=new Date(key+'T12:00:00Z'),first=new Date(anchor),last=new Date(anchor);
  if(monthly){first.setUTCDate(1);first.setUTCMonth(mode==='ano'?0:first.getUTCMonth()-11);last.setUTCDate(1);}
  else{first.setUTCDate(1);last.setUTCMonth(last.getUTCMonth()+1,0);if(mode==='semana')first.setUTCDate(first.getUTCDate()-(first.getUTCDay()+6)%7);}
  if(!monthly)last.setTime(new Date((cutoff&&cutoff<last.toISOString().slice(0,10)?cutoff:last.toISOString().slice(0,10))+'T12:00:00Z').getTime());
  return {inicio:first.toISOString().slice(0,10),fim:monthly?range(key,mode==='ano'?'ano':'mes',cutoff).fim:last.toISOString().slice(0,10),group:monthly?'mes':mode};
 }
 function history(periods,key,mode,cutoff){
  const period=historyRange(key,mode,cutoff),annual=period.group==='ano',monthly=period.group==='mes',points=[],first=new Date(period.inicio+'T12:00:00Z'),last=new Date(period.fim+'T12:00:00Z'),found=new Map(periods.map(p=>[p.chave,p.eficiencia_mistura]));
  for(let d=new Date(first);d<=last;){const day=d.toISOString().slice(0,10);if(cutoff&&day>cutoff)break;
   const mix=found.get(day)||empty();
   points.push({key:day,label:annual?day.slice(0,4):monthly?day.slice(5,7)+'/'+day.slice(0,4):day.split('-').reverse().join('/'),...mix});
   if(annual)d.setUTCFullYear(d.getUTCFullYear()+1);else if(monthly)d.setUTCMonth(d.getUTCMonth()+1);else d.setUTCDate(d.getUTCDate()+(mode==='semana'?7:1));
  }
  return points;
 }
 async function open(data,context){
  data.assertSession();const period=contextRange(context),historyPeriod=historyRange(context.key,context.mode,context.cutoff),historyRequest=new AbortController();
  const dialog=document.createElement('dialog');dialog.className='heat-history-dialog';
  dialog.innerHTML='<header><div><h2>Eficiência de Dosagem · Histórico</h2><p>Fábrica de Ração</p></div><div><a class="button">Ir para indicador →</a> <button type="button">Fechar</button></div></header><div class="heat-chart-body"><p class="mix-history-status"></p><div class="mix-history-chart" style="height:340px;width:100%"></div><p>Ordens aprovadas ÷ ordens totais × 100. Períodos sem ordens ficam sem dados.</p></div>';
  const destination='https://controladoriagranja.github.io/bi-fabrica-racao/producao-formula-realizado.html?'+new URLSearchParams({origem:'visao-geral',data_inicio:period.inicio,data_fim:period.fim});
  if(context.mode==='ano')dialog.querySelector('h2').textContent='Eficiência de Dosagem · Histórico anual';
  dialog.querySelector('a').href=OverviewNavigation.link(destination);
  dialog.querySelector('button').onclick=()=>dialog.close();dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
  const resize=()=>chart?.resize();dialog.onclose=()=>{historyRequest.abort();chart?.dispose();chart=null;window.removeEventListener('resize',resize);dialog.remove();};
  document.body.append(dialog);dialog.showModal();
  dialog.querySelector('.mix-history-status').textContent='Carregando histórico…';
  try{
  let result;
  if(context.mode==='ano'){
   const years=Array.from({length:Number(context.key.slice(0,4))-2023+1},(_,i)=>2023+i);
   const periods=await OverviewPeriods.mapLimit(years,2,async year=>{const period=range(year+'-01-01','ano',context.cutoff);const answer=await query(period,{signal:historyRequest.signal});return {chave:year+'-01-01',eficiencia_mistura:answer.summary.eficiencia_mistura};});
   result={periodos:periods};
  }else result=await query(historyPeriod,{group:historyPeriod.group,signal:historyRequest.signal});if(!dialog.isConnected||!dialog.open)return;
  const points=history(result.periodos,context.key,context.mode,context.cutoff);
  dialog.querySelector('.mix-history-status').textContent=points.some(p=>p.value!=null)?'Histórico do período selecionado':'Sem ordens disponíveis no período selecionado.';
  chart=echarts.init(dialog.querySelector('.mix-history-chart'));
  chart.setOption({tooltip:{trigger:'axis',valueFormatter:fmt},grid:{left:65,right:25,top:25,bottom:45},xAxis:{type:'category',data:points.map(p=>p.label)},yAxis:{type:'value',min:0,max:historyCeiling(points),axisLabel:{formatter:'{value}%'}},series:[{name:'Eficiência de Dosagem',type:'line',connectNulls:false,data:points.map(p=>({value:p.value,itemStyle:{color:({verde:'#00843d',amarelo:'#d4ad00',laranja:'#ea580c',vermelho:'#dc2626'})[grade(p.value)]}})),lineStyle:{color:'#7c1c2b'},label:{show:true,position:'top',formatter:p=>fmt(p.value)}}]});
  OverviewHistoryScroll(chart,dialog.querySelector('.mix-history-chart'),points.length,65);
  window.addEventListener('resize',resize);
  }catch(error){if(dialog.isConnected&&dialog.open)dialog.querySelector('.mix-history-status').textContent=error.name==='AbortError'?'Consulta cancelada.':error.message;}
 }
 function contextRange(context){
  if(!context.selection?.length)return range(context.key,context.mode,context.cutoff,context.start);
  const intervals=OverviewPeriods.leaves(context.selection).flatMap(row=>OverviewPeriods.bounds(row,context.mode,context.cutoff,context.start));
  return {inicio:intervals.map(r=>r.inicio).sort()[0],fim:intervals.map(r=>r.fim).sort().at(-1)};
 }
 async function selectedQuery(context,signal){
  const rows=OverviewPeriods.leaves(context.selection).filter(row=>{const p=OverviewPeriods.bounds(row,context.mode,context.cutoff,context.start)[0];return p.inicio<=p.fim;}),answers=[];
  let next=0;
  async function worker(){
   while(next<rows.length){
    if(signal?.aborted)throw new DOMException('Consulta cancelada.','AbortError');
    const row=rows[next++],period=OverviewPeriods.bounds(row,context.mode,context.cutoff,context.start)[0];
    answers.push({row,data:await query(period,{signal})});
   }
  }
  await Promise.all(Array.from({length:Math.min(2,rows.length)},worker));
  if(!answers.length)return {summary:{eficiencia_mistura:empty()},assertSession(){}};
  const lookup=new Map(answers.map(({row,data})=>[row.chave,data.summary.eficiencia_mistura]));
  const mix={value:OverviewPeriods.averageRows(context.selection,row=>lookup.get(row.chave)?.value),totalOrders:0,approvedOrders:0,rejectedOrders:0,unavailableOrders:0};
  for(const {data}of answers)for(const key of ['totalOrders','approvedOrders','rejectedOrders','unavailableOrders'])mix[key]+=data.summary.eficiencia_mistura[key];
  return {...answers[0].data,summary:{eficiencia_mistura:mix},assertSession(){for(const {data}of answers)data.assertSession();}};
 }
 function mount(host,context){
  const section=document.createElement('section');section.className='heat-mixing';
  const tile=document.createElement('button');tile.type='button';tile.className='heat-tile sem-dados';tile.dataset.metric='eficiencia_mistura';tile.setAttribute('aria-haspopup','dialog');
  tile.innerHTML='<h3>Eficiência de Dosagem</h3><div class="heat-value">—</div><p class="heat-target">Meta '+fmt(target)+'</p><span class="heat-deviation" hidden></span><span class="heat-situation">Carregando…</span>';
  const source=document.createElement('p');source.className='heat-mixing-source';source.textContent=context.label;
  section.append(source,tile);host.append(section);
  const period=contextRange(context),key=JSON.stringify([period,context.selection]);
  if(cardRequest?.key!==key){cardRequest?.abort();cardRequest=new AbortController();cardRequest.key=key;}
  const id=++mountId;
  const request=period.inicio>period.fim?Promise.resolve({summary:{eficiencia_mistura:empty()},assertSession(){}}):context.selection?.length?selectedQuery(context,cardRequest.signal):query(period,{signal:cardRequest.signal});
  request.then(data=>{if(!tile.isConnected||id!==mountId)return;data.assertSession();const mix=data.summary.eficiencia_mistura,display=presentation(mix.value);tile.className='heat-tile '+grade(mix.value);tile.querySelector('.heat-value').textContent=fmt(mix.value);tile.querySelector('.heat-deviation').textContent=display.deviation;tile.querySelector('.heat-deviation').hidden=false;tile.querySelector('.heat-situation').textContent=display.situation;tile.title=mix.approvedOrders+' de '+mix.totalOrders+' ordens aprovadas';tile.onclick=()=>open(data,context).catch(error=>{tile.querySelector('.heat-situation').textContent=error.message;});tile.setAttribute('aria-label','Eficiência de Dosagem: '+fmt(mix.value)+'. Meta '+fmt(target)+'. '+display.deviation+'. '+display.situation+'. Abrir histórico');}).catch(error=>{if(tile.isConnected&&id===mountId){tile.querySelector('.heat-situation').textContent=error.name==='AbortError'?'Consulta cancelada':'Eficiência indisponível';tile.title=error.message;}});
 }
 return Object.freeze({grade,historyCeiling,presentation,range,history,historyRange,mount,query,validate,validateEfficiency,cancel,invalidate,timings:()=>latestTiming});
})();
