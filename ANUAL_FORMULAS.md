# Visão anual e seleção única

Todos os filtros voltaram à seleção de uma opção. A entrada normal abre em Mês corrente; os modos são Diário, Semanal, Mês corrente e Ano. O retorno explícito de um relatório preserva seu contexto.

## Cálculo

`mapa_calor=ano` aplica as fórmulas existentes aos fatos do ano inteiro, até D−1 no ano atual. Não há média dos resultados mensais:

- Produção de Frango: mesmas expressões SQL e pesos do período original, com agrupamento por ano.
- PCP: somas dos numeradores/denominadores de Rendimento e Condenação; aves/horas para Velocidade; minutos/dias para Paradas; mesma apuração de Aves médias por dia. A meta de aves/dia usa metas do calendário divididas pelos dias produzidos do ano.
- Eficiência de abate: soma das aves válidas dividida pela soma da capacidade válida.
- Matrizes e Incubatório: razões das somas e pesos reais, inclusive a meta ponderada.
- OTIF: atendidos/avaliáveis no ano. Desvios: OCs distintas por unidade no ano inteiro. Diárias: soma dos lançamentos.
- Dosagem: resumo de aprovadas/ordens do ano inteiro. Ocupação: média dos dias válidos do ano. Paradas da fábrica: minutos/dias considerados do ano.
- Custos de ração: preservam a referência explícita do último mês disponível, como nas demais visões.

A função existente de PCP ganhou a opção `agrupar_ano=True`, usada somente pela nova visão. Sem essa opção, o resultado do calendário e das consultas existentes permanece igual. Não se remapeiam datas de produção nem se alteram os fatos para simular um ano.

## Históricos

Nos cards com histórico da Visão Geral, Ano apresenta pontos anuais desde 2023 até o ano selecionado. Ausências permanecem sem ponto. Metas variáveis usam o valor do próprio ano. As outras visões mantêm os históricos existentes.

O carregamento por setor, o SVG, os temas e o cancelamento por filtros/sessão foram preservados. Não voltaram os timeouts locais de 15 e 20 segundos.

## Instalação

API completa baseada na versão 25:

`C:\Users\vchaves\Documents\GitHub\portal-bi-granjabrasilia\integrations\zootecnico\carga-local\correcao-anual-pcp-20261222\api_zootecnico_corrigida.zip`

Este é o ZIP vigente informado pelo usuário e já inclui a normalização de Decimal para float no adaptador PCP. Ele substitui a entrega anual anterior. Instalar a API atualizada antes de publicar o BI. O ZIP anterior de carregamento por setor não contém as novas agregações anuais. Sete arquivos foram alterados; os outros 373 itens da API foram preservados byte a byte. Não há SQL adicional, credenciais ou permissões novas. Nada foi instalado ou publicado automaticamente.

Backup anterior às alterações:

`C:\Users\vchaves\Documents\GitHub\_backups\visao-geral-ano-formulas-20261222-151414.zip`

## Testes

Dados simulados, sem representar resultados reais:

- `python tests/annual-formulas.py`: razão anual de componentes brutos diferente da média mensal, pesos de Matrizes, meta anual de aves e compatibilidade do calendário quando a opção anual não é pedida.
- `node tests/annual-logistics-sql.mjs`: PostgreSQL local; soma anual de Diárias e OCs distintas no ano inteiro.
- `node tests/overview-selection.cjs`: seleção única, padrão inicial, fórmulas anuais e históricos anuais nos três tipos de modal.
- `node tests/overview-sector-layout.cjs`: demais históricos, navegação e layout responsivo.
- `python tests/overview-api-phases.py`: etapas, cache e agrupamento anual com D−1.
- `node tests/overview-mixing-query.cjs`: sem timeout local; cancelamento e sessão preservados.
