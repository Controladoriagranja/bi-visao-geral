"""GETs de validação com a autenticação existente; não instala nem altera dados."""
import argparse
import base64
from getpass import getpass
import json
from pathlib import Path
import urllib.error
import urllib.parse
import urllib.request


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base-url',required=True)
    parser.add_argument('--ano',type=int,default=2026)
    parser.add_argument('--mes',type=int,default=12)
    parser.add_argument('--auth',choices=['basic','bearer','none'],default='basic')
    parser.add_argument('--usuario')
    parser.add_argument('--saida',required=True,help='Pasta local para respostas, sem cabeçalhos de autenticação')
    args=parser.parse_args()
    url=urllib.parse.urlparse(args.base_url)
    if url.scheme not in ('http','https') or url.username or url.password or url.query or url.fragment:
        parser.error('Use a URL base existente, sem credenciais, query ou fragmento.')
    if not 1<=args.mes<=12:parser.error('Mês inválido.')
    headers={'Accept':'application/json'}
    if args.auth=='basic':
        user=args.usuario or input('Usuário já autorizado na API: ')
        password=getpass('Senha existente (não será salva): ')
        headers['Authorization']='Basic '+base64.b64encode((user+':'+password).encode()).decode()
    elif args.auth=='bearer':headers['Authorization']='Bearer '+getpass('Token da sessão existente (não será salvo): ')
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*a,**k):return None
    opener=urllib.request.build_opener(NoRedirect())
    cases=[('mapa_mensal','/api/bi/zootecnico/resumo',{'mapa_calor':'corrente','ano':args.ano,'mes':args.mes,'etapa':'pcp'}),
           ('mapa_anual','/api/bi/zootecnico/resumo',{'mapa_calor':'ano','ano':args.ano,'mes':1,'etapa':'pcp'}),
           ('comparativo_mensal','/api/pcp/comparativo/cirurgico-geral',{'ano':args.ano,'mes':args.mes})]
    output=Path(args.saida).resolve();output.mkdir(parents=True,exist_ok=True)
    failed=False
    for label,path,params in cases:
        request=urllib.request.Request(args.base_url.rstrip('/')+path+'?'+urllib.parse.urlencode(params),headers=headers)
        try:
            with opener.open(request) as response:status=response.status;raw=response.read()
        except urllib.error.HTTPError as error:status=error.code;raw=error.read()
        except urllib.error.URLError as error:
            print(label+': falha de conexão: '+str(error.reason));failed=True;continue
        (output/(label+'.json')).write_bytes(raw)
        print(label+': HTTP '+str(status))
        if status!=200:failed=True;continue
        try:
            body=json.loads(raw)
            if label.startswith('mapa_'):
                sectors={sector.get('id') for period in body.get('periodos',[]) for sector in period.get('setores',[])}
                confirmed={'pcp_10','pcp_111'}.issubset(sectors)
                print('  Quadros PCP presentes: '+str(confirmed))
                if not confirmed:failed=True
            elif not isinstance(body,dict):failed=True
        except (ValueError,TypeError):print('  Resposta JSON inválida.');failed=True
    print('Respostas locais: '+str(output))
    print('Nenhuma credencial foi salva; nenhuma requisição de escrita foi feita.')
    return 1 if failed else 0

if __name__=='__main__':raise SystemExit(main())
