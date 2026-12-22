"""Dados simulados: fórmula anual real versus média simples de meses."""
import ast
from collections import defaultdict
from datetime import date
import importlib.util
from pathlib import Path
import unittest
from zipfile import ZipFile

ROOT=Path(__file__).resolve().parents[1]
def load_function(source):
    tree=ast.parse(source)
    function=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='calcular_cirurgico')
    env={'defaultdict':defaultdict,'cadastro_codigos':lambda *a,**k:{},'texto':lambda v:str(v or '').upper(),'codigo':lambda v:int(v) if v is not None else None,'empresa':lambda v:v,'limite_dados':lambda:date(2026,12,21),'key':lambda d:d.strftime('%Y-%W'),'META':{'regras':[],'pmfob_produtos':[],'cirurgico_indicadores':[]}}
    exec(compile(ast.Module(body=[function],type_ignores=[]),'calcular_cirurgico','exec'),env)
    return env['calcular_cirurgico']
def module(name):
    spec=importlib.util.spec_from_file_location(name,ROOT/'backend/bi_generic'/name)
    loaded=importlib.util.module_from_spec(spec);spec.loader.exec_module(loaded);return loaded

class Annual(unittest.TestCase):
    def setUp(self):
        self.rows=[]
        for day,weight,production in [(date(2026,1,2),100,90),(date(2026,2,2),1000,500)]:
            for section,description,quantity in [('Abate - Total','Cabeças',10),('Recepção de Aves Vivas','Peso Vivo(-D+A)',weight),('Recepção de Aves Vivas','Mortos Transporte (Kg)',0),('Resumo da Produção','BASE PARA RENDIMENTO (KG)',production)]:
                self.rows.append({'data':day,'empresa':'Real Alimentos','secao':section,'descricao':description,'quantidade':quantity,'codigo':None})
        self.calculate=load_function((ROOT/'backend/pcp_comparativo.py').read_text(encoding='utf-8'))
    def test_pcp_ratio_of_raw_sums_not_monthly_mean(self):
        answer=self.calculate(self.rows,[],[],[],agrupar_ano=True)
        value=answer['anual'][0]['valores']['111'][13]
        mean=sum(m['valores']['111'][13] for m in answer['mensal'])/2
        self.assertAlmostEqual(value,590/1100)
        self.assertAlmostEqual(mean,.7)
        self.assertNotAlmostEqual(value,mean)
    def test_existing_calendar_output_unchanged(self):
        with ZipFile(r'C:\Users\vchaves\Downloads\api_zootecnico(25).zip') as z:
            old=load_function(z.read('api_zootecnico/pcp_comparativo.py').decode().replace('\r\r\n','\n'))
        self.assertEqual(old(self.rows,[],[],[]),self.calculate(self.rows,[],[],[]))
    def test_matrix_annual_weights_and_ratio(self):
        source=module('mapa_calor_matrizes.py')
        rows=[{'rate':100,'weight':1,'num':1},{'rate':0,'weight':9,'num':0}]
        self.assertEqual(source.weighted(rows,'rate','weight'),10)
        self.assertEqual(source.ratio(rows,'num','weight'),10)
        self.assertEqual(source.period(date(2026,2,2),'ano'),date(2026,1,1))
    def test_annual_birds_target_uses_full_year_days(self):
        source=module('mapa_calor_meta_aves.py')
        heads=[{'data':date(2026,m,2),'empresa':'Real Alimentos','descricao':'Cabeças','secao':'Abate - Total','quantidade':100} for m in (1,2)]
        targets={('2026-01-01','PROD_RA_SEX'):100,('2026-02-01','PROD_RA_SEG'):200}
        value=source.meta_media_calendario('111',date(2026,1,1),'ano',date(2026,1,1),date(2026,12,21),heads,[],targets)
        self.assertEqual(value['dias_produzidos'],2)
        self.assertEqual(value['meta_total'],300)
        self.assertEqual(value['meta_media'],150)

if __name__=='__main__':unittest.main()
