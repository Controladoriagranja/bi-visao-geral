/* Integração da página real no Chrome; somente respostas simuladas. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/vchaves/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage(),errors=[],calls=[];let costsCalls=0,hold=false,release;
  await page.clock.install({time:new Date('2026-12-23T12:00:00-03:00')});
  await page.addInitScript(()=>sessionStorage.setItem('granjabi_auth_token','synthetic-only'));
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='localhost'){
    const file=path.join(root,u.pathname.slice(1)||'index.html');
    try{return route.fulfill({body:fs.readFileSync(file),contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream'});}catch{return route.fulfill({status:404});}
   }
   let data={};
   if(u.pathname.endsWith('/custo_producao_mensal')){
    costsCalls++;if(hold)await new Promise(resolve=>release=resolve);
    const dados=[['3',1,100,100],['3',2,900,1800],['5',1,200,300],['5',3,800,1600]].map(([planta_codigo,mes,producao_kg,materia_prima])=>({planta_codigo,ano:2026,mes,producao_kg,materia_prima,gastos_operacionais:0,frete:0,chave_hash:`1/${planta_codigo}/2026/${mes}`}));
    data={esquema:'fabrica_racao',tabela:'custo_producao_mensal',pagina:1,tamanho:500,total:dados.length,total_paginas:1,dados};
   }else if(u.searchParams.has('mapa_calor')){
    const mode=u.searchParams.get('mapa_calor'),stage=u.searchParams.get('etapa');calls.push([mode,stage]);
    data={ok:true,admin:true,inicio:mode==='ano'?'2026-01-01':'2026-12-01',fim:'2026-12-22',periodos:stage==='fabrica'?[]:[{chave:mode==='ano'?'2026-01-01':'2026-12-01',rotulo:mode==='ano'?'2026':'12/2026',setores:[{id:'matrizes',nome:'Matrizes',indicadores:[{id:'eclosao',nome:'% Eclosão',valor:80,meta:85,cor:'vermelho',decimais:2,unidade:'%'}]}]}],custos_fabrica_racao:stage==='fabrica'?[{planta_codigo:'3',ano:2026,mes:10,custo_total_kg:1.75},{planta_codigo:'5',ano:2026,mes:10,custo_total_kg:1.54}]:[]};
   }
   return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  const value=code=>page.locator(`[data-plant="${code}"] .heat-value`);
  await page.goto('http://localhost/index.html');
  await page.waitForFunction(()=>document.querySelector('[data-plant="3"] .heat-value')?.textContent.includes('1,75'));
  assert.equal(costsCalls,0);hold=true;
  await page.locator('[data-mode=ano]').click();
  await page.waitForFunction(()=>document.querySelector('[data-plant="3"] .heat-target')?.textContent.includes('Carregando'));
  assert.equal((await value('3').textContent()).includes('1,75'),false);
  assert.ok(release);hold=false;release();
  await page.waitForFunction(()=>document.querySelector('[data-plant="3"] .heat-value')?.textContent.includes('1,90'));
  assert.match(await value('5').textContent(),/1,90/);assert.equal(costsCalls,1);
  assert.match(await page.locator('[data-plant="3"] .heat-target').textContent(),/2026.*02\/2026/);
  assert.match(await page.locator('[data-plant="5"] .heat-target').textContent(),/2026.*03\/2026/);
  const link=new URL(await page.locator('[data-plant="3"]').getAttribute('href'),'http://localhost');
  const destination=new URL(link.searchParams.get('destino'));assert.equal(destination.searchParams.get('ano'),'2026');assert.equal(destination.searchParams.has('mes'),false);assert.match(link.searchParams.get('retorno'),/visao=ano/);
  assert.equal(calls.some(([mode,stage])=>mode==='ano'&&stage==='fabrica'),false);
  await page.locator('#heatRefresh').click();await page.waitForFunction(()=>document.querySelector('[data-plant="3"] .heat-value')?.textContent.includes('1,90'));assert.equal(costsCalls,2);
  await page.locator('[data-mode=corrente]').click();await page.waitForFunction(()=>document.querySelector('[data-plant="3"] .heat-value')?.textContent.includes('1,75'));assert.equal(costsCalls,2);
  assert.deepEqual(errors,[]);
  console.log('PASS: mensal preservado; anual ponderado nas duas fábricas, carregamento progressivo sem valor antigo, referência, navegação/retorno e Atualizar, sem nova API.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
