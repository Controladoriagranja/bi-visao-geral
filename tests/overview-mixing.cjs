const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/vchaves/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://controladoriagranja.github.io/**',route=>route.fulfill({body:'<html><body>Report fixture</body></html>',contentType:'text/html'}));
  await page.goto('https://controladoriagranja.github.io/bi-visao-geral/');
  await page.setContent('<select id="heatYear"><option>2026</option></select><select id="heatMonth"><option>11</option></select><select id="heatPeriod"><option>2026-11-01</option></select><button data-mode="corrente" aria-pressed="true"></button><main style="width:280px" id="host"></main>');
  for(const file of ['assets/css/app.css','assets/css/mapa-calor.css'])await page.addStyleTag({content:fs.readFileSync(path.join(root,file),'utf8')});
  for(const file of ['assets/vendor/echarts/echarts.min.js','assets/js/producao-formula-data.js','assets/js/overview-navigation.js','assets/js/overview-mixing.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,file),'utf8')});
  const results=await page.evaluate(()=>{
   const M=OverviewMixing,D=ProducaoFormulaData;
   const row=(day,approved)=>({data_producao:day,ingredientes:[{desvio:{value:approved?0:4,status:approved?'within':'outside'}}]});
   const rows=[row('2026-11-01',true),row('2026-11-02',false),row('2026-11-02',false)];
   window.ProducaoFormulaData={...D,load:async()=>({rows,assertSession(){}})};
   M.mount(document.getElementById('host'),{key:'2026-11-01',label:'Novembro/2026',mode:'corrente',cutoff:'2026-11-26'});
   return {colors:[100,99,98.99,97,96.99,95,94.99,2.54,0,null].map(M.grade),ratio:M.summary(rows,{inicio:'2026-11-01',fim:'2026-11-26'}).value,months:M.history(rows,'2026-11-01','corrente','2026-11-26')};
  });
  assert.deepEqual(results.colors,['verde','verde','amarelo','amarelo','laranja','laranja','vermelho','vermelho','vermelho','sem-dados']);
  assert.ok(Math.abs(results.ratio-100/3)<1e-10);assert.equal(results.months.length,12);assert.equal(results.months[0].value,null);
  const tile=page.locator('[data-metric=eficiencia_mistura]');await tile.click();await page.locator('dialog[open] canvas').waitFor();
  assert.match(await tile.getAttribute('class'),/vermelho/);assert.match(await tile.textContent(),/33,33%/);
  const wrapper=new URL(await page.locator('dialog a').getAttribute('href'),page.url()),dest=new URL(wrapper.searchParams.get('destino'));
  assert.equal(dest.pathname,'/bi-fabrica-racao/producao-formula-realizado.html');assert.equal(dest.searchParams.get('data_fim'),'2026-11-26');
  assert.equal(new URLSearchParams(wrapper.searchParams.get('retorno')).get('periodo'),'2026-11-01');
  await page.waitForTimeout(500);
  await page.screenshot({path:path.join(root,'outputs/mistura-mobile.png'),fullPage:true});
  await page.locator('dialog button').click();await page.locator('dialog').waitFor({state:'detached'});
  await page.setContent(fs.readFileSync(path.join(root,'indicador.html'),'utf8').replace(/<script[^>]*><\/script>/g,''));
  await page.evaluate(url=>history.replaceState({},'',url),wrapper.href);
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'assets/js/overview-indicator.js'),'utf8')});
  assert.equal(await page.locator('#overviewIndicatorFrame').getAttribute('src'),dest.href);
  assert.match(await page.locator('#overviewBack').getAttribute('href'),/periodo=2026-11-01/);
  assert.deepEqual(errors,[]);console.log('PASS: color boundaries, ratio of orders, missing data, 12-month history, dialog, destination, return context, mobile rendering');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
