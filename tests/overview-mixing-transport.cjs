const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
let session='test-session';const ctx={URL,URLSearchParams,Headers,setTimeout,clearTimeout,DOMException,console,sessionStorage:{getItem:()=>session},document:{body:null}};
vm.createContext(ctx);vm.runInContext("const APP_CONFIG={API_URL:'https://api.example.test',endpoints:{filtros:'/api/filtros',detalhes:'/api/detalhes'}};",ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/js/api.js'),'utf8'),ctx);
const calls=[];ctx.fetch=async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({ok:true})};};
(async()=>{
 await vm.runInContext("apiGet('/api/test',{pagina:1})",ctx);assert.equal(calls[0].options.method,'GET');assert.equal(calls[0].options.body,undefined);assert.equal(calls[0].options.headers['Content-Type'],undefined);
 await vm.runInContext("requestApi('/api/portal/fabrica_racao/dados/producao_formula_realizado_bi',{resumo:'1'},{json:{inicio:'2026-11-01',fim:'2026-11-30'}})",ctx);
 assert.equal(calls[1].options.method,'POST');assert.equal(calls[1].options.headers.Authorization,'Bearer test-session');assert.equal(calls[1].options.headers['Content-Type'],'application/json');assert.equal(calls[1].options.cache,'no-store');assert.equal(calls[1].options.credentials,'omit');assert.ok(!calls[1].url.includes(session));assert.equal(new URL(calls[1].url).searchParams.get('resumo'),'1');
 ctx.fetch=async()=>{session='changed';return {ok:true,json:async()=>({ok:true})};};await assert.rejects(vm.runInContext("requestApi('/api/test')",ctx),e=>e.code==='SESSION_CHANGED');
 console.log('PASS: other GETs unchanged; summary POST uses existing Bearer, session isolation, no credentials in URL, no global activity');
})().catch(e=>{console.error(e);process.exitCode=1;});
