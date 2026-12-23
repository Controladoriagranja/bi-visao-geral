# Custos de ração na aba Ano

Implementação de 23/12/2026 somente no frontend. Não requer alterar SQL, API, Docker ou instalar o ZIP `api_zootecnico(3).zip`.

Para cada fábrica e ano, o card calcula:

`(Σ matéria-prima + Σ gastos operacionais + Σ frete) / Σ produção em kg`

São os mesmos componentes da view `fabrica_racao.custo_producao_mensal`. Os registros vêm da rota autenticada existente `/api/portal/fabrica_racao/dados/custo_producao_mensal`, com a mesma paginação do relatório Custo Produção. São baixados somente os resumos mensais, sem ordens ou ingredientes. Não se faz média simples de R$/kg e não se arredonda antes da apresentação.

- Planta 3: Igaratinga. Planta 5: Salomé. Cada uma usa seus próprios custos e produção.
- Usa somente meses importados do ano selecionado cuja referência não ultrapasse D−1. Não inventa nem rateia meses ausentes. A fonte mensal não permite recorte diário do custo.
- Sem registros, produção nula/não positiva ou componentes ausentes: valor indisponível. Um custo registrado igual a zero continua válido quando há produção positiva.
- Referência anual mostra o ano e o último mês disponível para aquela fábrica. O relatório aberto pelo clique recebe ano e fábrica, sem prender a um único mês; o retorno à Visão Geral é preservado.
- Diário, Semanal e Mês corrente mantêm o custo do último mês disponível, exatamente como antes.
- Na aba Ano a consulta existente substitui a etapa antiga de referência mensal. Uma leitura paginada atende às duas fábricas; não há cache novo. Atualizar consulta novamente. A troca de filtros cancela a leitura e ignora respostas antigas; a sessão é conferida entre páginas.
- Layout e cores permanecem iguais. Falha da rota de custos fica restrita aos custos e não interrompe os outros setores.

## Arquivos

- `assets/js/overview-factory-costs.js`: leitura autenticada, validação das páginas e cálculo anual.
- `assets/js/mapa-calor.js`: usa a leitura anual, indica referência/carregamento e preserva navegação.
- `index.html`, `visao-geral.html`, `mapa-calor.html`: incluem o módulo e atualizam a versão do asset.
- `tests/overview-factory-costs.cjs` e `tests/overview-factory-costs-browser.cjs`: testes específicos.

Backup anterior: `../_backups/custos-anual-20261223-091123.zip`.

## Verificação

Passaram:

1. `node tests/overview-factory-costs.cjs`: razão ponderada por fábrica/ano, componentes, limites, zeros/nulos, duplicatas, sessão alterada, cancelamento e resposta incompleta.
2. `node tests/overview-factory-costs-browser.cjs`: página real no Chrome, mensal preservado, anual nas duas fábricas, carregamento progressivo, referências, link/retorno e Atualizar.
3. `node tests/overview-sector-layout.cjs`: layout responsivo e navegação existentes.
4. `node --check assets/js/mapa-calor.js` e `node --check assets/js/overview-factory-costs.js`.

Todos usam dados simulados. Não houve acesso ao banco ou publicação. Após publicar os arquivos do BI, selecione Ano e confira os custos contra a soma das parcelas e da produção dos meses importados do mesmo ano no relatório Custo Produção. Depois volte a Mês corrente e confirme a referência mensal anterior.
