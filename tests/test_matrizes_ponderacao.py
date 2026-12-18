"""Regression for real and STD female-weighted egg production, no database writes."""
import importlib.util
import unittest
from contextlib import contextmanager
from datetime import date
from decimal import Decimal
from pathlib import Path

spec=importlib.util.spec_from_file_location('matrizes_ponderadas',Path(__file__).resolve().parents[1]/'backend/bi_generic/mapa_calor_matrizes.py')
M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)

class WeightedEggProduction(unittest.TestCase):
    def test_same_formula_in_daily_weekly_monthly_and_current(self):
        records={
            'granja':[
                {'data':'2026-10-28','lote':'A','saldo_femeas':100,'prod_real_pct':20,'prod_std_pct':70,'ovos_produzidos':99},
                {'data':'2026-10-29','lote':'B','saldo_femeas':900,'prod_real_pct':80,'prod_std_pct':80,'ovos_produzidos':99},
                {'data':'2026-10-29','lote':'C','saldo_femeas':0,'prod_real_pct':100,'prod_std_pct':100},
            ],
            'eclosao':[{'eclosao':'2026-10-28','lote':'A','quantid':100,'nascidos':80,'eclosao_std':75}],
            'incubacao':[],
        }
        class Connection:
            def execute(self,query):
                self.table=next(t for t in records if '"'+t+'"' in query.as_string())
                return self
            def fetchall(self):return records[self.table]
        @contextmanager
        def banco():yield Connection()
        def grade(value,target):return {'valor':float(value) if value is not None else None,'desvio':float(value-target) if value is not None else None,'cor':'teste'}
        for mode in ['dia','semana','mes','corrente']:
            with self.subTest(mode=mode):
                result,_=M.matrizes_sectors(banco,date(2026,10,1),date(2026,10,31),mode,grade)
                metrics=[item for sectors in result.values() for sector in sectors for item in sector['indicadores'] if item['id']=='producao_ovos']
                if mode=='dia':
                    self.assertEqual([m['valor'] for m in metrics],[20,80])
                    self.assertEqual([m['meta'] for m in metrics],[70,80])
                else:
                    self.assertEqual(len(metrics),1)
                    self.assertEqual(metrics[0]['valor'],74)
                    self.assertEqual(metrics[0]['meta'],79)
                self.assertIn('prod_real_pct',metrics[0]['formula'])
                hatch=[item for sectors in result.values() for sector in sectors for item in sector['indicadores'] if item['id']=='eclosao' and item['valor'] is not None]
                self.assertEqual(hatch[0]['valor'],80)
                self.assertEqual(hatch[0]['meta'],75)
    def test_missing_and_zero(self):
        rows=[{'prod_real_pct':'0','saldo_femeas':100},{'prod_real_pct':100,'saldo_femeas':0},{'saldo_femeas':999}]
        self.assertEqual(M.weighted(rows,'prod_real_pct','saldo_femeas'),Decimal(0))
        self.assertIsNone(M.weighted([{'ovos_produzidos':99,'saldo_femeas':100}],'prod_real_pct','saldo_femeas'))
        self.assertIsNone(M.weighted([],'prod_real_pct','saldo_femeas'))

if __name__=='__main__':unittest.main()
