/* Seleção e média aritmética de períodos; nenhuma média de valores ausentes. */
window.OverviewPeriods=(()=>{
 'use strict';
 const mean=values=>{const valid=values.filter(Number.isFinite);return valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:null;};
 const values=select=>[...select.selectedOptions].map(o=>o.value);
 function select(select,items){const wanted=new Set(items.map(String));for(const o of select.options)o.selected=wanted.has(o.value);select.dispatchEvent(new Event('change',{bubbles:true}));}
 function bounds(row,mode,cutoff,start){
  if(row.intervalos)return row.intervalos;cutoff=row.consulta_fim||cutoff;start=row.consulta_inicio||start;
  const d=new Date(row.chave+'T12:00:00Z');let end=row.chave;
  if(mode==='corrente'||mode==='mes'||mode==='ano')end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).toISOString().slice(0,10);
  else if(mode==='semana'){d.setUTCDate(d.getUTCDate()+6);end=d.toISOString().slice(0,10);}
  return [{inicio:start&&start>row.chave?start:row.chave,fim:cutoff&&cutoff<end?cutoff:end}];
 }
 function grade(value,target,metric){
  if(value==null)return {valor:null,desvio:null,cor:'sem-dados',situacao:'Sem dados'};
  if(!Number.isFinite(target)||target<=0)return {valor:value,desvio:null,cor:'sem-dados',situacao:'Meta a definir'};
  const lower=metric.direcao==='menor'||(!metric.direcao&&['ca','mortalidade','idade','paradas','condenacao','diarias'].includes(metric.id));
  const delta=metric.desvio_unidade==='p.p.'?value-target:(value-target)/target*100,adverse=lower?delta:-delta,side=lower?'acima':'abaixo',epsilon=1e-10;
  const [cor,situacao]=adverse<=epsilon?['verde','Meta atingida']:adverse<=1+epsilon?['amarelo','Até 1% '+side]:adverse<3-epsilon?['laranja','De 1% a menos de 3% '+side]:['vermelho','3% ou mais '+side];
  return {valor:value,desvio:delta,cor,situacao};
 }
 function aggregate(rows,label){
  if(!rows.length)return null;
  const groups=new Map();for(const row of rows)for(const sector of row.setores||[]){if(!groups.has(sector.id))groups.set(sector.id,[]);groups.get(sector.id).push(sector);}
  const sectors=[...groups].map(([id,items])=>{
   const metrics=new Map();for(const item of items)for(const metric of item.indicadores||[]){if(!metrics.has(metric.id))metrics.set(metric.id,[]);metrics.get(metric.id).push(metric);}
   const indicadores=[...metrics].map(([id,items])=>{const valid=items.filter(m=>Number.isFinite(m.valor)),template=items[0],value=mean(valid.map(m=>m.valor)),target=valid.length&&valid.every(m=>Number.isFinite(m.meta))?mean(valid.map(m=>m.meta)):null;return {...template,meta:target,...grade(value,target,template),periodos_com_dados:valid.length};});
   const sum=k=>items.reduce((n,s)=>n+(Number(s[k])||0),0);
   return {...items[0],indicadores,dias_com_abate:sum('dias_com_abate'),lotes:sum('lotes'),pedidos_avaliados:sum('pedidos_avaliados'),pedidos_pendentes:sum('pedidos_pendentes')};
  });
  return {chave:rows[0].chave,rotulo:label||rows.map(r=>r.rotulo).join(' + '),setores:sectors,lotes:rows.reduce((n,r)=>n+(r.lotes||0),0),periodos_origem:rows,media_periodos:true};
 }
 function options(payload,mode){
  const indexed=new Map(payload.periodos.map(row=>[row.chave,row]));
  if(mode==='corrente'&&payload.consultas?.length){
   return payload.consultas.map(scope=>{const key=scope.ano+'-'+String(scope.mes).padStart(2,'0')+'-01';return indexed.get(key)||{chave:key,rotulo:key.slice(5,7)+'/'+key.slice(0,4),setores:[],media_periodos:true};}).sort((a,b)=>a.chave.localeCompare(b.chave));
  }
  if(mode!=='ano')return payload.periodos;
  const years=new Map();for(const row of payload.periodos){const year=row.chave.slice(0,4);if(!years.has(year))years.set(year,[]);years.get(year).push(row);}
  if(payload.consultas?.length){
   for(const scope of payload.consultas){
    const year=scope.ano,rows=[];
    for(let month=1;month<=12;month++){
     const key=year+'-'+String(month).padStart(2,'0')+'-01';if(key>payload.fim)continue;
     rows.push(indexed.get(key)||{chave:key,rotulo:key.slice(5,7)+'/'+year,setores:[],consulta_inicio:year+'-01-01',consulta_fim:payload.fim});
    }
    years.set(year,rows);
   }
  }
  return [...years].sort().filter(([,rows])=>rows.length).map(([year,rows])=>({...aggregate(rows,year),chave:year+'-01-01'}));
 }
 function selected(payload,mode,keys){const wanted=new Set(keys);return options(payload,mode).filter(row=>wanted.has(row.chave));}
 function leaves(rows){return rows.flatMap(r=>r.periodos_origem?leaves(r.periodos_origem):[r]);}
 function averageRows(rows,getValue){return mean(rows.map(row=>row.periodos_origem?averageRows(row.periodos_origem,getValue):getValue(row)));}
 function merge(answers){
  const first=answers[0];if(!first)return null;
  const periods=new Map();for(const answer of answers)for(const row of answer.periodos||[]){const old=periods.get(row.chave);if(!old){periods.set(row.chave,{...row,consulta_inicio:answer.inicio,consulta_fim:answer.fim,setores:[...(row.setores||[])]});continue;}const sectors=new Map(old.setores.map(s=>[s.id,s]));for(const s of row.setores||[])sectors.set(s.id,s);old.setores=[...sectors.values()];old.lotes=Math.max(old.lotes||0,row.lotes||0);}
  const times=answers.map(a=>a.atualizado_em).filter(Boolean).sort(),costs=answers.map(a=>a.custos_fabrica_racao).find(a=>a?.length)||[];
  return {...first,inicio:answers.map(a=>a.inicio).sort()[0],fim:answers.map(a=>a.fim).sort().at(-1),atualizado_em:times.at(-1)||null,periodos:[...periods.values()].sort((a,b)=>a.chave.localeCompare(b.chave)),custos_fabrica_racao:costs,indisponibilidades:answers.flatMap(a=>a.indisponibilidades||[])};
 }
 return Object.freeze({mean,values,select,bounds,grade,aggregate,options,selected,leaves,averageRows,merge});
})();
