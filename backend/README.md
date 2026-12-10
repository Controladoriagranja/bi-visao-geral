# Card OCs com complemento de rota

Atualização baseada em `api_zootecnico(14).zip` (09/12/2026).
Copiar os dois arquivos de `bi_generic/` desta pasta para `bi_generic/`
da API instalada e reiniciar pelo procedimento habitual do servidor.
Não substituir o restante da API. Não exige DDL, carga de dados ou permissões novas.

O resumo existente da Visão Geral passa a retornar `ocs_complemento` junto ao OTIF.
Todas as OCs da fonte `cargas` entram no denominador; o numerador cruza
unidade + OC + período com a soma positiva de `frete_total` da fonte
`diferenca_frete`. Datas inclusivas e limites D−1 vêm do resumo existente.
Cada período conta suas OCs distintas diretamente, sem média de percentuais.
Sem OCs retorna valor nulo; OCs sem complemento retornam 0%. Sem meta, card cinza.

Publicar também os assets alterados de `bi-visao-geral` e `bi-Logistica`.
O clique abre o histórico existente; “Ir para indicador” preserva as datas
e leva ao painel mensal de ocupação/complemento do Controle de Frete.
O retorno preserva ano, mês, modo e período da Visão Geral.

Validação local da consulta em PostgreSQL/PGlite:
`node tests/overview-complemento-sql.mjs` (a partir de bi-visao-geral).
Os dados desse teste são sintéticos; seu percentual não é resultado de produção.
