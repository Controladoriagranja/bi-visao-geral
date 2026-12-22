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
  const page=await browser.newPage({viewport:{width:1800,height:1000}}),errors=[];let withoutMatrices=false,historyFixtures=false,holdMain=true,holdEfficiency=true,releaseMain,releaseEfficiency,failNext=false;
  page.on('pageerror',e=>errors.push(e.message));await page.clock.install({time:new Date('2026-12-10T12:00:00-03:00')});await page.addInitScript(()=>sessionStorage.setItem('granjabi_auth_token','synthetic-only'));
  const initialMainGate=new Promise(resolve=>releaseMain=()=>{holdMain=false;resolve();});
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='localhost'){
    const name=url.pathname.slice(1)||'index.html',file=path.join(root,name),type=name.endsWith('.html')?'text/html':name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':name.endsWith('.woff2')?'font/woff2':'application/octet-stream';
    try{return route.fulfill({status:200,contentType:type,body:fs.readFileSync(file)});}catch{return route.fulfill({status:404,body:''});}
   }
   if(url.hostname.endsWith('workers.dev')){
    if(url.searchParams.has('mapa_calor')&&holdMain)await initialMainGate;
    if(url.pathname.includes('eficiencia-abate')&&holdEfficiency){holdEfficiency=false;await new Promise(resolve=>releaseEfficiency=resolve);}
    if(url.searchParams.has('mapa_calor')&&failNext){failNext=false;return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({detail:'Simulated access error'})});}
    let payload;
    if(url.searchParams.has('mapa_calor'))payload={ok:true,admin:true,inicio:'2026-12-01',fim:'2026-12-09',atualizado_em:'2026-12-10T07:00:00-03:00',periodos:[{chave:'2026-12-01',rotulo:'12/2026',lotes:2,setores:withoutMatrices?sectors.filter(s=>s.id!=='matrizes'):sectors}],custos_fabrica_racao:[{planta_codigo:'3',nome:'Fábrica Ração Igaratinga',ano:2026,mes:10,custo_total_kg:1.75},{planta_codigo:'5',nome:'Fábrica Ração Salomé',ano:2026,mes:10,custo_total_kg:1.54}]};
    else if(url.pathname.includes('eficiencia-abate'))payload={ok:true,contrato:'eficiencia-abate-v1',revisao_formulas:'eficiencia-capacidade-v3',dias:['10','111'].map(unidade=>({unidade,data:'2026-12-01',aves_abatidas_liquidas:70,capacidade_nominal_aves:100}))};
    else if(route.request().method()==='POST'){const body=route.request().postDataJSON();payload={contract:'eficiencia-mistura-resumo-v1',empresa_codigo:'1',unidade_codigo:'53',meta:100,context:{relatorio_inicio:body.inicio,relatorio_fim:body.fim,importado_em:null},summary:{eficiencia_mistura:{value:1,totalOrders:100,approvedOrders:1,rejectedOrders:99,unavailableOrders:0}},agrupamento:null,periodos:[]};}
    else if(url.pathname.endsWith('/diario')){const dates=['2026-12-01','2026-12-02','2026-12-03','2026-12-10'];payload=url.searchParams.has('linhas')?{contrato:'diario-fabrica-series-v1',periodos:dates,linhas:[{id:'indicador:transporte:ocupacao_carga',valores:Object.fromEntries(dates.map((d,i)=>[d,[90,95,100,1][i]]))}]}:{contrato:'diario-fabrica-v1',periodos:dates,linhas:[{codigo:'257',valores:Object.fromEntries(dates.map(d=>[d,1]))}]};}
    else if(url.pathname.endsWith('/paradas_producao_dias_atuais'))payload={esquema:'fabrica_racao',tabela:'paradas_producao_dias_atuais',pagina:1,tamanho:500,total:2,total_paginas:1,dados:[{empresa_codigo:'1',unidade_codigo:'53',data_referencia:'2026-12-01',minutos:10},{empresa_codigo:'1',unidade_codigo:'53',data_referencia:'2026-12-03',minutos:5}]};
    else return route.fulfill({status:404,body:'{}'});
    if(historyFixtures&&url.searchParams.has('mapa_calor')){
     const view=url.searchParams.get('mapa_calor'),keys=view==='semana'?['2026-11-30','2026-12-07']:view==='dia'?['2026-12-01','2026-12-02']:['2026-10-01','2026-11-01','2026-12-01'];
     const targets=view==='semana'?[[100000,103000],[70000,80000]]:view==='dia'?[[110000,65000],[80000,75000]]:[[null,90000,1340000/13],[null,70000,80000]];
     payload={...payload,periodos:keys.map((chave,i)=>({chave,rotulo:chave,setores:sectors.map(sector=>{const company=['pcp_10','pcp_111'].indexOf(sector.id);if(sector.id==='matrizes'){const std=view==='semana'?[72,83]:view==='dia'?[75,0]:[null,76,79];return {...sector,indicadores:sector.indicadores.map(m=>m.id==='producao_ovos'?{...m,meta:std[i]}:m)};}if(company<0)return sector;return {...sector,indicadores:sector.indicadores.map(m=>m.id!=='aves_media'?m:{...m,meta:targets[company][i],valor:targets[company][i]==null?null:100165,unidade:'aves/dia',decimais:0})};})}))};
    }
    if(url.searchParams.has('etapa')){
     const stage=url.searchParams.get('etapa');payload={...payload,etapa:stage,custos_fabrica_racao:stage==='fabrica'?payload.custos_fabrica_racao:[],periodos:stage==='fabrica'?[]:payload.periodos.map(p=>({...p,setores:p.setores.filter(s=>stage==='pcp'?s.id.startsWith('pcp_'):s.id===stage)}))};
    }
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(payload)});
   }
   return route.fulfill({status:404,body:''});
  });
  await page.goto('http://localhost/index.html');await page.locator('#heatLoading:not([hidden])').waitFor();assert.equal(await page.locator('#heatContent').isVisible(),false);assert.ok(releaseMain);
  await page.waitForFunction(()=>document.querySelector('#heatLoading img')?.naturalWidth>0);
  for(const theme of ['light','dark']){await page.setViewportSize({width:390,height:844});await page.emulateMedia({colorScheme:theme==='light'?'dark':'light'});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);await page.clock.runFor(1400);const image=await page.locator('#heatLoading img').evaluate(el=>{const r=el.getBoundingClientRect();return {scheme:getComputedStyle(el).colorScheme,left:r.left,right:r.right,center:r.top+r.height/2};});assert.equal(image.scheme,theme);assert.ok(image.left>=0&&image.right<=390);assert.ok(Math.abs(image.center-422)<30);await page.screenshot({path:path.join(root,'outputs/loading-mobile-'+theme+'.png')});}
  await page.setViewportSize({width:1800,height:1000});await page.emulateMedia({colorScheme:'light'});await page.evaluate(()=>document.documentElement.dataset.theme='light');
  releaseMain();await page.locator('[data-sector=fabrica_racao]').waitFor();await page.locator('#heatLoading[hidden]').waitFor({state:'attached'});assert.equal(await page.locator('#heatStatus').isVisible(),false);await page.locator('#apiFilterProgress:not(.hidden)').waitFor();assert.ok(releaseEfficiency);assert.match(await page.locator('[data-sector=pcp_10] [data-metric=eficiencia] .heat-situation').textContent(),/Carregando/);releaseEfficiency();await page.waitForFunction(()=>!document.querySelector('[data-sector=pcp_10] [data-metric=eficiencia] .heat-situation')?.textContent.includes('Carregando'));await page.waitForFunction(()=>document.querySelector('.heat-mixing .heat-value')?.textContent==='1,00%');
  await page.waitForFunction(()=>document.querySelector('[data-metric=factory_occupation] .heat-value')?.textContent==='95,00 %');
  assert.equal(await page.locator('[data-metric=factory_stops] .heat-value').textContent(),'5,0min/dia');
  assert.equal(await page.locator('[data-sector=matrizes] .heat-tile').count(),3);assert.equal(await page.locator('[data-sector=fabrica_racao] .heat-tile').count(),4);
  assert.equal(await page.locator('[data-sector=matrizes] [data-plant="5"]').count(),1);assert.equal(await page.locator('[data-sector=fabrica_racao] [data-plant="5"]').count(),0);
  assert.match(await page.locator('[data-sector=matrizes]>header h3').textContent(),/Matrizes, Incubatório e Fábrica de Ração Salomé/);assert.equal(await page.locator('[data-sector=fabrica_racao]>header h3').textContent(),'Fábrica de Ração Igaratinga');
  assert.equal(await page.locator('.heat-factory-metric .if-button').count(),0);
  assert.deepEqual(await page.locator('[data-sector=matrizes] .heat-sector-map').evaluate(el=>[...el.children].map(c=>c.dataset.metric||c.dataset.plant)),['producao_ovos','eclosao','5']);
  assert.deepEqual(await page.locator('[data-sector=fabrica_racao] .heat-sector-map').evaluate(el=>[...el.children].map(c=>c.dataset.metric||c.dataset.plant||c.querySelector('[data-metric]')?.dataset.metric)),['eficiencia_mistura','factory_stops','factory_occupation','3']);
  await page.locator('[data-metric=factory_occupation]').click();await page.locator('.factory-history-chart canvas').waitFor();
  const axis=await page.locator('.factory-history-chart').evaluate(el=>{const y=echarts.getInstanceByDom(el).getOption().yAxis[0];return {min:y.min({min:80,max:89}),max:y.max({min:80,max:89}),low:y.min({min:50,max:89})};});assert.ok(axis.min>0&&axis.min<80);assert.ok(axis.max>95&&axis.max<100);assert.ok(axis.low<50);
  await page.locator('.factory-history-actions button:not(.if-button)').click();

  await page.locator('[data-metric=factory_stops]').click();await page.locator('.factory-history-chart canvas').waitFor();assert.equal(await page.locator('.heat-history-dialog[open] .heat-history-scroll').count(),1);assert.equal(await page.locator('.heat-history-dialog[open]').evaluate(el=>echarts.getInstanceByDom(el.querySelector('.factory-history-chart')).getOption().dataZoom.some(z=>z.type==='slider')),false);const full=new URL(new URL(await page.locator('.factory-history-actions a').getAttribute('href'),'http://localhost/').searchParams.get('destino'));assert.equal(full.pathname,'/bi-fabrica-racao/diario-da-fabrica.html');assert.equal(full.searchParams.get('data_inicio'),'2026-12-01');assert.equal(full.searchParams.get('data_fim'),'2026-12-09');await page.locator('.factory-history-actions button:not(.if-button)').click();
  assert.equal(await page.locator('.heat-sector-stack--matrizes > [data-sector=matrizes]').count(),1);assert.equal(await page.locator('.heat-sector-stack--matrizes > [data-sector=fabrica_racao]').count(),1);assert.equal(await page.locator('#heatMap > [data-sector=logistica]').count(),1);
  const order=await page.locator('#heatMap > *').evaluateAll(nodes=>nodes.map(n=>n.dataset.sector||'matrizes-fabrica'));assert.deepEqual(order,['matrizes-fabrica','producao_frango','pcp_10','pcp_111','logistica']);
  historyFixtures=true;await page.reload();await page.locator('[data-sector=pcp_10] [data-metric=aves_media]').waitFor();
  for(const view of ['corrente','semana','dia']){
   if(view!=='corrente'){await page.locator('[data-mode='+view+']').click();await page.waitForFunction(key=>document.querySelector('#heatPeriod')?.value===key,view==='semana'?'2026-12-07':'2026-12-02');}
   for(const company of ['pcp_10','pcp_111']){
    await page.locator('[data-sector='+company+'] [data-metric=aves_media]').click();await page.locator('.heat-history-dialog[open]').waitFor();
    await page.waitForFunction(()=>{const c=echarts.getInstanceByDom(document.querySelector('#metricHistoryChart'));return c?.getOption().series.some(s=>s.name==='Meta');});
    const chart=await page.locator('#metricHistoryChart').evaluate(el=>{const s=echarts.getInstanceByDom(el).getOption().series;return {targets:s.find(s=>s.name==='Meta').data,connect:s.find(s=>s.name==='Meta').connectNulls,step:s.find(s=>s.name==='Meta').step,label:s.find(s=>s.name==='Meta').label.show,color:s.find(s=>s.name==='Meta').lineStyle.color,flat:s[0].markLine?.data||[]};});
    const expected=view==='corrente'?(company==='pcp_10'?[90000,1340000/13]:[70000,80000]):view==='semana'?(company==='pcp_10'?[100000,103000]:[70000,80000]):(company==='pcp_10'?[110000,65000]:[80000,75000]);
    assert.deepEqual(chart.targets.filter(v=>v!=null),expected);assert.equal(chart.connect,false);assert.equal(chart.step,false);assert.equal(chart.label,true);assert.equal(chart.color,'#ac8642');assert.deepEqual(chart.flat,[]);
    if(view==='corrente')assert.equal(chart.targets.at(-3),null);
    const destination=new URL(new URL(await page.locator('#metricIndicatorLink').getAttribute('href'),'http://localhost/').searchParams.get('destino'));assert.equal(destination.searchParams.get('indicador'),'aves_media');assert.equal(destination.searchParams.get('relatorio'),'g8');assert.equal(destination.searchParams.get('unidade'),company==='pcp_10'?'10':'111');
    await page.locator('#metricHistoryClose').click();
   }
   await page.locator('[data-sector=matrizes] [data-metric=producao_ovos]').click();
   await page.waitForFunction(()=>echarts.getInstanceByDom(document.getElementById('metricHistoryChart'))?.getOption().series.some(s=>s.name==='STD Produção de Ovos'));
   const eggs=await page.locator('#metricHistoryChart').evaluate(el=>{const o=echarts.getInstanceByDom(el).getOption(),s=o.series.find(s=>s.name==='STD Produção de Ovos');return {targets:s.data,flat:o.series[0].markLine.data,connect:s.connectNulls,legend:o.legend[0].data,tooltip:o.tooltip[0].valueFormatter(76)};});
   assert.deepEqual(eggs.targets.filter(v=>v!=null),view==='dia'?[75,0]:view==='semana'?[72,83]:[76,79]);
   assert.deepEqual(eggs.flat,[]);assert.equal(eggs.connect,false);assert.ok(eggs.legend.includes('STD Produção de Ovos'));assert.equal(eggs.tooltip,'76,00 %');
   if(view==='corrente'){assert.equal(eggs.targets.at(-3),null);await page.clock.runFor(500);await page.locator('.heat-history-dialog[open]').screenshot({path:path.join(root,'outputs/std-producao-periodo.png')});}
   await page.locator('#metricHistoryClose').click();
  }
  historyFixtures=false;await page.reload();await page.locator('[data-sector=fabrica_racao]').waitFor();
  for(const width of [1800,1440,1100,768,390]){
   await page.setViewportSize({width,height:1000});
   const result=await page.evaluate(()=>{
    const bounds=s=>document.querySelector(s).getBoundingClientRect(),m=bounds('[data-sector=matrizes]'),f=bounds('[data-sector=fabrica_racao]'),p=bounds('[data-sector=pcp_10]');
    const tiles=[...document.querySelectorAll('[data-sector=matrizes] .heat-tile')].map(t=>t.getBoundingClientRect());
    return {top:m.top,factoryTop:f.top,matricesBottom:m.bottom,factoryBottom:f.bottom,pcpBottom:p.bottom,sideBySide:tiles.every(t=>Math.abs(t.top-tiles[0].top)<1)&&tiles.every(t=>Math.abs(t.width-tiles[0].width)<1),overflow:document.documentElement.scrollWidth>innerWidth+1,details:[...document.querySelectorAll('.heat-sector-stack--matrizes .heat-tile')].flatMap(t=>[...t.children].filter(c=>c.getBoundingClientRect().bottom>t.getBoundingClientRect().bottom+1||c.getBoundingClientRect().right>t.getBoundingClientRect().right+1).map(c=>({tile:t.dataset.metric||t.dataset.plant,child:c.className,text:c.textContent,tileRect:JSON.stringify(t.getBoundingClientRect()),childRect:JSON.stringify(c.getBoundingClientRect())}))),clipped:[...document.querySelectorAll('.heat-sector-stack--matrizes .heat-tile')].some(t=>[...t.children].some(c=>c.getBoundingClientRect().bottom>t.getBoundingClientRect().bottom+1||c.getBoundingClientRect().right>t.getBoundingClientRect().right+1))};
   });
   assert.ok(result.factoryTop>result.matricesBottom,JSON.stringify({width,...result}));assert.equal(result.sideBySide,true);assert.equal(result.overflow,false);assert.equal(result.clipped,false,JSON.stringify({width,...result}));
   if(width>=1001)assert.ok(Math.abs(result.factoryBottom-result.pcpBottom)<2,JSON.stringify({width,...result}));
   if(width===1800){await page.locator('#heatMap').screenshot({path:path.join(root,'outputs/overview-matrizes-fabrica.png')});await page.locator('.heat-sector-stack--matrizes').screenshot({path:path.join(root,'outputs/overview-primeira-coluna.png')});}
  }
  await page.setViewportSize({width:1800,height:1000});withoutMatrices=true;await page.reload();await page.locator('[data-sector=fabrica_racao]').waitFor();assert.equal(await page.locator('#heatMap > [data-sector=fabrica_racao]').count(),1);assert.equal(await page.locator('#heatMap > [data-sector=logistica]').count(),1);
  failNext=true;await page.locator('#heatRefresh').click();await page.locator('#heatStatus.heat-failure').waitFor();await page.locator('#heatLoading[hidden]').waitFor({state:'attached'});assert.equal(await page.locator('#heatContent').isVisible(),false);
  assert.deepEqual(errors,[]);console.log('PASS: real dashboard render, matrices/factory first column, logistics independent, shared desktop height, responsive text, missing-matrices fallback; egg STD per month/week/day, zero and missing targets');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
