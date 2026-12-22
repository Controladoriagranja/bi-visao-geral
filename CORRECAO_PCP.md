# PCP ausente na Visão Geral

## Diagnóstico

O usuário informou HTTP 500 na etapa PCP da consulta anual. O front recebia os outros setores, mas não incluía os dois quadros de PCP quando aquela etapa falhava. A falha não representava ausência de produção.

No código anterior, a função oficial `calcular_cirurgico` recebe `Decimal` do PostgreSQL, mas acumula em `float`. A combinação reproduz `TypeError`. O ZIP corrigido informado pelo usuário adiciona `_cirurgico_rows` no adaptador para criar cópias com os valores numéricos compatíveis: `quantidade` nos diários e turnos e `peso_liquido_mov` nos movimentos. Nulos e zeros são preservados.

Essa falha de tipos foi reproduzida localmente; não houve traceback nem consulta ao PostgreSQL de produção. Portanto, não foi confirmado que ela é a única causa do HTTP 500 observado.

## API vigente

`C:\Users\vchaves\Documents\GitHub\portal-bi-granjabrasilia\integrations\zootecnico\carga-local\correcao-anual-pcp-20261222\api_zootecnico_corrigida.zip`

O ZIP foi verificado e não foi alterado. Comparado à base `api_zootecnico(1).zip`, apenas `api_zootecnico/bi_generic/mapa_calor_pcp.py` difere. A cópia desse adaptador em `bi-visao-geral/backend/bi_generic/` agora é idêntica à do ZIP, evitando reintroduzir a falha em próximas entregas.

Anderson deve incorporar esse arquivo na versão vigente, preservando eventuais modificações posteriores, reiniciar pelo procedimento habitual e validar HTTP 200 em:

`GET /api/bi/zootecnico/resumo?mapa_calor=ano&ano=2026&mes=1&etapa=pcp`

Sem aplicar a correção no servidor, o front não consegue recuperar os valores que a API não entrega.

## Front

Ave Nova e Real Alimentos permanecem visíveis enquanto o PCP carrega, quando há falha e depois da recuperação. Carregando e indisponível são estados diferentes de ausência de dados. Em falha, os valores permanecem sem base, em cinza, com o erro disponível no título do card. A chegada de uma resposta válida substitui esses estados pelos cálculos retornados. Os demais setores continuam aparecendo normalmente; não se calcula valor substituto no navegador.

Arquivos alterados: `assets/js/mapa-calor.js`, versões nos três HTMLs de entrada, adaptador local e testes. Nenhum deploy ou mudança de banco/permissões foi executado.

## Verificação

- `python tests/pcp-decimal-adapter.py`: reprodução da falha original, equivalência com entradas float, nulos/zeros/originais preservados e execução do adaptador anual para os dois quadros com dados Decimal e banco simulado.
- `node tests/overview-selection.cjs`: PCP carregando, erro HTTP 500 sem desaparecimento dos dois quadros, valores cinza e recuperação após resposta válida.
- `node tests/overview-sector-layout.cjs`: layout e demais históricos preservados.
- `python tests/annual-formulas.py`: agregações anuais e calendário oficial preservados.

Todos os dados dos testes são simulados.
