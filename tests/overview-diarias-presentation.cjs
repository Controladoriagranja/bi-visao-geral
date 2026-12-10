const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../assets/js/mapa-calor.js'),'utf8');
const context={};vm.createContext(context);vm.runInContext(source.match(/function dailyMetric\(metric\)\{[\s\S]*?\n\}/)[0]+'\nthis.format=dailyMetric;',context);
for(const [value,color,delta] of [[0,'verde',-100],[5000,'verde',0],[5050,'amarelo',1],[5100,'laranja',2],[5150,'vermelho',3],[14100,'vermelho',182],[null,'sem-dados',null]]){
 const metric=Object.freeze({id:'diarias',valor:value,meta:null,cor:'cinza'}),result=context.format(metric);
 assert.equal(result.meta,5000);assert.equal(result.cor,color);assert.equal(result.desvio,delta);assert.equal(result.direcao,'menor');assert.equal(metric.meta,null);
}
const otif={id:'otif',valor:95.5,meta:95,cor:'verde'},route={id:'ocs_complemento',valor:47.49,meta:50,cor:'laranja'};
assert.equal(context.format(otif),otif);assert.equal(context.format(route),route);
console.log('PASS: local Diarias target 5000, lower is better, exact color thresholds, zero/no data, source payload and other metrics unchanged.');
