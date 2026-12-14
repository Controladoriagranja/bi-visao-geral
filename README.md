# BI — Visão Geral

Painel consolidado da Granja Brasília para Produção de Frango, PCP, Matrizes e Logística. Mantém os filtros, a identidade visual, o tema claro/escuro e a autenticação do portal existente.

Este repositório contém o frontend da Visão Geral. Os relatórios completos e os serviços de dados continuam nos projetos existentes.

## Entradas

| Arquivo | Finalidade |
| --- | --- |
| `index.html` | Entrada principal do projeto. |
| `visao-geral.html` | Mesma tela, com endereço explícito. |
| `mapa-calor.html` | Alias da tela existente. |
| `indicador.html` | Abre o relatório original e mantém o retorno à nova Visão Geral. |
| `incorporar-visao-geral.html` | Página para incorporação por iframe. |

Endereço previsto após publicar:

```text
https://controladoriagranja.github.io/bi-visao-geral/
```

## Publicação no GitHub Pages

1. Envie o projeto completo ao repositório `bi-visao-geral`, incluindo `assets`, `tools` e `.github/workflows`. Publicar somente o HTML não é suficiente.
2. No GitHub, abra **Settings → Pages → Build and deployment → Source → GitHub Actions**.
3. O workflow `deploy-pages.yml` prepara o site estático e publica no Pages. Ele pode ser acionado por alterações da aplicação na branch `main` ou manualmente pela aba **Actions**.
4. Aguarde a conclusão do workflow e teste o endereço publicado com uma sessão da Central.
5. Só depois da validação, atualize o endereço da Visão Geral na Central para o novo projeto.

O script `tools/preparar_pages.py` prepara `_site` com os HTMLs e assets necessários. Não copia testes, arquivos de saída ou documentação para o pacote publicado. O destino deve estar vazio; o script não apaga arquivos existentes.

## API e autenticação

O fluxo permanece:

```text
Frontend → Cloudflare Worker → FastAPI → PostgreSQL
```

- Configuração do Worker: `assets/js/config.js`.
- Cliente autenticado: `assets/js/api.js`.
- A sessão usa o token existente da Central em `sessionStorage`, enviado como Bearer.
- O frontend não contém credenciais do PostgreSQL e não consulta diretamente o IP interno.
- A mudança de pasta/repositório não exige alteração na API, pois o domínio GitHub Pages permanece o mesmo.
- As permissões continuam sendo verificadas pelos serviços existentes. Copiar o frontend não concede acesso aos dados.

Rotas utilizadas:

| Rota | Uso |
| --- | --- |
| `/api/bi/zootecnico/resumo` | Visão Geral e histórico, com os parâmetros existentes de `mapa_calor`, `ano` e `mes`. |
| `/api/pcp/comparativo/eficiencia-abate` | Componentes da eficiência por período e unidade, com `inicio` e `fim`. |

A eficiência exige o contrato `eficiencia-abate-v1` e a revisão `eficiencia-capacidade-v3`. Os serviços devem continuar disponíveis e compatíveis; a publicação estática não instala backend.

## Eficiência de abate

Substitui o indicador Produtividade nos quadros **PCP — Ave Nova** e **PCP — Real Alimentos**.

- Ave Nova: unidade `10`.
- Real Alimentos: unidade `111`.
- Fórmula: `SUM(aves_abatidas_liquidas) / SUM(capacidade_nominal_aves) × 100`.
- São usados os mesmos dias válidos nos dois componentes, com capacidade positiva e aves não negativas. Não se faz média simples dos percentuais.
- Meta na Visão Geral: **98%**.

| Situação em relação à meta | Cor |
| --- | --- |
| Meta atingida ou superada | Verde |
| Até 1% abaixo | Amarelo |
| Acima de 1% e abaixo de 3% | Laranja |
| 3% ou mais abaixo | Vermelho |
| Sem base válida | Sem dados |

O desvio é relativo à meta: `(valor − 98) / 98 × 100`. A configuração de meta do relatório completo no BI-PCP não foi alterada por esta cópia.

Filtros de mês, semana e dia mantêm o recorte de dados da API, limitado a D−1. Trocar apenas o período já carregado não exige nova consulta. Se a eficiência ficar indisponível, os demais indicadores continuam visíveis; Produtividade não é usada como substituto.

## Navegação e retorno

### Eficiência de Dosagem

