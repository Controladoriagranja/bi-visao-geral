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
   const M=OverviewMixing;
   window.getPortalToken=()=> 'synthetic-only';window.compactCalls=0;
   window.requestApi=async(endpoint,params,options)=>{window.compactCalls++;const body=options.json,group=params.agrupamento||null,mix={value:100/3,totalOrders:3,approvedOrders:1,rejectedOrders:2,unavailableOrders:0};return {contract:'eficiencia-mistura-resumo-v1',empresa_codigo:'1',unidade_codigo:'53',meta:100,context:{relatorio_inicio:body.inicio,relatorio_fim:body.fim,importado_em:null},summary:{eficiencia_mistura:mix},agrupamento:group,periodos:group?[{chave:'2026-11-01',eficiencia_mistura:mix}]:[]};};
   M.mount(document.getElementById('host'),{key:'2026-11-01',label:'Novembro/2026',mode:'corrente',cutoff:'2026-11-26'});
   return {colors:[50,49,48.99,47,46.99,45,44.99,2.54,0,null].map(M.grade),months:M.history([],'2026-11-01','corrente','2026-11-26')};
  });
  assert.deepEqual(results.colors,['verde','verde','amarelo','amarelo','laranja','laranja','vermelho','vermelho','vermelho','sem-dados']);
  assert.equal(results.months.length,12);assert.equal(results.months[0].value,null);
  const tile=page.locator('[data-metric=eficiencia_mistura]');await tile.click();await page.locator('dialog[open] canvas').waitFor();
  const axis=await page.evaluate(()=>{const chart=echarts.getInstanceByDom(document.querySelector('.mix-history-chart')),before=chart.getOption().yAxis[0].max;chart.dispatchAction({type:'dataZoom',start:50,end:100});return {before,after:chart.getOption().yAxis[0].max,min:chart.getOption().yAxis[0].min,meta:chart.getOption().series[0].markLine};});
  assert.equal(axis.before,37);assert.equal(axis.after,axis.before);assert.equal(axis.min,0);assert.equal(axis.meta,undefined);assert.ok(!(await page.locator('dialog').textContent()).includes('Meta na Visão Geral'));
  assert.equal(await page.evaluate(()=>window.compactCalls),2);
  assert.match(await tile.getAttribute('class'),/vermelho/);assert.match(await tile.textContent(),/33,33%/);
  assert.equal(await tile.locator('.heat-target').textContent(),'Meta 50,00%');assert.equal(await tile.locator('.heat-deviation').textContent(),'-16,67 p.p. vs. meta');assert.equal(await tile.locator('.heat-situation').textContent(),'Abaixo da meta');
  const wrapper=new URL(await page.locator('dialog a').getAttribute('href'),page.url()),dest=new URL(wrapper.searchParams.get('destino'));
  assert.equal(dest.pathname,'/bi-fabrica-racao/producao-formula-realizado.html');assert.equal(dest.searchParams.get('data_fim'),'2026-11-26');
  assert.equal(new URLSearchParams(wrapper.searchParams.get('retorno')).get('periodo'),'2026-11-01');
  await page.waitForTimeout(500);
  await page.screenshot({path:path.join(root,'outputs/mistura-mobile.png'),fullPage:true});
  await page.locator('dialog button').click();await page.locator('dialog').waitFor({state:'detached'});
  // Simula troca rápida: o transporte antigo ignora o cancelamento e responde depois.
  const rapid=await page.evaluate(async()=>{
   const M=OverviewMixing,original=requestApi,waiting=[];M.invalidate();
   window.requestApi=(endpoint,params,options)=>new Promise(resolve=>waiting.push({resolve,options}));
   const host=document.getElementById('host'),context={mode:'dia',cutoff:'2026-11-30',label:'Teste'};
   host.replaceChildren();M.mount(host,{...context,key:'2026-11-01'});await new Promise(r=>setTimeout(r,0));
   const independent=document.createElement('p');independent.textContent='Outro setor disponível';host.append(independent);
   M.mount(host,{...context,key:'2026-11-02'});await new Promise(r=>setTimeout(r,0));
   const response=(request,approved)=>({contract:'eficiencia-mistura-resumo-v1',empresa_codigo:'1',unidade_codigo:'53',meta:100,context:{relatorio_inicio:request.options.json.inicio,relatorio_fim:request.options.json.fim,importado_em:null},summary:{eficiencia_mistura:{value:approved?100:0,totalOrders:1,approvedOrders:approved?1:0,rejectedOrders:approved?0:1,unavailableOrders:0}},agrupamento:null,periodos:[]});
   waiting[1].resolve(response(waiting[1],true));await new Promise(r=>setTimeout(r,0));waiting[0].resolve(response(waiting[0],false));await new Promise(r=>setTimeout(r,0));
   const result={value:host.querySelectorAll('.heat-value')[1].textContent,other:independent.textContent,aborted:waiting[0].options.signal.aborted};
   window.requestApi=original;M.invalidate();return result;
  });assert.equal(rapid.value,'100,00%');assert.equal(rapid.other,'Outro setor disponível');assert.equal(rapid.aborted,true);
  for(const width of [1800,1440,1100,768,390]){
   await page.setViewportSize({width,height:1000});
   await page.evaluate(()=>{
    const tile=()=>'<article class="heat-tile verde"><h3>Indicador</h3><div class="heat-value">99,00</div><p class="heat-target">Referência</p></article>';
    const sector=(id,tiles)=>'<section class="heat-sector" data-sector="'+id+'"><header><h3>'+id+'</h3><p>Dados do período selecionado · 11/2026</p></header><div class="heat-sector-map">'+tiles+'</div></section>';
    const cost=name=>'<section class="heat-cost-plant"><h4>Fábrica Ração '+name+' · 10/2026</h4><div class="heat-cost-grid"><a class="heat-tile heat-cost"><h3>Custo total</h3><div class="heat-value">R$ 1,75<small>/kg</small></div></a></div></section>';
    const host=document.getElementById('host');host.style.width='auto';host.innerHTML='<div class="heat-map">'+sector('matrizes',tile()+tile())+sector('producao_frango',tile().repeat(5))+sector('pcp_10',tile().repeat(6))+sector('pcp_111',tile().repeat(6))+'<div class="heat-sector-stack">'+sector('logistica',tile())+'<section class="heat-sector heat-factory"><header><h3>Fábrica de Ração</h3><p>Custo total por kg · Último mês disponível por fábrica</p></header><div class="heat-sector-map" id="factory">'+cost('Igaratinga')+cost('Salomé')+'</div></section></div></div>';
    OverviewMixing.mount(document.getElementById('factory'),{key:'2026-11-01',label:'Novembro/2026',mode:'corrente',cutoff:'2026-11-26'});
   });
   const sizes=await page.evaluate(()=>{
    const bounds=n=>n.getBoundingClientRect();return {cards:[...document.querySelectorAll('.heat-factory .heat-tile')].map(n=>bounds(n).height),bottom:bounds(document.querySelector('.heat-sector-stack')).bottom,left:bounds(document.querySelector('[data-sector=pcp_10]')).bottom,otifBottom:bounds(document.querySelector('[data-sector=logistica] .heat-tile')).bottom,firstBottom:bounds(document.querySelector('[data-sector=producao_frango] .heat-tile')).bottom,clipped:[...document.querySelectorAll('.heat-factory .heat-tile')].some(n=>[...n.children].some(c=>bounds(c).bottom>bounds(n).bottom+1)),overflow:document.documentElement.scrollWidth>innerWidth+1};
   });
   assert.ok(Math.max(...sizes.cards)-Math.min(...sizes.cards)<0.1,JSON.stringify({width,...sizes}));
   if(width>=1001){assert.ok(Math.abs(sizes.bottom-sizes.left)<2,JSON.stringify({width,...sizes}));assert.ok(Math.abs(sizes.otifBottom-sizes.firstBottom)<2,JSON.stringify({width,...sizes}));}
   assert.equal(sizes.clipped,false,JSON.stringify({width,...sizes}));
   assert.equal(sizes.overflow,false);
   await page.screenshot({path:path.join(root,`outputs/mistura-layout-${width}.png`),fullPage:true});
   if(width===1440)await page.locator('.heat-sector-stack').screenshot({path:path.join(root,'outputs/mistura-coluna.png')});
  }
  await page.setContent(fs.readFileSync(path.join(root,'indicador.html'),'utf8').replace(/<script[^>]*><\/script>/g,''));
  await page.evaluate(url=>history.replaceState({},'',url),wrapper.href);
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'assets/js/overview-indicator.js'),'utf8')});
  assert.equal(await page.locator('#overviewIndicatorFrame').getAttribute('src'),dest.href);
  assert.match(await page.locator('#overviewBack').getAttribute('href'),/periodo=2026-11-01/);
  assert.deepEqual(errors,[]);console.log('PASS: color boundaries, ratio of orders, missing data, 12-month history, dialog, destination, return context, mobile rendering');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
