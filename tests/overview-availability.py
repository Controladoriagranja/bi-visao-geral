"""Browser regression: intercepted network, real API payload saved by backend test."""
import json,mimetypes,os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
ARTIFACTS=Path(os.environ.get('OVERVIEW_TEST_ARTIFACTS',r'C:\BI_Granja\Automacao\Visao_Geral_20261209'))
payload=json.loads((ARTIFACTS/'payload.json').read_text(encoding='utf-8'))
partial=json.loads((ARTIFACTS/'partial.json').read_text(encoding='utf-8'))
state={'mode':'ok'}
with sync_playwright() as p:
 browser=p.chromium.launch(channel='msedge',headless=True)
 page=browser.new_page(viewport={'width':1440,'height':1000})
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script("sessionStorage.setItem('granjabi_auth_token','synthetic-intercepted-only')")
 def route(r):
  u=urlsplit(r.request.url)
  if u.hostname=='localhost':
   file=ROOT/u.path.lstrip('/')
   if not file.is_file():r.fulfill(status=404,body='');return
   r.fulfill(status=200,content_type=mimetypes.guess_type(str(file))[0]or'application/octet-stream',body=file.read_bytes());return
  if u.hostname and u.hostname.endswith('workers.dev'):
   if 'mapa_calor=' in u.query:
    if state['mode'] in ('failure','denied'):
     r.fulfill(status=503 if state['mode']=='failure'else 403,json={'detail':'Serviço temporariamente indisponível.'});return
    r.fulfill(status=200,json=partial if state['mode']=='partial'else payload);return
   if 'eficiencia-abate' in u.path:
    r.fulfill(status=200,json={'ok':True,'contrato':'eficiencia-abate-v1','revisao_formulas':'eficiencia-capacidade-v3','dias':[]});return
   r.fulfill(status=503,json={'detail':'Interception: auxiliary data outside this regression'});return
  r.fulfill(status=404,body='')
 page.route('**/*',route)
 page.goto('http://localhost/visao-geral.html')
 page.locator('[data-sector=logistica]').wait_for(timeout=30000)
 assert page.locator('#heatContent').is_visible()
 assert not page.locator('#heatPeriodField').is_visible()
 assert page.locator('[data-sector=matrizes]').is_visible()
 assert page.locator('[data-sector=fabrica_racao]').is_visible()
 page.screenshot(path=str(ARTIFACTS/'overview-desktop.png'),full_page=True)
 state['mode']='partial';page.locator('#heatRefresh').click()
 page.wait_for_function("document.getElementById('heatStatus').textContent.includes('Indisponível no momento: Logística')")
 assert page.locator('[data-sector=pcp_10]').is_visible()
 assert page.locator('[data-sector=matrizes]').is_visible()
 state['mode']='failure';page.locator('#heatRefresh').click()
 page.wait_for_function("document.getElementById('heatStatus').textContent.includes('Mantida a última consulta confirmada')",timeout=20000)
 assert page.locator('[data-sector=pcp_10]').is_visible()
 state['mode']='denied';page.locator('#heatRefresh').click()
 page.wait_for_function("document.getElementById('heatStatus').textContent.includes('Acesso restrito')")
 assert not page.locator('#heatContent').is_visible()
 assert not errors,errors
 print('PASS: complete payload, isolated sector warning, retained data on temporary failure, access denied hides data, no JS errors')
 browser.close()