Terceiro card dentro de Fábrica de Ração, depois dos custos de Igaratinga e Salomé. Usa a mesma população e fórmula da tela Eficiência de Mistura, sem atribuir o resultado aos dois cards de custo. Meta local da Visão Geral: 50%. Verde a partir de 49%, amarelo de 47% até abaixo de 49%, laranja de 45% até abaixo de 47%, vermelho abaixo de 45%. Os limites são aplicados antes do arredondamento. Sem ordens: sem dados. O card mostra meta, desvio relativo à meta e situação, sem acrescentar legenda. Exemplo: 47% fica amarelo, com -3,00 p.p. versus meta. A meta retornada pelo contrato da API e a tela detalhada permanecem inalteradas; a referência de 50% é exclusiva da apresentação na Visão Geral.

A carga do card usa `POST /api/portal/fabrica_racao/dados/producao_formula_realizado_bi?resumo=1`, com início e fim explícitos, as seleções vazias do indicador e `faixa: null`. O backend executa diretamente `fabrica_racao.producao_formula_resumo_bi`, sem chamar a função do painel detalhado. Histórico é solicitado somente ao abrir o gráfico, acrescentando `agrupamento=mes|semana|dia`. Os períodos sem ordens continuam sem dados. A cor e o layout existentes foram preservados.

Instalação adicional necessária antes de publicar o frontend: executar `bi-fabrica-racao/sql/producao_formula_resumo_bi.sql` no banco e atualizar apenas `producao_formula_painel.py` na API pelo instalador existente. A rota, a conexão, o usuário somente leitura e a autorização existentes permanecem. O POST do painel já instalado não conhece sozinho a opção nova de resumo. A função depende das tabelas e do índice por empresa/unidade/período já preparados no repositório Fábrica de Ração. Não executar a antiga view diária para esta otimização.

A consulta do indicador não participa do aviso global de carregamento; timeout próprio de 15 segundos, cancelamento de respostas antigas e sem fallback para ordens/ingredientes. Cache somente em memória por 15 segundos, separado por sessão, período, filtros e agrupamento, com deduplicação. Atualizar cancela consultas e limpa o cache. Não muda para últimos 30 dias ou último mês disponível; início/fim são derivados do período selecionado, limitados aos limites efetivos da consulta principal e a D-1. O retorno de `value` já é percentual.

Verificação em 02/12/2026: o Worker respondeu 403 sem sessão; o usuário confirmou que o POST do painel foi instalado e testado. A nova opção de resumo exige a atualização adicional acima. Nenhuma instalação, reinício de serviço ou publicação foi realizada por esta alteração.

Validações locais: `node tests/overview-mixing-query.cjs`, `node tests/overview-mixing.cjs` e `node tests/overview-mixing-sql.mjs`. O último usa PostgreSQL/PGlite e o snapshot local de referência fora do repositório; resultados em `outputs/mixing-performance-20261202.json` (ignorado pelo Git). Novembro: 6.839 ordens, 174 aprovadas, 6.665 reprovadas, zero sem base, 2,5442316128%, iguais ao painel no mesmo período. Foram verificados limites ±3%, prioridade do desvio original, cálculo alternativo, ordens vazias, erro prevalecendo sobre base inválida, ordem única, período vazio, D-1, troca rápida, sessão, cache e timeout.

Medições locais, três execuções por função com dados aquecidos, mediana: painel completo 843 ms / 292.995 bytes; resumo direto 138 ms / 394 bytes. Não são tempos de rede ou de produção. O plano expandido com `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` avaliou 6.839 ordens e 81.650 ingredientes uma vez para classificação; agrupamento histórico sem execução quando não solicitado, sem ingredientes agrupados nem opções de filtros. A varredura sequencial é esperada neste snapshot que contém somente novembro. Validar o índice e o plano no histórico real do servidor após instalar.

Ao clicar em um card, abre-se o gráfico existente. **Ir para indicador** abre o relatório do setor dentro de `indicador.html`.

O botão **Voltar à Visão Geral** restaura modo, ano, mês e período selecionados. Na eficiência, o destino é `BI-PCP/index.html?relatorio=g5`, com a unidade e as datas correspondentes.

Os projetos de destino continuam necessários. A cópia não duplica os relatórios completos do Zootécnico, BI-PCP, Matrizes ou Logística.

## Testes e conferência

Os testes locais usam respostas simuladas e não consultam o banco nem executam cargas:

```powershell
node tests/overview-efficiency.cjs
node tests/overview-efficiency-browser.cjs
```

O teste de navegador utiliza Chrome e Playwright nos caminhos do ambiente local em que foi preparado. Em outro computador, ajuste esses caminhos antes de executá-lo.

