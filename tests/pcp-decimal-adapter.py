"""Teste local do adaptador completo com Decimal, sem PostgreSQL de produção."""
import ast
from collections import defaultdict
from contextlib import contextmanager
from copy import deepcopy
from datetime import date, datetime, timezone
from decimal import Decimal
import importlib.util
from pathlib import Path
import sys
import types
import unittest
import json
import math
import re
from datetime import time
from zipfile import ZipFile

ROOT=Path(__file__).resolve().parents[1]
def calculator(source):
    function=next(n for n in ast.parse(source).body if isinstance(n,ast.FunctionDef) and n.name=='calcular_cirurgico')
    env={'defaultdict':defaultdict,'cadastro_codigos':lambda *a,**k:{},'texto':lambda v:str(v or '').upper(),'codigo':lambda v:int(v) if v is not None else None,'empresa':lambda v:v,'limite_dados':lambda:date(2026,12,21),'key':lambda d:d.strftime('%Y-%W'),'META':{'regras':[],'pmfob_produtos':[],'cirurgico_indicadores':[]}}
    exec(compile(ast.Module(body=[function],type_ignores=[]),'official_calculator','exec'),env)
    return env['calcular_cirurgico']

class DecimalAdapter(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with ZipFile(r'C:\Users\vchaves\Downloads\api_zootecnico(1).zip') as z:
            cls.official=staticmethod(calculator(z.read('api_zootecnico/pcp_comparativo.py').decode().replace('\r\r\n','\n')))
        package=types.ModuleType('pcp_decimal_test');package.__path__=[str(ROOT/'backend/bi_generic')];sys.modules[package.__name__]=package
        core=types.ModuleType('pcp_comparativo');core.calcular_cirurgico=cls.official;core.MOVIMENTOS_DISTINTOS='MOVES_TEST';core.limite_dados=lambda:date(2026,12,21)
        core.calcular_eficiencia=lambda *a,**k:{'dias':[{'data':d,'unidade':unit,'cabecas':100.,'tempo_real_horas':2.} for d in [date(2026,1,2),date(2026,2,2)] for unit in ['10','111']]}
        sys.modules['pcp_comparativo']=core
        spec=importlib.util.spec_from_file_location('pcp_decimal_test.mapa_calor_pcp',ROOT/'backend/bi_generic/mapa_calor_pcp.py')
        cls.adapter=importlib.util.module_from_spec(spec);spec.loader.exec_module(cls.adapter)

    def setUp(self):
        self.daily=[];self.shifts=[]
        for d,weight,production in [(date(2026,1,2),100,90),(date(2026,2,2),1000,500)]:
            for section,description,value in [('Abate - Total','Cabeças',100),('Recepção de Aves Vivas','Peso Vivo(-D+A)',weight),('Recepção de Aves Vivas','Mortos Transporte (Kg)',0),('Resumo da Produção','BASE PARA RENDIMENTO (KG)',production)]:
                row={'data':d,'empresa':'Real Alimentos','secao':section,'descricao':description,'quantidade':Decimal(value),'codigo':None}
                self.daily.append(row);self.shifts.append({**row,'empresa':'Ave Nova','turno_codigo':'1'})

    def test_original_fails_and_normalization_matches_float_reference(self):
        with self.assertRaisesRegex(TypeError,'float.*Decimal'):
            self.official(self.daily,self.shifts,[],[],agrupar_ano=True)
        normalized=lambda rows:self.adapter._cirurgico_rows(rows,'quantidade')
        actual=self.official(normalized(self.daily),normalized(self.shifts),[],[],agrupar_ano=True)
        expected=self.official([{**r,'quantidade':float(r['quantidade'])} for r in self.daily],[{**r,'quantidade':float(r['quantidade'])} for r in self.shifts],[],[],agrupar_ano=True)
        self.assertEqual(actual,expected)
        for unit in ['10','111']:
            self.assertAlmostEqual(actual['anual'][0]['valores'][unit][13],590/1100)

    def test_none_zero_moves_and_inputs_preserved(self):
        rows=[{'peso_liquido_mov':None},{'peso_liquido_mov':Decimal('0')},{'peso_liquido_mov':Decimal('12.5')}];before=deepcopy(rows)
        fixed=self.adapter._cirurgico_rows(rows,'peso_liquido_mov')
        self.assertEqual(fixed,[{'peso_liquido_mov':None},{'peso_liquido_mov':0.0},{'peso_liquido_mov':12.5}]);self.assertEqual(rows,before)
        self.assertIsInstance(rows[1]['peso_liquido_mov'],Decimal)

    def test_official_efficiency_and_classification_without_stubs(self):
        archive=Path(r'C:\Users\vchaves\Documents\GitHub\portal-bi-granjabrasilia\integrations\zootecnico\carga-local\correcao-anual-pcp-20261222\api_zootecnico_corrigida.zip')
        with ZipFile(archive) as z:
            source=z.read('api_zootecnico/pcp_comparativo.py').decode().replace('\r\r\n','\n')
            tree=ast.parse(source)
            metadata=json.loads(z.read('api_zootecnico/pcp_classificacao.json').decode('utf-8-sig'))
            mix=next(ast.literal_eval(node.value) for node in tree.body if isinstance(node,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='MIX_FAMILIAS' for t in node.targets))
            capacity={};exec(compile(z.read('api_zootecnico/pcp_eficiencia_capacidade.py').decode().replace('\r\r\n','\n'),'official_capacity','exec'),capacity)
        names={'empresa','texto','codigo','semana','key','numeros','selecionados','horario_tara','cadastro_codigos','calcular_cirurgico','calcular_eficiencia'}
        env={'EMPRESAS':{'10':'Ave Nova','111':'Real Alimentos'},'META':metadata,'MIX_FAMILIAS':mix,'TRANSLATION':str.maketrans('ÁÀÂÃÉÊÍÓÔÕÚÜÇ','AAAAEEIOOOUUC'),'defaultdict':defaultdict,'date':date,'datetime':datetime,'re':re,'math':math,'limite_dados':lambda:date(2026,12,21),'HTTPException':Exception,'aplicar_formula_capacidade':capacity['aplicar_formula_capacidade']}
        functions=[node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name in names]
        exec(compile(ast.Module(body=functions,type_ignores=[]),'official_functions','exec'),env)
        official=env['calcular_cirurgico'](self.adapter._cirurgico_rows(self.daily,'quantidade'),self.adapter._cirurgico_rows(self.shifts,'quantidade'),[],[],agrupar_ano=True)
        self.assertAlmostEqual(official['anual'][0]['valores']['111'][13],590/1100)
        heads=[{'data':date(2026,1,2),'empresa':name,'secao':'Abate - Total','descricao':description,'quantidade':Decimal(value)} for name in ['Ave Nova','Real Alimentos'] for description,value in [('Cabeças',100),('Mortos Transporte (Cab)',0)]]
        weighings=[{'data_abate':date(2026,1,2),'empresa':name,'dt_tara':date(2026,1,2),'hr_tara':time(18),'pesagem':Decimal(1)} for name in ['Ave Nova','Real Alimentos']]
        efficiency=env['calcular_eficiencia'](heads,weighings,date(2026,1,1),date(2026,12,21))
        self.assertEqual(len(efficiency['dias']),2)
        self.assertTrue(all(r['capacidade_nominal_aves']>0 for r in efficiency['dias']))

    def test_adapter_returns_both_annual_panels_with_weighted_yield(self):
        daily,shifts=self.daily,self.shifts;before=deepcopy((daily,shifts))
        class Connection:
            def execute(self,query,args=None):
                self.query=query
                if query=='MOVES_TEST':self.rows=[]
                elif 'sum(quantidade) quantidade' in query:self.rows=shifts if 'turnos' in query else daily
                elif 'max(quantidade) quantidade' in query:self.rows=shifts if 'turnos' in query else daily
                elif 'SELECT referencia_mes' in query:self.rows=[{'referencia_mes':date(2026,m,1),'indicador_codigo':code,'valor_meta':Decimal(50000)} for m in [1,2] for suffix in ['SEG','TER','QUA','QUI','SEX','SAB'] for code in ['PROD_AN_T1_'+suffix,'PROD_AN_T2_'+suffix,'PROD_RA_'+suffix]]
                elif 'paradas_producao_cargas' in query:self.rows=[{'unidade':unit,'turno_filtro':'todos','inicio':date(2026,1,1),'fim':date(2026,12,31)} for unit in ['10','111']]
                else:self.rows=[]
                return self
            def fetchall(self):return self.rows
            def fetchone(self):return {'ultima':datetime(2026,12,22,tzinfo=timezone.utc)}
        @contextmanager
        def banco():yield Connection()
        grade=lambda value,target,lower=False:{'valor':float(value) if value is not None else None,'cor':'verde' if value is not None else 'sem-dados','desvio':None,'situacao':'Teste'}
        answer,_=self.adapter.pcp_sectors(banco,date(2026,1,1),date(2026,12,21),'ano',grade)
        panels={panel['id']:panel for panel in answer[date(2026,1,1)]}
        for unit in ['pcp_10','pcp_111']:
            result=next(m for m in panels[unit]['indicadores'] if m['id']=='rendimento')
            self.assertAlmostEqual(result['valor'],590/1100*100)
        self.assertEqual((daily,shifts),before);self.assertIsInstance(daily[0]['quantidade'],Decimal)

if __name__=='__main__':unittest.main()
