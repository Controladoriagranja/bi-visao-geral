"""Patch sobre a versão anterior real do ZIP 25; sem Docker ou banco real."""
import ast
from datetime import date
import importlib.util
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

ROOT=Path(__file__).resolve().parents[1]
def load(path,name):
    spec=importlib.util.spec_from_file_location(name,path)
    result=importlib.util.module_from_spec(spec);spec.loader.exec_module(result);return result
patch=load(ROOT/'tools/patch_pcp_anual.py','patch_module')
formulas=load(ROOT/'tests/annual-formulas.py','annual_tests')

class PersistentPatch(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with ZipFile(r'C:\Users\vchaves\Downloads\api_zootecnico(25).zip') as z:
            cls.original=z.read('api_zootecnico/pcp_comparativo.py').decode().replace('\r\r\n','\n').replace('\r\n','\n')
    def test_old_error_fixed_and_default_results_unchanged(self):
        before=formulas.load_function(self.original)
        with self.assertRaisesRegex(TypeError,'agrupar_ano'):before([],[],[],[],agrupar_ano=True)
        updated,changed=patch.patch_source(self.original);self.assertTrue(changed)
        after=formulas.load_function(updated)
        rows=[];shifts=[]
        for day,weight,production in [(date(2026,1,2),100,90),(date(2026,2,2),1000,500)]:
            for section,description,quantity in [('Abate - Total','Cabeças',100.),('Recepção de Aves Vivas','Peso Vivo(-D+A)',float(weight)),('Recepção de Aves Vivas','Mortos Transporte (Kg)',0.),('Resumo da Produção','BASE PARA RENDIMENTO (KG)',float(production))]:
                row={'data':day,'empresa':'Real Alimentos','secao':section,'descricao':description,'quantidade':quantity,'codigo':None};rows.append(row);shifts.append({**row,'empresa':'Ave Nova','turno_codigo':'1'})
        self.assertEqual(before(rows,shifts,[],[]),after(rows,shifts,[],[]))
        annual=after(rows,shifts,[],[],agrupar_ano=True)
        for unit in ['10','111']:self.assertAlmostEqual(annual['anual'][0]['valores'][unit][13],590/1100)
        self.assertEqual(after([],[],[],[],agrupar_ano=True)['anual'],[])
        self.assertFalse(patch.patch_source(updated)[1])
    def test_cli_dry_run_backup_and_idempotence(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'pcp_comparativo.py';path.write_text(self.original,encoding='utf-8');original=path.read_bytes()
            command=[sys.executable,str(ROOT/'tools/patch_pcp_anual.py'),'--arquivo',str(path)]
            subprocess.run(command,check=True,capture_output=True);self.assertEqual(path.read_bytes(),original)
            subprocess.run(command+['--apply'],check=True,capture_output=True)
            copies=list(Path(temp).glob('*.bak'));self.assertEqual(len(copies),1);self.assertEqual(copies[0].read_bytes(),original)
            current=path.read_bytes();subprocess.run(command+['--apply'],check=True,capture_output=True);self.assertEqual(path.read_bytes(),current);self.assertEqual(len(list(Path(temp).glob('*.bak'))),1)
    def test_unknown_structure_is_not_patched(self):
        with self.assertRaises(ValueError):patch.patch_source('def calcular_cirurgico(a,b,c,d):\n return {}\n')
    def test_later_module_changes_are_preserved(self):
        extra='\n\ndef posterior():\n    return "preservar"\n'
        result,_=patch.patch_source(self.original+extra)
        self.assertTrue(result.endswith(extra))

if __name__=='__main__':unittest.main()
