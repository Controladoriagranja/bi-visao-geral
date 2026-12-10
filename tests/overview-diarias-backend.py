"""Testes de integração local, sem conexão à API ou ao banco real."""
import importlib
from contextlib import contextmanager
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
package = types.ModuleType('overview_test_backend')
package.__path__ = [str(ROOT/'backend/bi_generic')]
sys.modules[package.__name__] = package
otif = types.ModuleType('otif_painel')
otif.INICIO_MEDICAO = date(2026,11,1)
otif.cached_rows = lambda *args: ([], {}, {})
sys.modules['otif_painel'] = otif
pcp = types.ModuleType('overview_test_backend.mapa_calor_pcp')
pcp.period_key = lambda day, mode: day if mode=='dia' else day-timedelta(days=day.weekday()) if mode=='semana' else day.replace(day=1)
sys.modules[pcp.__name__] = pcp
D = importlib.import_module('overview_test_backend.mapa_calor_diarias')
L = importlib.import_module('overview_test_backend.mapa_calor_logistica')


class Tests(unittest.TestCase):
    def test_query_bounds_modes_and_empty_range(self):
        calls=[]
        class Connection:
            def execute(self, sql, params):
                calls.append((sql,params));return self
            def fetchall(self):
                return [{'periodo':date(2026,11,1),'valor':Decimal('12345.67'),'registros':3}]
        @contextmanager
        def banco():
            yield Connection()
        for mode,granularity in [('corrente','month'),('mes','month'),('semana','week'),('dia','day')]:
            result=D.consultar_diarias(banco,date(2026,11,1),date(2026,11,9),mode)
            self.assertEqual(calls[-1][1],(granularity,date(2026,11,1),date(2026,11,9)))
            self.assertEqual(result[date(2026,11,1)]['valor'],Decimal('12345.67'))
            self.assertIn('sum(valor)',calls[-1][0]);self.assertNotIn('DISTINCT',calls[-1][0])
        previous=len(calls)
        self.assertEqual(D.consultar_diarias(banco,date(2026,12,1),date(2026,11,9),'dia'),{})
        self.assertEqual(len(calls),previous)

    def test_zero_is_valid_and_missing_is_not_zero(self):
        metric=D.metrica_diarias({'valor':Decimal('0'),'registros':2})
        self.assertEqual(metric['valor'],0);self.assertEqual(metric['registros'],2)
        self.assertIsNone(metric['meta']);self.assertIsNone(metric['desvio']);self.assertEqual(metric['cor'],'cinza')
        self.assertIsNone(D.metrica_diarias(None)['valor'])

    def test_union_periods_keeps_otif_and_complement(self):
        start,end=date(2026,11,1),date(2026,11,9)
        grade=lambda value,target,lower=False:{'valor':value,'cor':'verde','situacao':'Meta atingida'}
        key=date(2026,11,2)
        with patch('overview_test_backend.mapa_calor_complemento.consultar_complementos',return_value={}),patch.object(D,'consultar_diarias',return_value={key:{'periodo':key,'valor':Decimal('1.25'),'registros':2}}) as query:
            result,latest=L.logistica_sectors(None,start,end,'semana',grade,[])
        self.assertEqual([m['id'] for m in result[key][0]['indicadores']],['otif','ocs_complemento','diarias'])
        query.assert_called_once_with(None,start,end,'semana')
        # OTIF has not started measuring this year; occurrence values still have their own date.
        early=date(2025,11,1)
        with patch('overview_test_backend.mapa_calor_complemento.consultar_complementos',return_value={}),patch.object(D,'consultar_diarias',return_value={early:{'valor':Decimal('12'),'registros':1}}):
            result,_=L.logistica_sectors(None,early,date(2025,11,30),'corrente',grade,[])
        self.assertEqual(result[early][0]['indicadores'][-1]['valor'],12)


unittest.main()
