/* Respostas inteiramente simuladas. Nenhum valor deste teste é resultado real. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/vchaves/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..'),logistics=path.resolve(root,'../bi-Logistica');
const clean=s=>s.replace(/\s/g,' ');
const cases=[['corrente','2026-11-01','2026-11-09','mes',12345.67],['semana','2026-11-02','2026-11-04','semana',200.5],['dia','2026-11-03','2026-11-03','dia',0]];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],panelCalls=[];let current=cases[0];
  page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(()=>sessionStorage.setItem('granjabi_auth_token','synthetic-only'));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='controladoriagranja.github.io'){
    const isLog=url.pathname.startsWith('/bi-Logistica/'),prefix=isLog?'/bi-Logistica/':'/bi-visao-geral/',relative=url.pathname.slice(prefix.length)||'index.html',file=path.join(isLog?logistics:root,relative);
    try{return route.fulfill({body:fs.readFileSync(file),contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':file.endsWith('.woff2')?'font/woff2':'application/octet-stream'});}catch{return route.fulfill({status:404,body:''});}
   }
   if(url.hostname.endsWith('workers.dev')){
    if(url.searchParams.has('mapa_calor')){
     const view=url.searchParams.get('mapa_calor'),key=view==='mes'?url.searchParams.get('ano')+'-11-01':current[1];
     const daily={id:'diarias',nome:'Diárias',valor:current[4],registros:3,meta:null,desvio:null,decimais:2,unidade:'R$',cor:'cinza',formula:'Soma de valor por data da ocorrência, fonte ocorrencias.'};
     return route.fulfill({json:{ok:true,admin:true,inicio:'2026-11-01',fim:current[2],periodos:[{chave:key,rotulo:key,setores:[{id:'logistica',nome:'Logística',indicadores:[{id:'otif',nome:'OTIF',valor:95.5,meta:95,decimais:2,unidade:'%',cor:'verde'},{id:'ocs_complemento',nome:'Desvios de Roteirização',valor:20,meta:50,desvio:-60,situacao:'Meta atingida',decimais:2,unidade:'%',cor:'verde',total_ocs:5,ocs_com_complemento:1,formula:'Teste'},daily]}]}]}});
    }
    if(url.pathname.endsWith('/filtros'))return route.fulfill({json:{ok:true,relatorio:'diarias',campos:[{codigo:'cliente',nome:'Cliente'},{codigo:'unidade',nome:'Unidade'},{codigo:'transportador',nome:'Transportador'}],periodo:{inicio:'2025-01-01',fim:'2026-12-31'},padrao:{},unidades:[],anos_disponiveis:[2025,2026]}});
    if(url.pathname.endsWith('/opcoes'))return route.fulfill({json:{ok:true,opcoes:[],total:0}});
    if(url.pathname.endsWith('/painel')){
     panelCalls.push(Object.fromEntries(url.searchParams));
     return route.fulfill({json:{ok:true,medidas:{valor:current[4],cargas:1,notas:1,registros:3},total:1,pagina:1,mais:false,carregado_em:'2026-11-10T10:00:00Z',fonte_atualizada_em:'2026-11-10T10:00:00Z',cobertura:{inicio:current[1],fim:current[2]},regra:'Teste de interface com dados sintéticos',diarias_detalhe:{periodos:[],dias_semana:[],linhas:[]}}});
    }
    return route.fulfill({status:404,json:{detail:'Unexpected test request'}});
   }
   return route.fulfill({status:404,body:''});
  });
  for(const scenario of cases){
   current=scenario;const [view,start,end,period,value]=scenario;
   await page.goto(`https://controladoriagranja.github.io/bi-visao-geral/visao-geral.html?visao=${view}&ano=2026&mes=11`);
   const tile=page.locator('[data-metric=diarias]');await tile.waitFor();
   const expected=clean(value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}));assert.equal(clean(await tile.locator('.heat-value').textContent()),expected);assert.equal(await tile.locator('.heat-target,.heat-deviation').count(),0);assert.ok(!(await tile.innerText()).includes('Meta'));
   for(const width of [1440,1100,390]){
    await page.setViewportSize({width,height:1000});
    const geometry=await page.locator('[data-sector=logistica]').evaluate(el=>{const rect=id=>el.querySelector(`[data-metric=${id}]`).getBoundingClientRect(),o=rect('otif'),c=rect('ocs_complemento'),d=rect('diarias'),v=el.querySelector('[data-metric=diarias] .heat-value').getBoundingClientRect();return {sameRow:Math.abs(o.top-c.top)<1,sideBySide:c.left>o.left,below:d.top>=Math.max(o.bottom,c.bottom),full:Math.abs(d.left-o.left)<1&&Math.abs(d.right-c.right)<1,valueFits:v.right<=d.right&&v.width<=d.width,color:getComputedStyle(el.querySelector('[data-metric=diarias]')).backgroundColor,expected:getComputedStyle(el).getPropertyValue('--muted').trim()};});
    assert.ok(geometry.sameRow&&geometry.sideBySide&&geometry.below&&geometry.full&&geometry.valueFits,JSON.stringify({width,geometry}));
    assert.equal(await tile.evaluate(el=>{const test=document.createElement('div');test.style.background='var(--muted,#f1ede8)';el.append(test);const same=getComputedStyle(el).backgroundColor===getComputedStyle(test).backgroundColor;test.remove();return same;}),true);
   }
   await page.setViewportSize({width:1440,height:1000});await tile.click();await page.waitForFunction(()=>document.getElementById('metricHistoryStatus').textContent.includes('com dados'));
   const graph=await page.evaluate(()=>{const o=echarts.getInstanceByDom(document.getElementById('metricHistoryChart')).getOption();return {values:o.series[0].data,label:o.series[0].label.formatter({value:12345.67}),tooltip:o.tooltip[0].valueFormatter(12345.67),axis:o.yAxis[0].axisLabel.formatter(12345.67),meta:o.series[0].markLine.data};});
   assert.ok(graph.values.includes(value));for(const field of ['label','tooltip','axis'])assert.equal(clean(graph[field]),'R$ 12.345,67');assert.deepEqual(graph.meta,[]);
   const wrapper=new URL(await page.locator('#metricIndicatorLink').getAttribute('href'),page.url()),dest=new URL(wrapper.searchParams.get('destino'));
   assert.equal(dest.pathname,'/bi-Logistica/index.html');assert.equal(dest.searchParams.get('relatorio'),'diarias');assert.equal(dest.searchParams.get('inicio'),start);assert.equal(dest.searchParams.get('fim'),end);assert.equal(dest.searchParams.get('periodo'),period);assert.equal(new URLSearchParams(wrapper.searchParams.get('retorno')).get('visao'),view);
   await page.goto(wrapper.href);await page.waitForFunction(()=>document.getElementById('overviewIndicatorFrame')?.src.includes('relatorio=diarias'));
   const frame=page.frameLocator('#overviewIndicatorFrame');await frame.locator('#kpis .com-kpi').first().waitFor();assert.equal(panelCalls.at(-1).inicio,start);assert.equal(panelCalls.at(-1).fim,end);assert.equal(panelCalls.at(-1).periodo,period);assert.equal(panelCalls.at(-1).relatorio,'diarias');
   assert.equal(await frame.locator(`[data-period=${period}]`).getAttribute('aria-pressed'),'true');
   for(const field of ['ano','mes','semana']){
    await frame.locator(`[data-filter=${field}] summary`).click();await frame.locator(`[data-filter=${field}] [data-all]`).check();await page.waitForTimeout(550);
    assert.ok(!panelCalls.at(-1).inicio&&!panelCalls.at(-1).fim,JSON.stringify(panelCalls.at(-1)));
    await frame.locator(`[data-filter=${field}] summary`).click();
   }
   await page.locator('#overviewBack').click();await page.locator('[data-metric=diarias]').waitFor();assert.equal(await page.locator(`[data-mode=${view}]`).getAttribute('aria-pressed'),'true');assert.equal(await page.locator('#heatPeriod').inputValue(),start);
  }
  assert.deepEqual(errors,[]);console.log('PASS: BRL card/labels/tooltips/axis, zero amount, gray full-width below OTIF/complement, monthly/weekly/daily history, report and return, inherited dates released by calendar All selections. Synthetic data only.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
