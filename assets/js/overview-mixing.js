/* Mesma fonte e cálculo do relatório Eficiência de Mistura (empresa 1 / unidade 53). */
window.OverviewMixing=(()=>{
 'use strict';
 let snapshot=null,pending=null,chart=null,loadedAt=0;
 const D=()=>window.ProducaoFormulaData;
 const fmt=v=>v==null?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
 function grade(v){return v==null?'sem-dados':v>=99?'verde':v>=97?'amarelo':v>=95?'laranja':'vermelho';}
 function range(key,mode,cutoff){
  const d=new Date(key+'T12:00:00Z');let end=key;
  if(mode==='corrente'||mode==='mes')end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).toISOString().slice(0,10);
  else if(mode==='semana'){d.setUTCDate(d.getUTCDate()+6);end=d.toISOString().slice(0,10);}
  return {inicio:key,fim:cutoff&&cutoff<end?cutoff:end};
 }
 function summary(rows,period){return D().summary(rows.filter(r=>r.data_producao>=period.inicio&&r.data_producao<=period.fim)).eficiencia_mistura;}
 async function load(){
  if(snapshot){snapshot.assertSession();if(Date.now()-loadedAt<120000)return snapshot;snapshot=null;}
  if(!pending)pending=D().load().then(value=>{snapshot=value;loadedAt=Date.now();return value;}).finally(()=>{pending=null;});
  return pending;
 }
 function history(rows,key,mode,cutoff){
  const monthly=mode==='corrente'||mode==='mes',anchor=new Date(key+'T12:00:00Z'),first=new Date(anchor),last=new Date(anchor);
  if(monthly){first.setUTCDate(1);first.setUTCMonth(first.getUTCMonth()-11);last.setUTCDate(1);}
  else{first.setUTCDate(1);last.setUTCMonth(last.getUTCMonth()+1,0);if(mode==='semana')first.setUTCDate(first.getUTCDate()-(first.getUTCDay()+6)%7);}
  const points=[];
  for(let d=new Date(first);d<=last;){const day=d.toISOString().slice(0,10);if(cutoff&&day>cutoff)break;
   const period=range(day,monthly?'mes':mode,cutoff),mix=summary(rows,period);
   points.push({key:day,label:monthly?day.slice(5,7)+'/'+day.slice(0,4):day.split('-').reverse().join('/'),...mix});
   if(monthly)d.setUTCMonth(d.getUTCMonth()+1);else d.setUTCDate(d.getUTCDate()+(mode==='semana'?7:1));
  }
  return points;
 }
 function open(data,context){
  data.assertSession();const period=range(context.key,context.mode,context.cutoff),points=history(data.rows,context.key,context.mode,context.cutoff);
  const dialog=document.createElement('dialog');dialog.className='heat-history-dialog';
  dialog.innerHTML='<header><div><h2>Eficiência de Mistura · Histórico</h2><p>Fábrica de Ração</p></div><div><a class="button">Ir para indicador →</a> <button type="button">Fechar</button></div></header><div class="heat-chart-body"><p class="mix-history-status"></p><div class="mix-history-chart" style="height:340px;width:100%"></div><p>Ordens aprovadas ÷ ordens totais × 100. Padrão: 100%. Períodos sem ordens ficam sem dados.</p></div>';
  const destination='https://controladoriagranja.github.io/bi-fabrica-racao/producao-formula-realizado.html?'+new URLSearchParams({origem:'visao-geral',data_inicio:period.inicio,data_fim:period.fim});
  dialog.querySelector('a').href=OverviewNavigation.link(destination);
  dialog.querySelector('button').onclick=()=>dialog.close();dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
  const resize=()=>chart?.resize();dialog.onclose=()=>{chart?.dispose();chart=null;window.removeEventListener('resize',resize);dialog.remove();};
  document.body.append(dialog);dialog.showModal();
  dialog.querySelector('.mix-history-status').textContent=points.some(p=>p.value!=null)?'Histórico do período selecionado':'Sem ordens disponíveis no período selecionado.';
  chart=echarts.init(dialog.querySelector('.mix-history-chart'));
  chart.setOption({tooltip:{trigger:'axis',valueFormatter:fmt},grid:{left:65,right:25,top:25,bottom:85},xAxis:{type:'category',data:points.map(p=>p.label)},yAxis:{type:'value',min:0,max:100,axisLabel:{formatter:'{value}%'}},dataZoom:[{type:'slider',startValue:Math.max(0,points.length-12),endValue:Math.max(0,points.length-1)}],series:[{name:'Eficiência de Mistura',type:'line',connectNulls:false,data:points.map(p=>({value:p.value,itemStyle:{color:({verde:'#00843d',amarelo:'#d4ad00',laranja:'#ea580c',vermelho:'#dc2626'})[grade(p.value)]}})),lineStyle:{color:'#7c1c2b'},label:{show:true,position:'top',formatter:p=>fmt(p.value)}}]});
  window.addEventListener('resize',resize);
 }
 function mount(host,context){
  const section=document.createElement('section');section.className='heat-mixing';
  const tile=document.createElement('button');tile.type='button';tile.className='heat-tile sem-dados';tile.dataset.metric='eficiencia_mistura';tile.setAttribute('aria-haspopup','dialog');
  tile.innerHTML='<h3>Eficiência de Mistura</h3><div class="heat-value">—</div><p class="heat-target">Padrão: 100%</p><span class="heat-situation">Carregando…</span>';
  const source=document.createElement('p');source.className='heat-mixing-source';source.textContent=context.label;
  section.append(tile,source);host.append(section);
  load().then(data=>{if(!tile.isConnected)return;data.assertSession();const mix=summary(data.rows,range(context.key,context.mode,context.cutoff));tile.className='heat-tile '+grade(mix.value);tile.querySelector('.heat-value').textContent=fmt(mix.value);tile.querySelector('.heat-situation').textContent=mix.value==null?'Sem ordens no período':mix.approvedOrders+' de '+mix.totalOrders+' ordens aprovadas';tile.onclick=()=>{try{open(data,context);}catch(error){tile.querySelector('.heat-situation').textContent=error.message;}};tile.setAttribute('aria-label','Eficiência de Mistura: '+fmt(mix.value)+'. Abrir histórico');}).catch(error=>{if(tile.isConnected){tile.querySelector('.heat-situation').textContent='Eficiência indisponível';tile.title=error.message;}});
 }
 return Object.freeze({grade,range,summary,history,mount});
})();