Foram validados: fórmula, separação das unidades, meta e cores, mensal/diário/semanal, gráfico, links, retorno dos filtros, tratamento de erro e larguras de desktop, tablet e telefone.

Após publicar, confira com a sessão da Central:

1. Carregamento dos setores e das chamadas da API pelo Worker.
2. Filtros de ano, mês, semana e dia.
3. Valores da eficiência comparados ao mesmo período/unidade no BI-PCP.
4. Abertura do gráfico e linha de meta de 98%.
5. **Ir para indicador** e **Voltar à Visão Geral**, preservando o contexto.

Abrir em localhost não transfere automaticamente a sessão autenticada do domínio publicado. Não inclua tokens em arquivos ou URLs para contornar isso.

## Origem e reversão

A cópia foi preparada em **27/11/2026**, a partir de `bi-zootecnico`. O arquivo `manifesto-copia.json` registra a origem e os hashes dos arquivos utilizados.

Os arquivos originais do Zootécnico foram preservados. A Central ainda não foi redirecionada por esta cópia. Até concluir os testes, mantenha a entrada antiga disponível; se necessário, basta voltar o endereço da Central para a Visão Geral do Zootécnico.

Nenhum commit, publicação, alteração de backend ou carga real foi executado durante a preparação.


### Disponibilidade da Visão Geral (09/12/2026)

A API informa `parcial` e `indisponibilidades` quando um setor sofre falha de conexão ou tempo limite. Os setores consultados com sucesso permanecem disponíveis; a tela identifica o setor indisponível sem apresentar seu valor como zero. Uma falha temporária na atualização mantém a última consulta confirmada e avisa que os novos filtros ainda não foram aplicados. Respostas de acesso negado continuam ocultando os dados. O campo Período fica oculto no modo Mês corrente desde a abertura.

Na API local, a consulta OTIF passou a resolver as versões atuais por OC antes de cruzar as notas, mantendo o vínculo alternativo para notas sem OC. As regras e os resultados foram comparados com a consulta anterior no mesmo snapshot. Validação de navegador: `py tests/overview-availability.py`, com payloads de teste locais em `OVERVIEW_TEST_ARTIFACTS`.

### Diárias na Logística (10/12/2026)

O card no grupo Logística agora se chama **Desvios de Roteirização**. Na fonte `diferenca_frete`, qualquer lançamento com `frete > 0` (ocupação) OU `frete_total > 0` (complemento) marca a unidade + OC uma única vez no período. Não somar valores para decidir: negativos não anulam positivos, ambos os desvios não duplicam a OC e a fonte de Diárias não participa. Denominador: todas as unidades + OCs distintas da fonte `cargas`, no mesmo período, com OC preenchida. Sem OCs: sem dados; com OCs e sem desvio: 0%.

Meta: **50%, quanto maior, melhor**, conforme orientação do usuário. Distância em pontos percentuais: `valor − 50`. A partir de 50% verde; de 49% até abaixo de 50% amarelo; acima de 47% até abaixo de 49% laranja; até 47% vermelho. Sem OCs: sem dados. Exemplo: 47,49% fica laranja com −2,51 p.p. versus meta, nunca −5,01%. As faixas usam o valor sem arredondamento. Essa classificação é exclusiva de Desvios de Roteirização; não altera OTIF ou os demais indicadores. Card e histórico mostram a meta. O identificador técnico `ocs_complemento` e o campo de contagem `ocs_com_complemento` são mantidos por compatibilidade. O destino continua Controle de Frete, na seção que mostra os valores de ocupação e complemento, mantendo datas e retorno.

Validação específica: `node tests/overview-complemento-sql.mjs`, `python tests/overview-roteirizacao-backend.py` e `node tests/overview-complemento-browser.cjs`. O exemplo sintético com 100 OCs e 10 unidades + OCs distintas com desvio retorna 10%, mesmo com duplicatas, ambos os problemas e negativos adicionais. A API completa corrigida está no pacote 18, baseado no ZIP 15 fornecido, junto com Diárias. O pacote 18 substitui o 17 e corrige a direção da meta e a unidade do desvio. Atualizar a API antes de publicar o frontend.

Os três cards de Logística estão empilhados com a mesma altura: OTIF, Desvios de Roteirização e Diárias. Diárias tem meta local de **R$ 5.000,00**, quanto menor, melhor. Até a meta fica verde; acima dela, desvio relativo até 1% amarelo, de mais de 1% a menos de 3% laranja, a partir de 3% vermelho. A referência é aplicada ao período selecionado, sem rateio automático. Essa apresentação é definida somente na Visão Geral, sem outra instalação ou mudança de contrato na API. O histórico recebe a mesma meta. O total de lançamentos permanece no tooltip.

