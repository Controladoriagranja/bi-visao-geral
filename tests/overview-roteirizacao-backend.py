"""Valida a métrica nova com a função de cores original da API 15, sem banco real."""
import ast
from decimal import Decimal
import importlib.util
from pathlib import Path
import unittest
from zipfile import ZipFile

ROOT=Path(__file__).resolve().parents[1]
BASE=Path.home()/'Downloads/api_zootecnico(15).zip'
with ZipFile(BASE) as archive:
    source=archive.read('api_zootecnico/bi_generic/mapa_calor.py').decode('utf-8-sig')
tree=ast.parse(source)
function=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='grade')
namespace={'Decimal':Decimal}
exec(compile(ast.Module(body=[function],type_ignores=[]),'<original grade>','exec'),namespace)
grade=namespace['grade']
spec=importlib.util.spec_from_file_location('route_deviations',ROOT/'backend/bi_generic/mapa_calor_complemento.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)


class Tests(unittest.TestCase):
    def test_colors_target_and_direction(self):
        for count,total,color in [(0,100,'verde'),(10,100,'verde'),(50,100,'verde'),
                                  (505,1000,'amarelo'),(5051,10000,'laranja'),
                                  (5149,10000,'laranja'),(515,1000,'vermelho'),(100,100,'vermelho')]:
            with self.subTest(count=count,total=total):
                result=module.metrica_complemento({'total_ocs':total,'ocs_com_complemento':count},grade)
                self.assertEqual(result['nome'],'Desvios de Roteirização')
                self.assertEqual(result['meta'],50)
                self.assertEqual(result['cor'],color)
                self.assertEqual(result['direcao'],'menor')
                self.assertAlmostEqual(result['valor'],count/total*100)
                self.assertAlmostEqual(result['desvio'],(count/total*100-50)/50*100)

    def test_no_ocs_is_unavailable(self):
        result=module.metrica_complemento(None,grade)
        self.assertIsNone(result['valor']);self.assertIsNone(result['desvio'])
        self.assertEqual(result['cor'],'sem-dados')
        self.assertEqual(result['situacao'],'Sem OCs no período')


unittest.main()
