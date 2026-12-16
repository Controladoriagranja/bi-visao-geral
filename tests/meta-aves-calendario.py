"""Fixtures simuladas; compara a regra Python com a função real do calendário JS."""
import importlib.util
import json
from pathlib import Path
import subprocess
import unittest
from datetime import date, timedelta

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('meta', ROOT / 'backend/bi_generic/mapa_calor_meta_aves.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
calculate = module.meta_media_calendario


class CalendarTargetTests(unittest.TestCase):
    def setUp(self):
        self.days = [date(2026, 12, 1) + timedelta(days=i) for i in range(15)
                     if (date(2026, 12, 1) + timedelta(days=i)).weekday() != 6]
        self.heads = [{'data':d, 'empresa':name, 'descricao':'Cabeças',
                       'secao':'Abate - Total', 'quantidade':100165}
                      for name in ['Ave Nova', 'Real Alimentos'] for d in self.days]
        self.shifts = [{'data':d, 'empresa':'Ave Nova', 'turno_codigo':turn,
                        'secao':'Abate - Total', 'quantidade':50000}
                       for d in self.days for turn in ('1', '2') if turn == '1' or d.weekday() != 5]
        self.targets = {}
        for suffix in ('SEG','TER','QUA','QUI','SEX','SAB'):
            for turn in ('1','2'):
                self.targets[('2026-12-01', 'PROD_AN_T'+turn+'_'+suffix)] = 65000 if suffix == 'SAB' else 55000
            self.targets[('2026-12-01', 'PROD_RA_'+suffix)] = 80000

    def result(self, company='10', period=date(2026,12,1), mode='mes', start=date(2026,12,1), end=date(2026,12,15)):
        return calculate(company,period,mode,start,end,self.heads,self.shifts,self.targets)

    def calendar(self, company, days):
        source = (ROOT.parent/'BI-PCP/assets/js/pcp-cirurgico.js').read_text(encoding='utf-8')
        source = source[source.index(' const productivityTargets=(()=>{'):]
        source = source[:source.index('\n })();')+len('\n })();')]
        rows = [{'empresa_codigo':company,'data':d.isoformat(),'quantidade_cabecas':100165} for d in days]
        turns = [{'empresa_codigo':'10','data':d.isoformat(),'turnos':{r['turno_codigo']:r['quantidade'] for r in self.shifts if r['data']==d}} for d in days]
        metas = [{'referencia_mes':month,'indicador_codigo':code,'valor_meta':value,'ativo':True} for (month,code),value in self.targets.items()]
        script = "const selectedHeadTurns=(units,company)=>company==='10'?['1','2']:null;"+source
        script += '\nconsole.log(JSON.stringify(productivityTargets.grade('+','.join(json.dumps(v) for v in [company,rows,metas,'',{'turnosRows':turns}])+')));'
        return json.loads(subprocess.check_output(['node','-e',script],text=True))['meta']

    def test_reference_precision_and_calendar_parity(self):
        result=self.result()
        self.assertEqual(result['meta_total'],1340000)
        self.assertEqual(result['dias_produzidos'],13)
        self.assertAlmostEqual(result['meta_media'],103076.92307692308)
        self.assertAlmostEqual((100165/result['meta_media']-1)*100,-2.824999999999999)
        for company in ('10','111'):
            self.assertEqual(self.result(company)['meta_total'],self.calendar(company,self.days))

    def test_company_own_days_zero_and_duplicate_sections(self):
        self.heads=[r for r in self.heads if r['empresa']!='Real Alimentos' or r['data'].weekday()!=5]
        self.heads += [dict(self.heads[0]),dict(self.heads[0],secao='Recepção de Aves Vivas',quantidade=200000)]
        self.assertEqual(self.result()['dias_produzidos'],13)
        self.assertEqual(self.result('111')['dias_produzidos'],11)
        self.assertEqual(self.result('111')['meta_media'],80000)
        self.heads=[]
        self.assertIsNone(self.result()['meta_media'])

    def test_week_day_limits_and_missing_target(self):
        self.assertEqual(self.result(period=date(2026,12,7),mode='semana')['dias_produzidos'],6)
        self.assertEqual(self.result(period=date(2026,12,15),mode='dia')['meta_media'],110000)
        self.assertEqual(self.result(start=date(2026,12,14))['dias_produzidos'],2)
        del self.targets[('2026-12-01','PROD_AN_T2_TER')]
        self.assertIsNone(self.result()['meta_media'])

    def test_only_first_turn_uses_saturday_reference(self):
        d=date(2026,12,15)
        self.shifts=[r for r in self.shifts if not(r['data']==d and r['turno_codigo']=='2')]
        self.assertEqual(self.result(period=d,mode='dia')['meta_media'],65000)
        self.assertEqual(self.result()['meta_total'],self.calendar('10',self.days))

    def test_second_month_both_companies_calendar_parity(self):
        december = {company:self.result(company)['meta_media'] for company in ('10','111')}
        self.days = [date(2026,11,2)+timedelta(days=i) for i in range(6)]
        self.heads = [{'data':d,'empresa':name,'descricao':'Cabeças','secao':'Abate - Total','quantidade':90000}
                      for name in ('Ave Nova','Real Alimentos') for d in self.days]
        self.shifts = [{'data':d,'empresa':'Ave Nova','turno_codigo':turn,'secao':'Abate - Total','quantidade':45000}
                       for d in self.days for turn in ('1','2') if turn=='1' or d.weekday()!=5]
        self.targets = {('2026-11-01',code):60000 if code.startswith('PROD_RA') else 55000 if code.endswith('SAB') else 45000
                        for (_,code) in self.targets}
        for company in ('10','111'):
            result=self.result(company,period=date(2026,11,1),start=date(2026,11,1),end=date(2026,11,30))
            self.assertEqual(result['meta_total'],self.calendar(company,self.days))
            self.assertNotEqual(result['meta_media'],december[company])
            self.assertEqual(result['dias_produzidos'],6)


if __name__=='__main__':
    unittest.main()
