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


## Produção de Ovos ponderada — 18/12/2026

Copiar também `bi_generic/mapa_calor_matrizes.py` desta pasta para a API instalada e reiniciar pelo procedimento habitual. Baseado na versão api_zootecnico(22). Produção agora usa prod_real_pct ponderado por saldo_femeas; STD usa prod_std_pct com o mesmo peso. Dia, semana, mês, corrente e histórico consolidam as linhas originais do período, sem média dos agregados. Sem alteração de banco. O frontend apresenta os valores, a meta e a fórmula enviados pelo serviço. Esta mudança local requer instalação na API para chegar ao Visão Geral online.
