// Teste local com rede simulada: não acessa a sessão nem dados reais.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/vchaves/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('granjabi_auth_token','synthetic-only'));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.hostname.endsWith('workers.dev')){
    const view=url.searchParams.get('mapa_calor'),key=view==='dia'?'2026-11-03':view==='semana'?'2026-11-02':'2026-11-01';
    return route.fulfill({json:{ok:true,admin:true,inicio:'2026-11-01',fim:'2026-11-30',periodos:[{chave:key,rotulo:key,setores:[{id:'logistica',nome:'Logística',indicadores:[{id:'otif',nome:'OTIF',valor:95.5,meta:95,decimais:2,unidade:'%',cor:'verde'},{id:'ocs_complemento',nome:'Desvios de Roteirização',valor:47.49,meta:50,desvio:-2.51,desvio_unidade:'p.p.',situacao:'De 1 a menos de 3 p.p. abaixo',decimais:2,unidade:'%',cor:'laranja',total_ocs:10000,ocs_com_complemento:4749,formula:'Teste local'}]}]}]}});
   }
   if(url.hostname!=='localhost')return route.fulfill({status:404,body:''});
   try{const file=path.join(root,url.pathname.slice(1));return route.fulfill({body:fs.readFileSync(file),contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream'});}catch{return route.fulfill({status:404,body:''});}
  });
  for(const [view,start,end,period] of [['corrente','2026-11-01','2026-11-30','mes'],['semana','2026-11-02','2026-11-08','semana'],['dia','2026-11-03','2026-11-03','dia']]){
   await page.goto(`http://localhost/visao-geral.html?visao=${view}&ano=2026&mes=11`);
   const tile=page.locator('[data-metric=ocs_complemento]');try{await tile.waitFor({timeout:8000});}catch(e){console.log(await page.locator('#heatStatus').textContent(),errors);throw e;}
   assert.match(await tile.innerText(),/47,49/);assert.match(await tile.getAttribute('title'),/4.749 de 10.000 OCs/);assert.match(await tile.innerText(),/Meta 50,00/);assert.match(await tile.innerText(),/De 1 a menos de 3 p.p. abaixo/);assert.match(await tile.getAttribute('class'),/laranja/);assert.equal(await tile.locator('.heat-deviation').textContent(),'-2,51 p.p. vs. meta');
   const otif=await page.locator('[data-metric=otif]').boundingBox(),complement=await tile.boundingBox();assert.ok(complement.y>=otif.y+otif.height);assert.equal(otif.height,complement.height);assert.equal(complement.x,otif.x);
   if(view==='corrente'){fs.mkdirSync(path.join(root,'outputs/complemento'),{recursive:true});await page.screenshot({path:path.join(root,'outputs/complemento/card.png'),fullPage:true});}await tile.click();await page.waitForFunction(()=>document.getElementById('metricHistoryStatus').textContent.includes('com dados'));
   const link=new URL(await page.locator('#metricIndicatorLink').getAttribute('href'),'http://localhost');const dest=new URL(link.searchParams.get('destino'));
   assert.equal(dest.pathname,'/bi-Logistica/index.html');assert.equal(dest.searchParams.get('inicio'),start);assert.equal(dest.searchParams.get('fim'),end);assert.equal(dest.searchParams.get('periodo'),period);assert.equal(dest.hash,'#frete-complemento');
   assert.equal(new URLSearchParams(link.searchParams.get('retorno')).get('visao'),view);
  }
  assert.deepEqual(errors,[]);console.log('PASS: named routing deviations card, target 50/higher is better/percentage points, percentage/counts, monthly/weekly/daily history and date-preserving target/return links.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

