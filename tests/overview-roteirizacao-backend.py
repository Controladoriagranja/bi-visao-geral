"""Valida direção da meta e distância em pontos percentuais, sem banco real."""
import importlib.util
from pathlib import Path
import unittest

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('route_deviations',ROOT/'backend/bi_generic/mapa_calor_complemento.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)


class Tests(unittest.TestCase):
    def test_colors_target_and_direction(self):
        for count,total,color in [(0,100,'vermelho'),(10,100,'vermelho'),(50,100,'verde'),
                                  (49,100,'amarelo'),(4899,10000,'laranja'),
                                  (4749,10000,'laranja'),(47,100,'vermelho'),(100,100,'verde')]:
            with self.subTest(count=count,total=total):
                result=module.metrica_complemento({'total_ocs':total,'ocs_com_complemento':count})
                self.assertEqual(result['nome'],'Desvios de Roteirização')
                self.assertEqual(result['meta'],50)
                self.assertEqual(result['desvio_unidade'],'p.p.')
                self.assertEqual(result['cor'],color)
                self.assertEqual(result['direcao'],'maior')
                self.assertAlmostEqual(result['valor'],count/total*100)
                self.assertAlmostEqual(result['desvio'],count/total*100-50)

    def test_no_ocs_is_unavailable(self):
        result=module.metrica_complemento(None)
        self.assertIsNone(result['valor']);self.assertIsNone(result['desvio'])
        self.assertEqual(result['cor'],'sem-dados')
        self.assertEqual(result['situacao'],'Sem OCs no período')


unittest.main()
