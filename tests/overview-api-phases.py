"""API 25: compatibilidade e isolamento das etapas, sem conexão ao banco."""
import importlib.util
from pathlib import Path
import sys
import types
import unittest
from datetime import date, datetime, timezone
from contextlib import contextmanager
from psycopg import sql
from urllib.parse import parse_qs
class HTTPException(Exception):
    def __init__(self,status_code,detail):self.status_code=status_code;self.detail=detail
class QueryParams(dict):
    def getlist(self,key):return self.all.get(key,[])
class Request:
    def __init__(self,scope):
        pairs=parse_qs(scope['query_string'].decode());self.query_params=QueryParams({k:v[0] for k,v in pairs.items()});self.query_params.all=pairs

ROOT=Path(__file__).resolve().parents[1]
calls=[]
queries=[]
def stub(name, **values):
    module=types.ModuleType(name)
    module.__dict__.update(values)
    sys.modules[name]=module
    return module
stub('fastapi',HTTPException=HTTPException)
stub('comercial_acesso',identity=lambda request:{'isAdmin':True})
package=stub('phases_test');package.__path__=[str(ROOT/'backend/bi_generic')]
stub('phases_test.registry',BI_REGISTRY={'zootecnico':{'metrics':{k:{} for k in ['ca','mortalidade','peso_medio','idade','gmd']}}})
stub('phases_test.sql_utils',condicoes=lambda *a,**k:([],[]),where_sql=lambda p:sql.SQL(''),metrica_expr=lambda cfg:sql.SQL('1'))
stub('phases_test.mortalidade_exclusoes',mortality_source=lambda *a,**k:sql.Identifier('source'))
def sector(name,id):
    def load(*args):
        calls.append(name)
        return {date(2026,12,1):[{'id':id,'indicadores':[]}]},None
    return load
stub('phases_test.mapa_calor_pcp',pcp_sectors=sector('pcp','pcp_10'))
stub('phases_test.mapa_calor_matrizes',matrizes_sectors=sector('matrizes','matrizes'))
stub('phases_test.mapa_calor_logistica',logistica_sectors=sector('logistica','logistica'))
def costs(*args):
    calls.append('fabrica')
    return [{'planta_codigo':'3','custo_total_kg':1.75}],None
stub('phases_test.mapa_calor_fabrica',custos_fabrica=costs)
spec=importlib.util.spec_from_file_location('phases_test.mapa_calor',ROOT/'backend/bi_generic/mapa_calor.py')
module=importlib.util.module_from_spec(spec);sys.modules[spec.name]=module;spec.loader.exec_module(module)
class FixedDateTime(datetime):
    @classmethod
    def now(cls,tz=None):return datetime(2026,12,22,12,tzinfo=timezone.utc)
module.datetime=FixedDateTime
class Connection:
    def execute(self,*args):calls.append('producao_frango');queries.append(args[0].as_string());return self
    def fetchall(self):return [{'periodo':date(2026,1,1) if "'year'" in queries[-1] else date(2026,12,1),'lotes':1,'atualizado_em':None,'ca':1.7,'mortalidade':4,'peso_medio':3,'idade':44,'gmd':66}]
@contextmanager
def banco():yield Connection()
class Phases(unittest.TestCase):
    def setUp(self):calls.clear();module._CACHE.clear()
    def get(self,stage=None,mode='corrente'):
        query='mapa_calor='+mode+'&ano=2026&mes=12'+('&etapa='+stage if stage else '')
        return module.heatmap_response('zootecnico',Request({'type':'http','query_string':query.encode()}),banco)
    def test_each_stage_isolated(self):
        for stage in ['producao_frango','pcp','matrizes','logistica','fabrica']:
            calls.clear();answer=self.get(stage);self.assertEqual(calls,[stage]);self.assertEqual(answer['etapa'],stage)
            expected='pcp_10' if stage=='pcp' else stage
            self.assertTrue(all(s['id']==expected for p in answer['periodos'] for s in p['setores']))
            self.assertEqual(answer['fim'],'2026-12-21')
    def test_legacy_complete_and_separate_caches(self):
        self.get('pcp');calls.clear();answer=self.get();self.assertEqual(set(calls),{'producao_frango','pcp','matrizes','logistica','fabrica'})
        self.assertEqual(len(answer['periodos'][0]['setores']),4)
        calls.clear();self.get('pcp');self.assertEqual(calls,[])
    def test_annual_uses_year_in_sql_and_keeps_cutoff(self):
        answer=self.get('producao_frango','ano')
        self.assertEqual(answer['inicio'],'2026-01-01')
        self.assertEqual(answer['fim'],'2026-12-21')
        self.assertEqual(answer['periodos'][0]['chave'],'2026-01-01')
        self.assertEqual(answer['periodos'][0]['rotulo'],'2026')
        self.assertIn("date_trunc('year'",queries[-1])
    def test_invalid_phase(self):
        with self.assertRaises(HTTPException) as error:self.get('unknown')
        self.assertEqual(error.exception.status_code,422)
if __name__=='__main__':unittest.main()