A consulta soma `valor` de `logistica_html.fatos_atual`, fonte `ocorrencias`, com o mesmo filtro de Valores Diários: `upper(descricao) SIMILAR TO '%(DIARIA|DIÁRIA)%'`. Agrupa pela data da ocorrência no calendário mensal, semanal (segunda a domingo) ou diário existente, dentro dos limites recebidos da Visão Geral, incluindo D−1. Lançamentos da mesma OC não são deduplicados; estornos/valores negativos continuam na soma. Ausência de lançamentos permanece sem valor; soma zero é exibida como R$ 0,00.

O histórico existente formata valores, tooltips, rótulos e eixo em reais. Ir para indicador usa `indicador.html`, com destino `bi-Logistica/index.html?relatorio=diarias&inicio=...&fim=...&periodo=mes|semana|dia`, mantendo o contexto de retorno. O relatório respeita o intervalo herdado na abertura; as seleções individuais ou Todos de ano, mês e semana removem esse intervalo, como já ocorria no Controle de Frete.

Implementação da API em `backend/bi_generic/mapa_calor_diarias.py`, integrada por `mapa_calor_logistica.py`. O pacote completo baseado no ZIP 14 inclui também `mapa_calor_complemento.py`; não muda a avaliação OTIF, os arquivos de conexão nem as permissões. Não exige novos objetos SQL: utiliza `fatos_atual` existente. Atualizar a API pelo procedimento habitual antes de publicar os dois BIs; nenhuma publicação ou instalação é feita automaticamente.

Testes locais com dados exclusivamente sintéticos:

```powershell
node tests/overview-diarias-sql.mjs
python tests/overview-diarias-backend.py
node tests/overview-diarias-browser.cjs
node tests/overview-complemento-sql.mjs
node tests/overview-complemento-browser.cjs
node ../bi-Logistica/tests/filters-inherited-period.cjs
```

O SQL é executado em PostgreSQL/PGlite local. A integração de navegador percorre o card, os históricos mensal/semanal/diário, o relatório real com rede interceptada e o retorno, conferindo também largura/cor/formatação e liberação das datas herdadas. Nenhum número de teste representa resultado real da operação.

`tools/empacotar_api_diarias.py` monta o ZIP completo a partir da base fornecida, preserva byte a byte os arquivos não alterados, confere CRC, conjunto de entradas, sintaxe Python e a função de avaliação OTIF original. O manifesto de verificação fica ao lado do ZIP, fora dos BIs.
# Matrizes/Salomé e indicadores de Igaratinga

A primeira coluna reúne três cards iguais no quadro **Matrizes, Incubatório e Fábrica de Ração Salomé**. O custo de Salomé preserva sua própria referência de mês e navegação. Abaixo, **Fábrica de Ração Igaratinga** distribui custo, Eficiência de Dosagem, % Ocupação Carga e Paradas de produção em quatro cards iguais.

Os dois indicadores novos usam as APIs autenticadas existentes do Diário da Fábrica, empresa 1/unidade 53. Ocupação é a média aritmética dos valores diários válidos (zero incluído, ausência excluída), com meta 95% e maior sendo melhor. Paradas exibe a soma de minutos da view diária atual dividida pelos dias considerados, com uma casa decimal e meta 30,0 min/dia e menor sendo melhor; dias visíveis sem registro valem zero apenas após consulta bem-sucedida. Falhas não são convertidas em zero. Ambos respeitam o intervalo efetivo da Visão Geral e D−1.

O módulo `assets/js/overview-factory.js` mantém histórico, fórmulas fx e navegação para o Diário. O Diário recebe `origem=visao-geral`, `data_inicio`, `data_fim` e `periodo`, preserva o intervalo inicial e o libera ao alterar/limpar filtros. O retorno usa o fluxo existente de `indicador.html`. Não há alteração de API ou SQL nesta entrega.

Validação local com dados simulados, sem representar resultados reais:

- `node tests/overview-factory.cjs`: média, soma, ausências, zeros, datas, metas e faixas de cor.
- `node tests/overview-sector-layout.cjs`: página real no Chrome via Playwright, tamanhos de tela, ausência de cortes/rolagem, movimentação de Salomé, fx, histórico e destino com datas.
- No projeto `bi-fabrica-racao`, `node tests/diario-paradas-ui.cjs <pasta-do-jsdom>`: intervalo herdado, liberação ao limpar filtros, modos e falhas isoladas.

