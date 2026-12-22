const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../assets/js/overview-mixing.js'),'utf8');
const ctx={window:{},Date,performance,TextEncoder,AbortController,DOMException,setTimeout,clearTimeout,console};vm.createContext(ctx);vm.runInContext(source,ctx);const M=ctx.window.OverviewMixing;
const period={inicio:'2026-11-01',fim:'2026-11-30'};let session='scope-a',calls=0;
function answer(p=period,n=6839,a=174){return {contract:'eficiencia-mistura-resumo-v1',empresa_codigo:'1',unidade_codigo:'53',meta:100,context:{relatorio_inicio:p.inicio,relatorio_fim:p.fim,importado_em:null},summary:{eficiencia_mistura:{value:n?a/n*100:null,totalOrders:n,approvedOrders:a,rejectedOrders:n-a,unavailableOrders:0}},agrupamento:null,periodos:[]};}
const token=()=>session;
const get=async(path,params,options)=>{calls++;assert.equal(path,'/api/portal/fabrica_racao/dados/producao_formula_realizado_bi');assert.equal(params.resumo,'1');assert.equal(options.json.faixa,null);assert.ok(options.signal);return answer(options.json);};
(async()=>{
 assert.equal(M.historyCeiling([{value:27.23},{value:2.36},{value:null}]),30);
 assert.equal(M.historyCeiling([{value:27.23},{value:50}]),55);
 assert.equal(M.historyCeiling([{value:100}]),110);
 assert.equal(M.historyCeiling([{value:0},{value:null}]),1);assert.equal(M.historyCeiling([]),1);
 assert.equal(M.grade(47),'amarelo');assert.equal(M.presentation(47).deviation,'-3,00 p.p. vs. meta');assert.equal(M.presentation(2.36).deviation,'-47,64 p.p. vs. meta');assert.equal(M.presentation(55).deviation,'+5,00 p.p. vs. meta');assert.equal(M.presentation(50).situation,'Meta atingida');assert.equal(M.presentation(null).situation,'Sem dados');
 const [first,same]=await Promise.all([M.query(period,{get,token}),M.query(period,{get,token})]);assert.equal(calls,1);assert.equal(first,same);assert.equal(first.summary.eficiencia_mistura.totalOrders,6839);assert.equal(first.summary.eficiencia_mistura.approvedOrders,174);assert.ok(Math.abs(first.summary.eficiencia_mistura.value-2.5442316128)<1e-9);
 await M.query(period,{get,token});assert.equal(calls,1);await M.query(period,{get,token,force:true});assert.equal(calls,2);
 session='scope-b';await M.query(period,{get,token});assert.equal(calls,3);assert.throws(()=>first.assertSession(),/sessão/);
 for(const [n,a,expected] of [[0,0,null],[1,1,100],[1,0,0]]){const p=answer(period,n,a);assert.equal(M.validate(p,period,null).summary.eficiencia_mistura.value,expected);}
 assert.throws(()=>M.validate({...answer(),context:{relatorio_inicio:'2026-12-01',relatorio_fim:'2026-12-30'}},period,null),/período/);
 assert.throws(()=>M.validate({...answer(),contract:'producao-formula-painel-v2'},period,null),/atualização/);
 M.invalidate();await assert.rejects(M.query(period,{token,get:async()=>{throw Object.assign(Error('Missing'),{status:404});}}),/atualização/);
 // No deadline is scheduled by the indicator, even for a slow response.
 ctx.setTimeout=()=>{throw Error('Unexpected timeout');};M.invalidate();await M.query(period,{token,get:()=>new Promise(resolve=>setTimeout(()=>resolve(answer()),25))});ctx.setTimeout=setTimeout;
 M.invalidate();let finish;const slow=M.query(period,{token,get:()=>new Promise(resolve=>{finish=resolve;})});await new Promise(resolve=>setTimeout(resolve,0));M.cancel();await assert.rejects(slow,e=>e.name==='AbortError');finish(answer());
 const day={inicio:'2026-11-02',fim:'2026-11-02'};const fresh=await M.query(day,{get,token});assert.equal(fresh.context.relatorio_inicio,day.inicio);
 M.invalidate();let end;const changed=M.query(period,{token,get:()=>new Promise(resolve=>{end=resolve;})});await new Promise(resolve=>setTimeout(resolve,0));session='scope-c';end(answer());await assert.rejects(changed,/sessão/);
 M.invalidate();await M.query(period,{token,get,filters:{ordem_producao:['0001']}});const count=calls;await M.query(period,{token,get,filters:{ordem_producao:['0002']}});assert.equal(calls,count+1);
 const r=(key,mode,cutoff,start)=>JSON.parse(JSON.stringify(M.range(key,mode,cutoff,start)));
 assert.deepEqual(r('2026-11-01','corrente','2026-11-29'),{inicio:'2026-11-01',fim:'2026-11-29'});
 assert.deepEqual(r('2026-11-23','semana','2026-11-25'),{inicio:'2026-11-23',fim:'2026-11-25'});
 assert.deepEqual(r('2026-10-26','semana','2026-11-30','2026-11-01'),{inicio:'2026-11-01',fim:'2026-11-01'});
 assert.deepEqual(r('2026-11-02','dia','2026-11-29'),day);
 console.log('PASS: exact periods/D-1, reference percent, no-data/single orders, deduplication, session/filter cache, refresh, no automatic deadline, abort, stale session, no detailed fallback');
})().catch(e=>{console.error(e);process.exitCode=1;});
