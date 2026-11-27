from pathlib import Path
import shutil
ROOT=Path(__file__).resolve().parents[1]
target=ROOT/'_site'
if target.exists() and any(target.iterdir()):raise SystemExit('Destino _site precisa estar vazio; nada foi apagado.')
target.mkdir(exist_ok=True)
for name in ['index.html','visao-geral.html','mapa-calor.html','indicador.html','incorporar-visao-geral.html','.nojekyll']:
 shutil.copyfile(ROOT/name,target/name)
shutil.copytree(ROOT/'assets',target/'assets')
print('Site estático preparado em _site, sem conectar à API.')
