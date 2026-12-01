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
 function summary(rows,period){
  const selected=rows.filter(r=>r.data_producao>=period.inicio&&r.data_producao<=period.fim);
  if(rows.some(r=>r.totalOrders!==undefined)){
   const result={totalOrders:0,approvedOrders:0,rejectedOrders:0,unavailableOrders:0};
   for(const row of selected)for(const key of Object.keys(result))result[key]+=row[key];
   return {...result,value:result.totalOrders?result.approvedOrders/result.totalOrders*100:null};
  }
  return D().summary(selected).eficiencia_mistura;
 }
 async function compact({get=apiGet,token=getPortalToken}={}){
  const session=token(),table='eficiencia_mistura_diaria_bi',rows=[],seen=new Set();
  if(!session)throw Error('Abra o relatório pela Central.');
  const assertSession=()=>{if(token()!==session)throw Object.assign(Error('A sessão foi alterada.'),{code:'SESSION_CHANGED'});};
  let total,pages=1,version;
  for(let page=1;page<=pages;page++){
   const response=await get('/api/portal/fabrica_racao/dados/'+table,{pagina:page,tamanho:500});assertSession();
   if(response?.esquema!=='fabrica_racao'||response.tabela!==table||response.pagina!==page||response.tamanho!==500||!Number.isSafeInteger(response.total)||response.total<0||response.total>100000||response.total_paginas!==Math.ceil(response.total/500)||!Array.isArray(response.dados)||response.dados.length!==Math.max(0,Math.min(500,response.total-(page-1)*500))||total!==undefined&&total!==response.total)throw Error('Resumo de mistura incompleto.');
   total=response.total;pages=response.total_paginas;
   for(const row of response.dados){
    const day=row.data_producao;
    if(row.contrato!=='eficiencia-mistura-diaria-v1'||!row.versao_dados||version&&version!==row.versao_dados||!/^\d{4}-\d{2}-\d{2}$/.test(day)||Number.isNaN(Date.parse(day+'T12:00:00Z'))||new Date(day+'T12:00:00Z').toISOString().slice(0,10)!==day||seen.has(day))throw Error('Resumo de mistura incompatível ou alterado durante a consulta.');
    version=row.versao_dados;seen.add(day);
    const values={};for(const key of ['totalOrders','approvedOrders','rejectedOrders','unavailableOrders']){
     const raw=row[key],value=typeof raw==='number'?raw:typeof raw==='string'&&/^\d+$/.test(raw)?Number(raw):NaN;
     if(!Number.isSafeInteger(value)||value<0)throw Error('Contagem de mistura inválida.');values[key]=value;
    }
    if(values.totalOrders!==values.approvedOrders+values.rejectedOrders+values.unavailableOrders)throw Error('Contagens da mistura não conferem.');
    rows.push({data_producao:day,...values});
   }
  }
  return {rows,assertSession};
 }
 async function load(){
  if(snapshot){snapshot.assertSession();if(Date.now()-loadedAt<120000)return snapshot;snapshot=null;}
  if(!pending)pending=compact().catch(error=>{
   // Compatibilidade até instalar a view resumida. Demais falhas não são mascaradas.
   if(error.status!==404)throw error;
   return D().load();
  }).then(value=>{snapshot=value;loadedAt=Date.now();return value;}).finally(()=>{pending=null;});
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
  section.append(source,tile);host.append(section);
  load().then(data=>{if(!tile.isConnected)return;data.assertSession();const mix=summary(data.rows,range(context.key,context.mode,context.cutoff));tile.className='heat-tile '+grade(mix.value);tile.querySelector('.heat-value').textContent=fmt(mix.value);tile.querySelector('.heat-situation').textContent=mix.value==null?'Sem ordens no período':mix.approvedOrders+' de '+mix.totalOrders+' ordens aprovadas';tile.onclick=()=>{try{open(data,context);}catch(error){tile.querySelector('.heat-situation').textContent=error.message;}};tile.setAttribute('aria-label','Eficiência de Mistura: '+fmt(mix.value)+'. Abrir histórico');}).catch(error=>{if(tile.isConnected){tile.querySelector('.heat-situation').textContent='Eficiência indisponível';tile.title=error.message;}});
 }
 return Object.freeze({grade,range,summary,history,mount,compact,preload:()=>load().catch(()=>{})});
})();
