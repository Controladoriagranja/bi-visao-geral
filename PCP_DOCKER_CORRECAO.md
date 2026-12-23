# Correção pontual: PCP anual e módulo persistente do Docker

## Causa identificada

O traceback de produção confirma a incompatibilidade: `mapa_calor_pcp.py` chama `calcular_cirurgico(..., agrupar_ano=True)`, mas a função importada no container não aceita esse argumento.

O Dockerfile do **ZIP vigente** contém:

```dockerfile
COPY Banco/postgresql_granja/modulos_persistentes/pcp_comparativo.py .
```

Portanto, atualizar apenas `API/api_zootecnico/pcp_comparativo.py` nesse contexto não atualiza o arquivo copiado para `/app/pcp_comparativo.py`. Um restart da imagem antiga também não executa novamente o COPY. Há outra versão de Dockerfile no repositório do portal que copia da pasta API; é necessário conferir qual Dockerfile/contexto o serviço do Anderson realmente usa. Um bind mount sobre `/app` ou sobre o módulo pode ainda sobrepor o arquivo da imagem.

O serviço pode permanecer saudável e o Comparativo mensal retornar 200 porque importar o módulo e usar a assinatura antiga são operações válidas; o erro só aparece na chamada anual com o novo argumento.

Não houve acesso ao Docker do Anderson. A origem COPY acima foi conferida no pacote; caminhos, hashes e mounts do container ativo precisam ser conferidos pelos comandos abaixo. Nenhuma infraestrutura foi modificada.

## Correção e arquivos

1. **Obrigatório:** atualizar a função do arquivo que alimenta o COPY: `Banco/postgresql_granja/modulos_persistentes/pcp_comparativo.py`.
2. **Recomendado:** aplicar o mesmo patch na cópia `API/api_zootecnico/pcp_comparativo.py`, para os fontes não voltarem a divergir. Se já aceita o ano, o patch não altera nada.
3. **Conferir:** `API/api_zootecnico/bi_generic/mapa_calor_pcp.py` deve ser a versão vigente com `_cirurgico_rows` e a chamada anual. Ela já está no ZIP corrigido informado pelo usuário; não foi criada outra mudança no adaptador nesta correção.

O script `patch_pcp_anual.py` altera somente a assinatura e o retorno da função oficial. A agregação anual chama o mesmo `block(...)` dos fatos, preservando numeradores, denominadores, classificação e fórmulas. Não faz média de percentuais mensais. Sem `agrupar_ano=True`, o retorno anterior é preservado.

O patch é idempotente, cria backup antes de gravar e para sem modificar quando encontra uma estrutura diferente da validada. Não troca o módulo inteiro por uma cópia antiga, não muda ACLs/proprietários e não altera Dockerfile, dependências, autenticação, SQL ou banco.

## 1. Conferência no ambiente atual — somente leitura

PowerShell; preencher com os nomes/caminhos reais. Não imprimir `.Config.Env`, senhas ou tokens.

```powershell
$PcpContainer = 'NOME_REAL_DO_CONTAINER'
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
docker inspect $PcpContainer --format '{{.Config.Image}}'
docker inspect $PcpContainer --format '{{json .Mounts}}'
docker inspect $PcpContainer --format '{{index .Config.Labels "com.docker.compose.service"}}'
docker inspect $PcpContainer --format '{{index .Config.Labels "com.docker.compose.project.config_files"}}'
docker exec $PcpContainer python -c "import inspect,pcp_comparativo as c; from bi_generic import mapa_calor_pcp as a; print(c.__file__); print(a.__file__); print(inspect.signature(c.calcular_cirurgico)); print(a.calcular_cirurgico is c.calcular_cirurgico); print(hasattr(a,'_cirurgico_rows'))"
```

Esperado após corrigir: assinatura com `agrupar_ano=False`, a mesma função no adaptador e `_cirurgico_rows` presente. Se houver mount sobre `/app`, `/app/pcp_comparativo.py` ou outro diretório importado, localizar a origem real antes de aplicar qualquer arquivo. Um caminho em `PYTHONPATH` também pode fornecer outro módulo; o diagnóstico completo registra `sys.path` e os arquivos realmente importados.

## 2. Preparar em cópia de validação, não na produção

Usar uma cópia completa do contexto de build já utilizado: `API`, `Portal/zootecnico_teste` e `Banco/postgresql_granja/modulos_persistentes`. Não copiar os dados do PostgreSQL e não alterar o Dockerfile para contornar a divergência.

```powershell
$PcpRoot = 'C:\RAIZ_DA_COPIA_DE_VALIDACAO'
$PcpPacote = 'C:\PASTA_DO_PATCH_EXTRAIDO'
$PcpPersistente = Join-Path $PcpRoot 'Banco\postgresql_granja\modulos_persistentes\pcp_comparativo.py'
$PcpApiMirror = Join-Path $PcpRoot 'API\api_zootecnico\pcp_comparativo.py'

# Primeiro apenas simular; nada é gravado.
python "$PcpPacote\patch_pcp_anual.py" --arquivo "$PcpPersistente"
python "$PcpPacote\patch_pcp_anual.py" --arquivo "$PcpApiMirror"

# Somente se a simulação reconhecer a versão e o diff for aprovado.
python "$PcpPacote\patch_pcp_anual.py" --arquivo "$PcpPersistente" --apply
python "$PcpPacote\patch_pcp_anual.py" --arquivo "$PcpApiMirror" --apply

Get-FileHash -LiteralPath $PcpPersistente -Algorithm SHA256
Get-FileHash -LiteralPath $PcpApiMirror -Algorithm SHA256
```

