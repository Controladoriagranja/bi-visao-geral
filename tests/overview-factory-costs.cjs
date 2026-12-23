// Dados simulados: nunca representam os custos reais das fábricas.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const env={window:{},getPortalToken:()=> 'session-A',DOMException};
vm.createContext(env);vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../assets/js/overview-factory-costs.js'),'utf8'),env);
const api=env.window.OverviewFactoryCosts;
const row=(plant,year,month,kg,mp,go=0,fr=0)=>({planta_codigo:plant,ano:year,mes:month,producao_kg:kg,materia_prima:mp,gastos_operacionais:go,frete:fr,chave_hash:`1/${plant}/${year}/${month}`});
const rows=[row('3',2026,1,100,100),row('3',2026,2,900,1700,50,50),row('5',2026,1,200,300),row('5',2026,3,800,1600),row('3',2025,1,100,9999),row('3',2026,12,100,9999)];
const result=api.aggregate(rows,2026,'2026-11-30');
assert.equal(result[0].custo_total_kg,1.9);assert.notEqual(result[0].custo_total_kg,1.5);
assert.equal(result[1].custo_total_kg,1.9);assert.equal(result[0].mes_fim,2);assert.equal(result[1].mes_fim,3);
assert.equal(api.aggregate([],2026,'2026-12-22')[0].custo_total_kg,null);
assert.equal(api.aggregate([row('3',2026,1,0,10)],2026,'2026-12-22')[0].custo_total_kg,null);
assert.equal(api.aggregate([row('3',2026,1,100,null)],2026,'2026-12-22')[0].custo_total_kg,null);
assert.equal(api.aggregate([row('3',2026,1,100,0)],2026,'2026-12-22')[0].custo_total_kg,0);
assert.throws(()=>api.aggregate([rows[0],rows[0]],2026,'2026-12-22'),/duplicado/);
assert.match(api.reference(result[0],2026),/2026.*02\/2026/);
(async()=>{
 const calls=[];env.apiGet=async(endpoint,params)=>{calls.push(params);return {esquema:'fabrica_racao',tabela:'custo_producao_mensal',pagina:1,tamanho:500,total:rows.length,total_paginas:1,dados:rows};};
 const response=await api.read({year:2026,inicio:'2026-01-01',fim:'2026-11-30'});
 assert.equal(response.custos_fabrica_racao[0].custo_total_kg,1.9);assert.equal(calls.length,1);
 env.getPortalToken=()=> 'session-B';let resolve;
 env.apiGet=()=>new Promise(r=>resolve=r);
 const changing=api.read({year:2026,inicio:'2026-01-01',fim:'2026-11-30'});
 env.getPortalToken=()=> 'session-C';resolve({});await assert.rejects(changing,{code:'SESSION_CHANGED'});
 const controller=new AbortController();controller.abort();await assert.rejects(api.read({year:2026,inicio:'2026-01-01',fim:'2026-11-30',signal:controller.signal}),{name:'AbortError'});
 env.apiGet=async()=>({esquema:'fabrica_racao',tabela:'custo_producao_mensal',pagina:1,tamanho:500,total:2,total_paginas:1,dados:[rows[0]]});
 await assert.rejects(api.read({year:2026,inicio:'2026-01-01',fim:'2026-11-30'}),/incompleta/);
 console.log('PASS: razão anual por fábrica/ano, parcelas, meses importados/D-1, zeros/nulos, duplicatas, contrato, sessão, cancelamento e consulta incompleta.');
})().catch(e=>{console.error(e);process.exitCode=1;});
