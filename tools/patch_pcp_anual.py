"""Patch pontual no calculador persistente. Sem --apply, apenas valida/simula."""
import argparse
import ast
from datetime import datetime
import hashlib
import io
import json
from pathlib import Path
import shutil
import tokenize


def patch_source(source):
    tree=ast.parse(source)
    functions=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='calcular_cirurgico']
    if len(functions)!=1:
        raise ValueError('Esperada uma única definição de calcular_cirurgico; arquivo não alterado.')
    function=functions[0]
    names=[a.arg for a in function.args.posonlyargs+function.args.args+function.args.kwonlyargs]
    if 'agrupar_ano' in names:
        if not any(isinstance(n,ast.Constant) and n.value=='anual' for n in ast.walk(function)):
            raise ValueError('Parâmetro anual existe sem resultado anual identificável; revisar manualmente.')
        return source,False
    if names[:4]!=['daily','turnos','moves','products'] or function.args.vararg or function.args.kwarg:
        raise ValueError('Assinatura diferente da versão validada; nenhuma alteração aplicada.')
    if not any(isinstance(n,ast.FunctionDef) and n.name=='block' for n in function.body):
        raise ValueError('Agregador oficial block não encontrado; não será usada média mensal.')
    if not any(isinstance(n,ast.Name) and n.id=='dates' and isinstance(n.ctx,ast.Store) for n in ast.walk(function)):
        raise ValueError('Datas dos fatos não identificadas; revisar versão persistente.')
    if not isinstance(function.body[-1],ast.Return) or not isinstance(function.body[-1].value,ast.Dict):
        raise ValueError('Retorno oficial diferente da estrutura validada; nenhuma alteração aplicada.')
    returned=function.body[-1]
    keys={n.value for n in returned.value.keys if isinstance(n,ast.Constant)}
    if not {'dias','semanal','mensal','indicadores'}.issubset(keys):
        raise ValueError('Contrato anterior não reconhecido; nenhuma alteração aplicada.')
    if any(isinstance(n,ast.Name) and n.id=='_heatmap_result' for n in ast.walk(function)):
        raise ValueError('Nome reservado do patch já utilizado; revisar manualmente.')
    # Não aceitar saídas antecipadas não cobertas pelo patch. Ignorar retornos de helpers internos.
    class Returns(ast.NodeVisitor):
        def __init__(self):self.items=[]
        def visit_Return(self,node):self.items.append(node)
        def visit_FunctionDef(self,node):pass
    visitor=Returns()
    for statement in function.body:visitor.visit(statement)
    if len(visitor.items)!=1:
        raise ValueError('Retornos antecipados exigem revisão; nenhuma alteração aplicada.')

    lines=source.splitlines(keepends=True)
    offsets=[0]
    for line in lines:offsets.append(offsets[-1]+len(line))
    def offset(line,byte_column):
        text_column=len(lines[line-1].encode('utf-8')[:byte_column].decode('utf-8'))
        return offsets[line-1]+text_column
    start=offset(function.lineno,function.col_offset)
    header=source[start:offsets[function.body[0].lineno-1]]
    header_lines=header.splitlines(keepends=True)
    header_offsets=[0]
    for line in header_lines:header_offsets.append(header_offsets[-1]+len(line))
    depth=0;closing=None
    for token in tokenize.generate_tokens(io.StringIO(header).readline):
        if token.type!=tokenize.OP:continue
        if token.string=='(':depth+=1
        elif token.string==')':
            depth-=1
            if depth==0:
                closing=header_offsets[token.start[0]-1]+token.start[1]
                break
    if closing is None:raise ValueError('Não foi possível localizar a assinatura; nenhuma alteração aplicada.')
    insertion=start+closing
    separator='' if source[:insertion].rstrip().endswith(',') else ','
    expression=ast.get_source_segment(source,returned.value)
    indent=' '*returned.col_offset
    replacement=("_heatmap_result = "+expression+'\n'+indent+
                 "if agrupar_ano:\n"+indent+"    _heatmap_result['anual'] = [\n"+indent+
                 "        {'ano': year, 'valores': block([d for d in dates if d.year == year])}\n"+indent+
                 "        for year in sorted({d.year for d in dates})\n"+indent+"    ]\n"+indent+
                 'return _heatmap_result')
    output=source[:offset(returned.lineno,returned.col_offset)]+replacement+source[offset(returned.end_lineno,returned.end_col_offset):]
    output=output[:insertion]+separator+'agrupar_ano=False'+output[insertion:]
    compile(output,'patched_pcp_comparativo.py','exec')
    after=ast.parse(output)
    unchanged=lambda t:[ast.dump(n) for n in t.body if not(isinstance(n,ast.FunctionDef) and n.name=='calcular_cirurgico')]
    if unchanged(tree)!=unchanged(after):raise ValueError('O patch atingiria outro código; operação recusada.')
    return output,True


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--arquivo',required=True)
    parser.add_argument('--apply',action='store_true',help='Gravar após validar e criar backup; não reinicia serviços')
    args=parser.parse_args()
    path=Path(args.arquivo).resolve(strict=True)
    original=path.read_bytes()
    text=original.decode('utf-8-sig').replace('\r\r\n','\n').replace('\r\n','\n').replace('\r','\n')
    try:updated,changed=patch_source(text)
    except (ValueError,SyntaxError,tokenize.TokenError) as error:
        parser.exit(1,str(error)+'\n')
    newline='\r\n' if b'\r\n' in original else '\n'
    content=updated.replace('\n',newline).encode('utf-8')
    if original.startswith(b'\xef\xbb\xbf'):content=b'\xef\xbb\xbf'+content
    report={'arquivo':str(path),'patch_necessario':changed,'aplicado':False,'sha256_anterior':hashlib.sha256(original).hexdigest()}
    if changed and args.apply:
        backup=path.with_name(path.name+'.antes_ano_'+datetime.now().strftime('%Y%m%d_%H%M%S_%f')+'.bak')
        shutil.copy2(path,backup)
        # Gravar no arquivo existente preserva proprietário e ACLs. Sem chmod/chown/replace.
        path.write_bytes(content)
        report.update(aplicado=True,backup=str(backup),sha256_novo=hashlib.sha256(content).hexdigest())
    print(json.dumps(report,ensure_ascii=False,indent=2))
    return 0

if __name__=='__main__':raise SystemExit(main())
