/* Custos anuais: mesmas parcelas da view mensal, ponderadas pela produção. */
window.OverviewFactoryCosts=(()=>{
 'use strict';
 const endpoint='/api/portal/fabrica_racao/dados/custo_producao_mensal';
 const numeric=value=>value==null||typeof value==='boolean'||String(value).trim()===''?null:Number.isFinite(Number(value))?Number(value):null;
 function aggregate(rows,year,cutoff){
  return ['3','5'].map(code=>{
   const months=rows.filter(r=>String(r.planta_codigo)===code&&Number(r.ano)===Number(year)&&`${year}-${String(r.mes).padStart(2,'0')}-01`<=cutoff);
   const seen=new Set();let production=0,material=0,expenses=0,freight=0,valid=true;
   for(const row of months){
    const month=Number(row.mes);if(!Number.isInteger(month)||month<1||month>12||seen.has(month))throw Error('Mês duplicado ou inválido na consulta de custos.');seen.add(month);
    const [kg,mp,go,fr]=['producao_kg','materia_prima','gastos_operacionais','frete'].map(k=>numeric(row[k]));
    if(kg==null||kg<=0||mp==null||go==null||fr==null){valid=false;continue;}
    production+=kg;material+=mp;expenses+=go;freight+=fr;
   }
   const ratio=amount=>valid&&production>0&&Number.isFinite(amount/production)?amount/production:null;
   return {planta_codigo:code,ano:Number(year),mes:null,periodicidade:'ano',meses_disponiveis:months.length,
    mes_inicio:seen.size?Math.min(...seen):null,mes_fim:seen.size?Math.max(...seen):null,
    custo_total_kg:ratio(material+expenses+freight),custo_kg:ratio(material),gastos_operacionais_kg:ratio(expenses),frete_kg:ratio(freight)};
  });
 }
 async function read({year,inicio,fim,signal}){
  const token=getPortalToken(),rows=[],ids=new Set();let total,pages=1;
  const check=()=>{if(signal?.aborted)throw new DOMException('Consulta substituída','AbortError');if(getPortalToken()!==token)throw Object.assign(Error('A sessão foi alterada. Abra novamente pela Central.'),{code:'SESSION_CHANGED'});};
  check();if(!token)throw Error('Abra o relatório pela Central.');
  for(let page=1;page<=pages;page++){
   const data=await apiGet(endpoint,{pagina:page,tamanho:500},{signal});check();
   if(data?.esquema!=='fabrica_racao'||data.tabela!=='custo_producao_mensal'||!Array.isArray(data.dados)||data.pagina!==page||data.tamanho!==500||!Number.isSafeInteger(data.total)||data.total<0||data.total>10000||data.total_paginas!==Math.ceil(data.total/500))throw Error('Resposta incompatível da consulta de custos.');
   if(page===1){total=data.total;pages=data.total_paginas;}
   if(data.total!==total||data.total_paginas!==pages)throw Error('Os custos mudaram durante a consulta. Atualize novamente.');
   for(const row of data.dados){if(!row.chave_hash||ids.has(row.chave_hash))throw Error('Mês duplicado na consulta de custos.');ids.add(row.chave_hash);rows.push(row);}
  }
  if(rows.length!==total)throw Error('Consulta de custos incompleta. Atualize novamente.');
  const relevant=rows.filter(r=>Number(r.ano)===Number(year)&&['3','5'].includes(String(r.planta_codigo))&&`${year}-${String(r.mes).padStart(2,'0')}-01`<=fim);
  return {ok:true,visao:'ano',inicio,fim,periodos:[],custos_fabrica_racao:aggregate(rows,year,fim),
   atualizado_em:relevant.map(r=>r.importado_em).filter(Boolean).sort().at(-1)||null};
 }
 function reference(cost,year){
  if(!cost?.meses_disponiveis)return 'Sem dados em '+year;
  return 'Referência: '+year+' · até '+String(cost.mes_fim).padStart(2,'0')+'/'+year;
 }
 return Object.freeze({aggregate,read,reference});
})();
