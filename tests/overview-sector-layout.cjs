/* Layout real com respostas simuladas; sem acesso à API ou publicação. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/vchaves/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const metric=(id,nome,valor,cor='vermelho')=>({id,nome,valor,cor,meta:95,decimais:2,unidade:'%',desvio:-5,situacao:'3% ou mais abaixo'});
const sector=(id,nome,indicadores)=>({id,nome,indicadores});
const sectors=[sector('matrizes','Matrizes e Incubatório',[metric('eclosao','% Eclosão',79.28),metric('producao_ovos','% Produção de Ovos',54.44)]),sector('producao_frango','Produção de Frango',['ca','gmd','mortalidade','idade','peso_medio'].map(id=>metric(id,id,15))),...['pcp_10','pcp_111'].map(id=>sector(id,id,['rendimento','condenacao','eficiencia','aves_media','paradas','velocidade'].map(id=>metric(id,id,70)))),sector('logistica','Logística',[metric('otif','OTIF',95.5,'verde')])];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1800,height:1000}}),errors=[];let withoutMatrices=false;
  page.on('pageerror',e=>errors.push(e.message));await page.clock.install({time:new Date('2026-12-10T12:00:00-03:00')});await page.addInitScript(()=>sessionStorage.setItem('granjabi_auth_token','synthetic-only'));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='localhost'){
    const name=url.pathname.slice(1)||'index.html',file=path.join(root,name),type=name.endsWith('.html')?'text/html':name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.woff2')?'font/woff2':'application/octet-stream';
    try{return route.fulfill({status:200,contentType:type,body:fs.readFileSync(file)});}catch{return route.fulfill({status:404,body:''});}
   }
   if(url.hostname.endsWith('workers.dev')){
    let payload;
    if(url.searchParams.has('mapa_calor'))payload={ok:true,admin:true,inicio:'2026-12-01',fim:'2026-12-09',atualizado_em:'2026-12-10T07:00:00-03:00',periodos:[{chave:'2026-12-01',rotulo:'12/2026',lotes:2,setores:withoutMatrices?sectors.filter(s=>s.id!=='matrizes'):sectors}],custos_fabrica_racao:[{planta_codigo:'3',nome:'Fábrica Ração Igaratinga',ano:2026,mes:10,custo_total_kg:1.75},{planta_codigo:'5',nome:'Fábrica Ração Salomé',ano:2026,mes:10,custo_total_kg:1.54}]};
    else if(url.pathname.includes('eficiencia-abate'))payload={ok:true,contrato:'eficiencia-abate-v1',revisao_formulas:'eficiencia-capacidade-v3',dias:['10','111'].map(unidade=>({unidade,data:'2026-12-01',aves_abatidas_liquidas:70,capacidade_nominal_aves:100}))};
    else if(route.request().method()==='POST'){const body=route.request().postDataJSON();payload={contract:'eficiencia-mistura-resumo-v1',empresa_codigo:'1',unidade_codigo:'53',meta:100,context:{relatorio_inicio:body.inicio,relatorio_fim:body.fim,importado_em:null},summary:{eficiencia_mistura:{value:1,totalOrders:100,approvedOrders:1,rejectedOrders:99,unavailableOrders:0}},agrupamento:null,periodos:[]};}
    else return route.fulfill({status:404,body:'{}'});
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(payload)});
   }
   return route.fulfill({status:404,body:''});
  });
  await page.goto('http://localhost/index.html');await page.locator('[data-sector=fabrica_racao]').waitFor();await page.waitForFunction(()=>document.querySelector('.heat-mixing .heat-value')?.textContent==='1,00%');
  assert.equal(await page.locator('.heat-sector-stack--matrizes > [data-sector=matrizes]').count(),1);assert.equal(await page.locator('.heat-sector-stack--matrizes > [data-sector=fabrica_racao]').count(),1);assert.equal(await page.locator('#heatMap > [data-sector=logistica]').count(),1);
  const order=await page.locator('#heatMap > *').evaluateAll(nodes=>nodes.map(n=>n.dataset.sector||'matrizes-fabrica'));assert.deepEqual(order,['matrizes-fabrica','producao_frango','pcp_10','pcp_111','logistica']);
  for(const width of [1800,1440,1100,768,390]){
   await page.setViewportSize({width,height:1000});
   const result=await page.evaluate(()=>{
    const bounds=s=>document.querySelector(s).getBoundingClientRect(),m=bounds('[data-sector=matrizes]'),f=bounds('[data-sector=fabrica_racao]'),p=bounds('[data-sector=pcp_10]');
    const tiles=[...document.querySelectorAll('[data-sector=matrizes] .heat-tile')].map(t=>t.getBoundingClientRect());
    return {top:m.top,factoryTop:f.top,matricesBottom:m.bottom,factoryBottom:f.bottom,pcpBottom:p.bottom,sideBySide:Math.abs(tiles[0].top-tiles[1].top)<1&&tiles[0].right<=tiles[1].left,overflow:document.documentElement.scrollWidth>innerWidth+1,clipped:[...document.querySelectorAll('.heat-sector-stack--matrizes .heat-tile')].some(t=>[...t.children].some(c=>c.getBoundingClientRect().bottom>t.getBoundingClientRect().bottom+1))};
   });
   assert.ok(result.factoryTop>result.matricesBottom,JSON.stringify({width,...result}));assert.equal(result.sideBySide,true);assert.equal(result.overflow,false);assert.equal(result.clipped,false,JSON.stringify({width,...result}));
   if(width>=1001)assert.ok(Math.abs(result.factoryBottom-result.pcpBottom)<2,JSON.stringify({width,...result}));
   if(width===1800){await page.locator('#heatMap').screenshot({path:path.join(root,'outputs/overview-matrizes-fabrica.png')});await page.locator('.heat-sector-stack--matrizes').screenshot({path:path.join(root,'outputs/overview-primeira-coluna.png')});}
  }
  await page.setViewportSize({width:1800,height:1000});withoutMatrices=true;await page.reload();await page.locator('[data-sector=fabrica_racao]').waitFor();assert.equal(await page.locator('#heatMap > [data-sector=fabrica_racao]').count(),1);assert.equal(await page.locator('#heatMap > [data-sector=logistica]').count(),1);
  assert.deepEqual(errors,[]);console.log('PASS: real dashboard render, matrices/factory first column, logistics independent, shared desktop height, responsive text, missing-matrices fallback');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
