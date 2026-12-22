// Respostas simuladas: seleção real, médias, carregamento por setor e abertura padrão.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/vchaves/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const metric=(id,value,target,unit='%',dec=2)=>({id,nome:id,valor:value,meta:target,unidade:unit,decimais:dec,cor:'verde',desvio:0,situacao:'Meta atingida',direcao:id==='ca'?'menor':'maior'});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-22T12:00:00-03:00')});await page.addInitScript(()=>sessionStorage.setItem('granjabi_auth_token','synthetic-only'));
  let hold=true,release,mixActive=0,maxMixActive=0,failPcp=false;const gate=new Promise(resolve=>release=()=>{hold=false;resolve();});
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='localhost'){
    const name=url.pathname.slice(1)||'index.html',file=path.join(root,name),type=name.endsWith('.html')?'text/html':name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':'application/octet-stream';
    return route.fulfill({status:fs.existsSync(file)?200:404,contentType:type,body:fs.existsSync(file)?fs.readFileSync(file):''});
   }
   if(!url.hostname.endsWith('workers.dev'))return route.fulfill({status:404,body:''});
   const get=k=>url.searchParams.get(k);let data;
   if(get('mapa_calor')){
    const stage=get('etapa')||'completa',year=get('ano'),month=Number(get('mes')),view=get('mapa_calor');
    if(hold&&stage!=='producao_frango')await gate;
    if(failPcp&&stage==='pcp')return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({detail:'Simulated PCP server error'})});
    const dates=view==='ano'?[year+'-01-01']:view==='mes'?[year+'-01-01',year+'-03-01']:view==='semana'?[year+'-11-30',year+'-12-07']:view==='dia'?[year+'-'+String(month).padStart(2,'0')+'-01',year+'-'+String(month).padStart(2,'0')+'-02']:[year+'-'+String(month).padStart(2,'0')+'-01'];
    data={ok:true,admin:true,visao:view,inicio:dates[0],fim:year==='2026'?'2026-12-21':year+'-12-31',atualizado_em:'2026-12-22T05:00:00-03:00',etapa:stage,custos_fabrica_racao:stage==='fabrica'?[{planta_codigo:'3',ano:2026,mes:10,custo_total_kg:1.75},{planta_codigo:'5',ano:2026,mes:10,custo_total_kg:1.54}]:[],periodos:stage==='fabrica'?[]:dates.map((chave,i)=>{
     const value=(view==='ano'?2.5:view==='dia'?(i+1)*10:view==='semana'?(i+1)*20:Number(chave.slice(5,7)))+(year==='2025'?3:0);
     const sectors=[{id:'producao_frango',nome:'Produção de Frango',indicadores:[metric('ca',value,2,'',3)]},{id:'pcp_10',nome:'PCP — Ave Nova',indicadores:[metric('aves_media',100000+value*1000,110000+value*1000,'aves/dia',0)]},{id:'pcp_111',nome:'PCP — Real Alimentos',indicadores:[metric('aves_media',70000+value*1000,80000+value*1000,'aves/dia',0)]},{id:'matrizes',nome:'Matrizes e Incubatório',indicadores:[metric('eclosao',80,85),metric('producao_ovos',60,65)]},{id:'logistica',nome:'Logística',indicadores:[metric('otif',95,95),metric('diarias',view==='ano'?24000:10000+Number(chave.slice(5,7))*1000,null,'R$',2)]}];
     return {chave,rotulo:chave,setores:sectors.filter(s=>stage==='completa'||stage==='pcp'?stage==='completa'||s.id.startsWith('pcp_'):s.id===stage)};
    })};
   }else if(url.pathname.includes('eficiencia-abate')){
    const start=get('inicio'),year=start.slice(0,4),dates=start.slice(5,7)==='01'?[year+'-01-01',year+'-03-01']:[start];data={ok:true,contrato:'eficiencia-abate-v1',revisao_formulas:'eficiencia-capacidade-v3',dias:dates.flatMap(data=>['10','111'].map(unidade=>({unidade,data,capacidade_nominal_aves:data.endsWith('-03-01')?900:100,aves_abatidas_liquidas:data.endsWith('-03-01')?450:90})))};
   }else if(route.request().method()==='POST'){
    mixActive++;maxMixActive=Math.max(maxMixActive,mixActive);await new Promise(resolve=>setTimeout(resolve,5));
    const body=route.request().postDataJSON(),year=body.inicio.slice(0,4),annual=body.inicio===year+'-01-01'&&body.fim>year+'-01-31',total=annual?(year==='2023'?0:1000):100,approved=annual?({'2023':0,'2024':50,'2025':80,'2026':91}[year]||0):Number(body.inicio.slice(5,7));data={contract:'eficiencia-mistura-resumo-v1',empresa_codigo:'1',unidade_codigo:'53',meta:100,context:{relatorio_inicio:body.inicio,relatorio_fim:body.fim,importado_em:null},summary:{eficiencia_mistura:{value:total?approved/total*100:null,totalOrders:total,approvedOrders:approved,rejectedOrders:total-approved,unavailableOrders:0}},agrupamento:null,periodos:[]};mixActive--;
   }else if(url.pathname.endsWith('/diario')){
    const date=get('ano')+'-'+String(get('mes')).padStart(2,'0')+'-01';data={contrato:get('linhas')?'diario-fabrica-series-v1':'diario-fabrica-v1',periodos:[date],linhas:[{id:'indicador:transporte:ocupacao_carga',valores:{[date]:80+Number(get('mes'))}}]};
   }else if(url.pathname.endsWith('/paradas_producao_dias_atuais')){
    const dados=['2025','2026'].flatMap(year=>Array.from({length:12},(_,i)=>({empresa_codigo:'1',unidade_codigo:'53',data_referencia:year+'-'+String(i+1).padStart(2,'0')+'-01',minutos:(i+1)*10})));data={esquema:'fabrica_racao',tabela:'paradas_producao_dias_atuais',pagina:1,tamanho:500,total:dados.length,total_paginas:1,dados};
   }else return route.fulfill({status:404,body:'{}'});
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  const settled=()=>page.waitForFunction(()=>document.getElementById('apiFilterProgress')?.classList.contains('hidden'));
  await page.goto('http://localhost/index.html');try{await page.locator('[data-sector=producao_frango]').waitFor({timeout:3000});}catch(e){console.error('DEBUG',errors,await page.locator('#heatStatus').textContent(),await page.locator('#heatMap').textContent());throw e;}await page.locator('#heatLoading[hidden]').waitFor({state:'attached'});
  assert.equal(await page.locator('[data-sector=pcp_10]').count(),1);assert.match(await page.locator('[data-sector=pcp_10] .heat-situation').first().textContent(),/Carregando/);assert.equal(await page.locator('#apiFilterProgress').isVisible(),true);release();await settled();
  assert.deepEqual(await page.locator('[data-mode]').evaluateAll(nodes=>nodes.map(n=>n.dataset.mode)),['dia','semana','corrente','ano']);assert.equal(await page.locator('[data-mode=corrente]').getAttribute('aria-pressed'),'true');
  for(const id of ['heatYear','heatMonth','heatPeriod'])assert.equal(await page.locator('#'+id).evaluate(el=>el.multiple),false);
  await page.locator('#heatMonth').selectOption('1',{force:true});await settled();
  await page.locator('#heatMonth + .heat-filter button').click();await page.locator('#heatMonth + .heat-filter label').filter({hasText:/^mar/}).locator('input').check();await page.locator('h1').click();await settled();
  assert.deepEqual(await page.locator('#heatMonth').evaluate(el=>[...el.selectedOptions].map(o=>o.value)),['3']);assert.equal(await page.locator('[data-sector=producao_frango] .heat-value').textContent(),'3,000');
  maxMixActive=0;await page.locator('[data-mode=ano]').click();await settled();assert.equal(await page.locator('[data-sector=producao_frango] .heat-value').textContent(),'2,500');
  await page.waitForFunction(()=>document.querySelector('.heat-mixing .heat-value')?.textContent==='9,10%');assert.match(await page.locator('[data-metric=diarias] .heat-value').textContent(),/24\.000,00/);
  assert.equal(await page.locator('[data-sector=pcp_10] [data-metric=eficiencia] .heat-value').textContent(),'54,00%');
  await page.locator('[data-sector=logistica] [data-metric=diarias]').click();await page.waitForFunction(()=>echarts.getInstanceByDom(document.getElementById('metricHistoryChart'))?.getOption().xAxis[0].data.length===4);assert.deepEqual(await page.locator('#metricHistoryChart').evaluate(el=>echarts.getInstanceByDom(el).getOption().xAxis[0].data),['2023','2024','2025','2026']);await page.locator('#metricHistoryClose').click();
  await page.locator('[data-metric=eficiencia_mistura]').click();await page.locator('.mix-history-chart canvas').waitFor();assert.deepEqual(await page.locator('.mix-history-chart').evaluate(el=>echarts.getInstanceByDom(el).getOption().xAxis[0].data),['2023','2024','2025','2026']);assert.deepEqual(await page.locator('.mix-history-chart').evaluate(el=>echarts.getInstanceByDom(el).getOption().series[0].data.map(p=>p.value)),[null,5,8,9.1]);await page.locator('.heat-history-dialog[open] header button').click();
  await page.locator('[data-metric=factory_occupation]').click();await page.locator('.factory-history-chart canvas').waitFor();assert.deepEqual(await page.locator('.factory-history-chart').evaluate(el=>echarts.getInstanceByDom(el).getOption().xAxis[0].data),['2023','2024','2025','2026']);await page.locator('.factory-history-actions button:not(.if-button)').click();
  failPcp=true;await page.locator('#heatRefresh').click();await settled();
  for(const id of ['pcp_10','pcp_111']){assert.equal(await page.locator('[data-sector='+id+']').count(),1);assert.match(await page.locator('[data-sector='+id+'] .heat-situation').first().textContent(),/indispon/);assert.equal(await page.locator('[data-sector='+id+'] .heat-tile.sem-dados').count(),6);assert.match(await page.locator('[data-sector='+id+'] .heat-tile').first().getAttribute('title'),/500/);}
  assert.equal(await page.locator('[data-sector=producao_frango] .heat-value').textContent(),'2,500');
  failPcp=false;await page.locator('#heatRefresh').click();await settled();assert.equal(await page.locator('[data-sector=pcp_10] [data-metric=aves_media] .heat-value').textContent(),'102.500aves/dia');
  await page.locator('#heatYear').selectOption('2025',{force:true});await settled();assert.equal(await page.locator('[data-sector=producao_frango] .heat-value').textContent(),'5,500');
  await page.locator('#heatYear').selectOption('2026',{force:true});await page.locator('[data-mode=semana]').click();await settled();await page.locator('#heatPeriod').selectOption('2026-12-07',{force:true});assert.equal(await page.locator('[data-sector=producao_frango] .heat-value').textContent(),'40,000');
  await page.locator('#heatMonth').selectOption('12',{force:true});await page.locator('[data-mode=dia]').click();await settled();await page.locator('#heatPeriod').selectOption('2026-12-02',{force:true});assert.equal(await page.locator('[data-sector=producao_frango] .heat-value').textContent(),'20,000');
  await page.reload();await settled();assert.equal(await page.locator('[data-mode=corrente]').getAttribute('aria-pressed'),'true');assert.deepEqual(await page.locator('#heatMonth').evaluate(el=>[...el.selectedOptions].map(o=>o.value)),['12']);
  assert.deepEqual(errors,[]);console.log('PASS: first sector before the rest, ordered modes/default entry, single-choice filters, annual raw formulas and year-by-year histories and no persisted selections.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
