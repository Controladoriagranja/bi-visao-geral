"""Conferir a instalação do PCP no MESMO ambiente da API; não acessa o banco."""
import argparse
import hashlib
import importlib
import inspect
import json
from pathlib import Path
import sys
import traceback

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pasta-api',required=True,help='Pasta da API efetivamente usada pelo serviço')
    args=parser.parse_args()
    folder=Path(args.pasta_api).resolve()
    sys.path.insert(0,str(folder))
    result={'pasta_informada':str(folder),'python':sys.executable,'consulta_banco':False}
    try:
        core=importlib.import_module('pcp_comparativo')
        adapter=importlib.import_module('bi_generic.mapa_calor_pcp')
        for label,module in [('calculador',core),('adaptador',adapter)]:
            file=Path(module.__file__).resolve()
            result[label]={'arquivo':str(file),'sha256':hashlib.sha256(file.read_bytes()).hexdigest()}
        result['assinatura_calcular_cirurgico']=str(inspect.signature(core.calcular_cirurgico))
        result['normalizacao_decimal_presente']=hasattr(adapter,'_cirurgico_rows')
        result['mesma_funcao_no_adaptador']=adapter.calcular_cirurgico is core.calcular_cirurgico
        result['sys_path']=list(sys.path)
        baseline=core.calcular_cirurgico([],[],[],[])
        answer=core.calcular_cirurgico([],[],[],[],agrupar_ano=True)
        result['contrato_mensal_preservado']={k:v for k,v in answer.items() if k!='anual'}==baseline
        result['agrupamento_anual_presente']='anual' in answer
        print(json.dumps(result,ensure_ascii=False,indent=2))
        return 0 if result['normalizacao_decimal_presente'] and result['agrupamento_anual_presente'] and result['mesma_funcao_no_adaptador'] and result['contrato_mensal_preservado'] else 1
    except Exception:
        print(json.dumps(result,ensure_ascii=False,indent=2))
        traceback.print_exc()
        return 1

if __name__=='__main__':
    raise SystemExit(main())
