/* Linha de paradas: somente a view diaria vigente da Fabrica de Racao. */
window.DiarioParadas=(()=>{
 'use strict';
 const table='paradas_producao_dias_atuais';
 function bucket(day,period){
  if(period==='dia')return day;
  if(period==='mes')return day.slice(0,7)+'-01';
  const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
  return date.toISOString().slice(0,10);
 }
 function aggregate(records,days,period){
  const selected=[...new Set(days)].sort(),wanted=new Set(selected),daily=new Map();
  for(const row of records){
   if(String(row.empresa_codigo)!=='1'||String(row.unidade_codigo)!=='53')continue;
   const day=String(row.data_referencia??'');
   if(!wanted.has(day))continue;
   const value=typeof row.minutos==='number'?row.minutos:typeof row.minutos==='string'&&/^\d+(?:\.\d+)?$/.test(row.minutos)?Number(row.minutos):NaN;
   if(!Number.isFinite(value)||value<0||daily.has(day))throw Error('Valores de paradas invalidos ou duplicados.');
   daily.set(day,value);
  }
  const covered=daily.size;
  for(const day of selected)if(!daily.has(day))daily.set(day,0);
  const groups=new Map();
  for(const day of selected){const key=bucket(day,period);groups.set(key,(groups.get(key)||0)+daily.get(day));}
  const sum=selected.reduce((total,day)=>total+daily.get(day),0);
  return {values:groups,average:selected.length?sum/selected.length:null,total:selected.length?sum:null,
   daily:Object.fromEntries(daily),covered,selected:selected.length};
 }
 async function load(days,period,signal,get=apiGet){
  const records=[];let pages=1,total;
  for(let page=1;page<=pages;page++){
   const data=await get('/api/portal/fabrica_racao/dados/'+table,{pagina:page,tamanho:500},{signal});
   if(data.esquema!=='fabrica_racao'||data.tabela!==table||!Array.isArray(data.dados)||data.pagina!==page||data.tamanho!==500
    ||!Number.isSafeInteger(data.total)||data.total<0||data.total>50000||data.total_paginas!==Math.ceil(data.total/500))throw Error('Resposta de paradas incompativel.');
   if(page===1){total=data.total;pages=data.total_paginas;}
   if(total!==data.total||pages!==data.total_paginas||data.dados.length!==Math.min(500,total-(page-1)*500))throw Error('Consulta de paradas incompleta ou alterada.');
   records.push(...data.dados);
  }
  return aggregate(records,days,period);
 }
 return Object.freeze({aggregate,load,bucket});
})();