Os backups ficam ao lado de cada arquivo, com extensão `.bak`. Se o adaptador ainda estiver antigo, revisar o diff e incorporar `_cirurgico_rows` da referência fornecida; preservar qualquer alteração posterior do Anderson. Não sobrescrever todo o diretório da API.

## 3. Construir e validar imagem candidata sem substituir o serviço

```powershell
$PcpImagemTeste = 'api-zootecnico:validacao-pcp-anual'
docker build -f "$PcpRoot\API\api_zootecnico\Dockerfile.zootecnico" -t $PcpImagemTeste "$PcpRoot"
docker run --rm --entrypoint python -v "${PcpPacote}:/validacao:ro" $PcpImagemTeste /validacao/diagnosticar_pcp_instalacao.py --pasta-api /app
```

Esse diagnóstico não acessa o banco. Deve sair com código 0 e indicar: normalização Decimal presente, função anual presente, mesmo objeto de função no adaptador e contrato anterior preservado. Compare o hash do calculador dentro da candidata com o hash do fonte persistente efetivamente copiado. Em caso de divergência, não implantar: conferir Dockerfile/contexto/COPY e eventuais mounts. O diagnóstico deve ser repetido no container de homologação que usa as mesmas configurações do serviço, pois mounts podem sobrepor o conteúdo da imagem.

## 4. Validação HTTP antes de aprovar produção

Subir a imagem candidata pelo procedimento de homologação existente, sem substituir o container ativo e sem publicar sua porta externamente. Usar as mesmas credenciais/autorização existentes. Não inserir senha ou token no comando ou em URL.

```powershell
python "$PcpPacote\validar_pcp_http.py" --base-url 'http://127.0.0.1:PORTA_DE_HOMOLOGACAO' --ano 2026 --mes 12 --auth basic --usuario 'USUARIO_EXISTENTE' --saida "$PcpPacote\resultado_homologacao"
```

Se a URL de homologação usa Bearer, usar `--auth bearer`; o script pede o token sem exibir ou salvar. Não mudar o método de autenticação do servidor.

O script faz somente GET e deve confirmar HTTP 200 em:

- Mapa mensal: `/api/bi/zootecnico/resumo?mapa_calor=corrente&ano=2026&mes=12&etapa=pcp`.
- Mapa anual: `/api/bi/zootecnico/resumo?mapa_calor=ano&ano=2026&mes=1&etapa=pcp`.
- Comparativo mensal: `/api/pcp/comparativo/cirurgico-geral?ano=2026&mes=12`.

Nos dois mapas, conferir `pcp_10` e `pcp_111`. Use um mês conhecido com dados. Guardar a resposta mensal anterior e comparar com a candidata enquanto a base está estável. Conferir também os relatórios mensais que já retornavam 200. Se surgir outra exceção, capturar o traceback correspondente; não mascarar com valores substitutos.

## 5. Aplicação em produção — somente após aprovação da validação

Aplicar o mesmo patch nos fontes efetivos da produção, com os backups gerados, preservando alterações posteriores. Conferir o arquivo de origem de qualquer mount. Usar o Compose e o nome de serviço reais, sem alterar os outros serviços:

```powershell
# Executar APENAS depois de a homologação ser aprovada.
$PcpCompose = 'CAMINHO_DO_COMPOSE_EXISTENTE'
$PcpServico = 'NOME_REAL_DO_SERVICO'
docker compose -f "$PcpCompose" build "$PcpServico"
docker compose -f "$PcpCompose" up -d --no-deps "$PcpServico"
```

Se houver vários arquivos Compose, usar os mesmos `-f` e a mesma ordem do procedimento habitual. Não usar `down`, apagar volumes, mudar redes ou reconstruir a infraestrutura inteira. Um `docker restart` isolado não atualiza arquivos copiados na imagem antiga. Após subir, repetir o diagnóstico de módulos no container ativo e os três GETs, com a URL correta do ambiente.

Para rollback, usar os backups dos fontes e a imagem anterior, pelo procedimento existente. Não remover dados ou volumes.

## Validação feita localmente

- Reproduzida a incompatibilidade de argumento na versão antiga real do ZIP 25.
- Patch aplicado em arquivo de teste e reexecutado sem nova alteração.
- Backup e simulação verificados; estruturas não reconhecidas são recusadas.
- Resultado mensal completo antes/depois idêntico com dados simulados de Ave Nova e Real Alimentos.
- Anual calculado pela razão dos componentes, diferente da média mensal; ano vazio permanece vazio.
- Normalização Decimal, zeros, nulos e registros originais preservados.
- Cálculos oficiais de Cirúrgico e Eficiência testados com a classificação real do pacote.

Não há Docker disponível neste ambiente de trabalho e não houve acesso ao container/banco do Anderson. Os comandos Docker e os HTTP 200 em homologação/produção permanecem validação operacional do Anderson. Nenhum deploy, migração ou alteração de configuração foi executado.
