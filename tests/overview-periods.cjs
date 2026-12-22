const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={window:{},Date,Map,Set,Number,Event};vm.createContext(ctx);vm.runInContext(fs.readFileSync('assets/js/overview-periods.js','utf8'),ctx);const P=ctx.window.OverviewPeriods;
const row=(date,value,target)=>({chave:date,rotulo:date,setores:[{id:'pcp_10',indicadores:[{id:'aves_media',valor:value,meta:target,direcao:'maior'}]}]});
const rows=[row('2026-01-01',80,100),row('2026-02-01',null,100),row('2026-03-01',100,120)];
const result=P.aggregate(rows).setores[0].indicadores[0];assert.equal(result.valor,90);assert.equal(result.meta,110);assert.equal(result.cor,'vermelho');assert.ok(Math.abs(result.desvio-(90/110-1)*100)<1e-10);
assert.equal(P.aggregate([row('2026-01-01',0,100)]).setores[0].indicadores[0].valor,0);assert.equal(P.aggregate([rows[1]]).setores[0].indicadores[0].cor,'sem-dados');
const years=P.options({periodos:[...rows,row('2025-12-01',50,60)]},'ano');assert.equal(years.length,2);assert.equal(years[1].setores[0].indicadores[0].valor,90);assert.equal(P.aggregate(years).setores[0].indicadores[0].valor,70);
assert.equal(P.averageRows(years,r=>r.setores[0].indicadores[0].valor),70);
assert.equal(P.bounds(row('2026-12-01',1,1),'ano','2026-12-21')[0].fim,'2026-12-21');
const partial=P.merge([{inicio:'2026-01-01',fim:'2026-01-31',periodos:[rows[0]],custos_fabrica_racao:[]},{inicio:'2026-01-01',fim:'2026-01-31',periodos:[{...rows[0],setores:[{id:'logistica',indicadores:[]}]}],custos_fabrica_racao:[]}]);assert.equal(partial.periodos[0].setores.length,2);
console.log('PASS: arithmetic mean of selected values/targets, missing vs zero, per-year then multi-year mean, D-1 and independent sector merging.');

const daily=P.aggregate([{chave:'2026-01-01',setores:[{id:'logistica',indicadores:[{id:'diarias',valor:14100,meta:null}]}]},{chave:'2026-02-01',setores:[{id:'logistica',indicadores:[{id:'diarias',valor:9900,meta:null}]}]}]).setores[0].indicadores[0];assert.equal(daily.valor,12000);assert.equal(daily.meta,null);
