"""Gera API completa preservando bytes dos arquivos não alterados no ZIP base."""
import argparse
import ast
from copy import copy
import hashlib
import json
from pathlib import Path, PurePosixPath
from zipfile import ZipFile, ZIP_DEFLATED


def digest(data):
    return hashlib.sha256(data).hexdigest()


def build(base, output):
    root = Path(__file__).resolve().parents[1]
    if output.exists():
        raise SystemExit('O destino já existe. Nada foi sobrescrito.')
    changes = {
        'api_zootecnico/bi_generic/' + name: (root/'backend/bi_generic'/name).read_bytes()
        for name in ('mapa_calor_logistica.py', 'mapa_calor_complemento.py', 'mapa_calor_diarias.py')
    }
    report = {'base': str(base.resolve()), 'output': str(output.resolve()),
              'changed': [], 'added': [], 'preserved': [], 'python_sources_checked': 0}
    with ZipFile(base) as original:
        entries = original.infolist()
        names = [entry.filename for entry in entries]
        if len(names) != len(set(names)):
            raise SystemExit('ZIP base possui nomes duplicados. Nada gerado.')
        for name in names:
            p = PurePosixPath(name)
            if p.is_absolute() or '..' in p.parts or p.parts[0] != 'api_zootecnico':
                raise SystemExit('Entrada fora da raiz da API: ' + name)
        # Se a nova base já tem o mesmo módulo, preservar inclusive seus bytes
        # originais (algumas versões do ZIP usam CR CR LF nas quebras de linha).
        normalize = lambda data: data.decode('utf-8-sig').replace('\r\r\n', '\n').replace('\r\n', '\n')
        for name in list(changes):
            if name in names and normalize(original.read(name)) == normalize(changes[name]):
                del changes[name]
        expected = {entry.filename: changes.get(entry.filename, original.read(entry)) for entry in entries}
        expected.update(changes)
        # Conferir que a avaliação OTIF original não foi alterada.
        name = 'api_zootecnico/bi_generic/mapa_calor_logistica.py'
        before = ast.parse(original.read(name).decode('utf-8-sig'))
        after = ast.parse(expected[name].decode('utf-8-sig'))
        function = lambda tree: next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'agregar_otif')
        assert ast.dump(function(before)) == ast.dump(function(after)), 'A regra OTIF foi alterada.'
        for name, data in expected.items():
            if name.endswith('.py'):
                compile(data, name, 'exec')
                report['python_sources_checked'] += 1
        output.parent.mkdir(parents=True, exist_ok=True)
        with ZipFile(output, 'w', compression=ZIP_DEFLATED) as result:
            result.comment = original.comment
            for entry in entries:
                result.writestr(copy(entry), expected[entry.filename])
            for name in sorted(set(changes) - set(names)):
                result.writestr(name, expected[name])
        with ZipFile(output) as result:
            assert result.testzip() is None, 'Erro de integridade CRC.'
            assert set(result.namelist()) == set(expected), 'Arquivos ausentes ou extras.'
            for name, data in expected.items():
                assert result.read(name) == data, 'Conteúdo diferente: ' + name
            for entry in entries:
                name = entry.filename
                if original.read(entry) == result.read(name):
                    report['preserved'].append({'path': name, 'sha256': digest(result.read(name))})
                else:
                    report['changed'].append(name)
            report['added'] = sorted(set(result.namelist()) - set(names))
        report['base_entries'] = len(entries)
        report['output_entries'] = len(expected)
    report['base_sha256'] = digest(base.read_bytes())
    report['output_sha256'] = digest(output.read_bytes())
    target = output.with_suffix('.verificacao.json')
    target.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k: v for k, v in report.items() if k != 'preserved'}, ensure_ascii=False, indent=2))
    print('Arquivos originais preservados byte a byte:', len(report['preserved']))
    print('Manifesto completo:', target)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    build(args.base, args.output)
