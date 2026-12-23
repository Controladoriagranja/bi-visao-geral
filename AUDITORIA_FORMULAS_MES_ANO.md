# Conferência das fórmulas: Mês corrente × Ano

Atualização posterior à auditoria: os dois custos passaram a ser calculados anualmente no frontend, usando os componentes da rota mensal existente. A descrição abaixo registra o estado anterior. Consulte `CUSTOS_RACAO_ANUAL.md` para o comportamento atual.

Data: 23/12/2026. Escopo: 27 cards da Visão Geral. Conferência do código local, do ZIP vigente informado e de testes locais; não houve consulta ao PostgreSQL de produção. Nenhuma fórmula, cor, layout ou API foi alterada nesta auditoria.

## Resultado

Os 25 cards que calculam indicadores do período aplicam a mesma regra no mensal e no anual. O anual agrega os fatos do ano, respeitando o limite D−1, sem substituir razões ou médias ponderadas por média simples dos resultados mensais. Os dois cards de custo preservam o último mês disponível: são referências mensais também na aba Ano, não custos anuais.

Na tabela, Σ significa soma dos registros elegíveis dentro do período. Filtros de validade, empresa, unidade, versões da origem e cobertura continuam aplicados.

| Grupo / card | Fórmula usada no mensal e no anual | Resultado da comparação |
| --- | --- | --- |
| Matrizes: % Produção de Ovos | Σ(produção real percentual × saldo de fêmeas) ÷ Σ(saldo de fêmeas). Meta ponderada pelo mesmo saldo, usando o percentual padrão. | Mesmos pesos sobre os registros do ano. |
| Incubatório: % Eclosão | Σ(nascidos) ÷ Σ(quantidade de ovos) × 100. Meta padrão ponderada pela quantidade de ovos. | Mesma razão e ponderação no ano. |
| Salomé: Custo ração | Campo `custo_total_kg` do último ano/mês disponível para planta 5. | Mesmo comportamento; não calcula custo anual. |
| Produção de Frango: CA | Σ(consumo de ração) ÷ Σ(peso total). Meta 1,753. | Mesma expressão SQL, agrupada por ano. |
| Produção de Frango: GPD | Σ(peso total) ÷ Σ(quantidade de aves × idade) × 1.000. Meta 65,56 g/dia. | Mesma razão ponderada no ano. |
| Produção de Frango: Mortalidade | Σ(mortos) ÷ Σ(alojados) × 100, preservando as exclusões da fonte. Meta 5%. | Mesma base elegível e razão no ano. |
| Produção de Frango: Idade média | Σ(idade × quantidade de aves) ÷ Σ(quantidade de aves). Meta 44,50 dias. | Mesma média ponderada no ano. |
| Produção de Frango: Peso médio | Σ(peso total) ÷ Σ(quantidade de aves). Meta 2,900 kg. | Mesma razão no ano. |
| Igaratinga: Eficiência de Dosagem | Ordens aprovadas ÷ ordens totais × 100, pelo resumo da API da fábrica. Meta local 50%. | Consulta o resumo do intervalo anual inteiro, sem média de percentuais mensais. |
| Igaratinga: Paradas de produção | Σ(minutos) ÷ quantidade de dias considerados na mesma janela visível do Diário da Fábrica. Meta 30 min/dia. | Mesma média diária sobre o ano. |
| Igaratinga: % Ocupação Carga | Média aritmética dos valores diários válidos; zero registrado entra e ausência não entra. Meta 95%. | Mesma média dos dias válidos do ano; não média das médias mensais. |
| Igaratinga: Custo ração | Campo `custo_total_kg` do último ano/mês disponível para planta 3. | Mesmo comportamento; não calcula custo anual. |
| PCP: Rendimento — ambas as empresas | Razão dos componentes brutos do cálculo oficial Cirúrgico: base para rendimento menos CMS, dividida pelo peso vivo elegível, × 100. Preserva as regras próprias de cada empresa. Meta 72,20%. | O mesmo cálculo oficial agrega os componentes do ano. |
| PCP: % Cond — ambas | Peso condenado ÷ peso vivo correspondente × 100, pelas regras oficiais do Cirúrgico. Meta 3%. | Mesmos componentes e razão no ano. |
| PCP: Eficiência de abate — ambas | Σ(aves abatidas líquidas válidas) ÷ Σ(capacidade nominal válida) × 100. Meta 98%. | Mesmo enriquecimento do frontend, agrupado por ano e empresa. |
| PCP: Aves médias por dia — ambas | Realizado: aves ÷ dias operacionais decorridos, de segunda a sábado. Meta: soma das metas do calendário nos dias produzidos ÷ dias distintos com abate positivo da própria empresa. | Mesmas regras no ano; meta e linha do gráfico usam o próprio período. Ver ressalva abaixo. |
| PCP: Paradas de produção — ambas | Σ(minutos) ÷ dias operacionais decorridos, segunda a sábado; exige cobertura de importação. Meta Ave Nova 60; Real 30. | Mesma regra no ano. |
| PCP: Velocidade da linha — ambas | Σ(cabeças em dias com horas válidas positivas) ÷ Σ(horas desses dias). Metas Ave Nova 11.500 e Real 12.000 aves/h. | Mesma razão no ano; não média mensal de velocidades. |
| Logística: OTIF | Pedidos encerrados aprovados ÷ pedidos encerrados avaliáveis × 100. Pendentes não entram no denominador. Meta 95%. | Contagem e razão sobre os pedidos do ano. |
| Logística: Desvios de Roteirização | OCs distintas por unidade com `frete > 0` OU `frete_total > 0` na fonte `diferenca_frete`, relacionadas às OCs da fonte `cargas`, ÷ total de OCs distintas por unidade em `cargas` × 100. Meta 50%. | Deduplicação no ano inteiro; não soma contagens mensais nem mistura diárias. |
| Logística: Diárias | Σ(valor), fonte `ocorrencias`, descrição correspondente a DIARIA/DIÁRIA, pela data da ocorrência. Sem deduplicação por OC. Meta R$ 5.000, quanto maior, pior. | Soma anual dos lançamentos; não média mensal. |

As seis linhas de PCP representam doze cards, um conjunto por empresa. Total: 27 cards.

## Pontos de atenção existentes nos dois modos

1. **Custos de ração:** Salomé e Igaratinga continuam mostrando o último mês disponível de `fabrica_racao.custo_producao_mensal`, com referência explícita. A consulta não recebe o período escolhido. Isso é consistente entre as abas, mas não representa uma apuração anual de custo.
2. **Aves médias por dia:** o realizado usa dias operacionais decorridos, enquanto a meta usa dias efetivamente produzidos. Portanto, os denominadores podem divergir quando houver dia operacional sem abate. A diferença existe igualmente no mensal e no anual; corrigir apenas a agregação anual não muda essa regra herdada.
3. **Desvios de Roteirização:** o código atual ainda avalia “quanto maior, melhor”, com faixas em pontos percentuais. Isso está igual no mensal e no anual, mas contraria a orientação posterior de que menos desvios é melhor. Não foi alterado porque a solicitação posterior deixou expressamente as cores fora daquela mudança e esta tarefa é de conferência.
4. **Paradas do PCP Real:** a unidade apresentada é `min/turno`, mas o divisor implementado é a quantidade de dias operacionais, sem contagem explícita de turnos. É o mesmo comportamento nos dois modos; não é uma divergência introduzida pelo anual.

## Fontes conferidas

- `backend/bi_generic/mapa_calor.py`: mesmos construtores de métricas da Produção de Frango; muda `date_trunc` de mês para ano.
- `backend/bi_generic/mapa_calor_matrizes.py`: ponderações de produção e eclosão.
- `backend/bi_generic/mapa_calor_pcp.py`, `mapa_calor_meta_aves.py` e `backend/pcp_comparativo.py`: regras compartilhadas das duas empresas e agregação anual oficial.
- `backend/bi_generic/mapa_calor_logistica.py`, `mapa_calor_complemento.py`, `mapa_calor_diarias.py`: razões, deduplicação anual e somas.
- `assets/js/overview-efficiency.js`: eficiência de abate calculada pelos componentes de capacidade.
- `assets/js/overview-factory.js` e `overview-factory-stops.js`: ocupação e paradas nas datas do Diário.
- `assets/js/overview-mixing.js`: resumo da dosagem para o intervalo escolhido.
- `assets/js/overview-periods.js`: preservação do resultado anual retornado pela API, com seleção única na interface.
- No ZIP vigente `portal-bi-granjabrasilia/integrations/zootecnico/carga-local/correcao-anual-pcp-20261222/api_zootecnico_corrigida.zip`: `bi_generic/registry.py`, `sql_utils.py` e `mapa_calor_fabrica.py` complementam os arquivos espelhados no BI.
- A compatibilidade de `agrupar_ano` depende também do `pcp_comparativo.py` persistente copiado pelo Docker. O teste de instalação fornecido pelo usuário confirmou a assinatura anual no container; isso não substitui validação dos valores no banco real.

## Verificação executada nesta conferência

Todos passaram, com dados locais simulados:

- `py tests/annual-formulas.py`: 4 testes de agregação anual, ponderação e compatibilidade mensal.
- `py tests/pcp-persistent-patch.py`: 4 testes de compatibilidade do módulo persistente e preservação do cálculo mensal.
- `py tests/overview-api-phases.py`: 4 testes de etapas, limites de datas e agrupamento anual.
- `py tests/meta-aves-calendario.py`: 5 testes da meta compartilhada entre empresas e períodos.
- `node tests/annual-logistics-sql.mjs`: SQL local; soma anual de diárias e deduplicação de OCs no ano inteiro.
- `node tests/overview-periods.cjs`: preservação dos valores anuais e limites D−1.
- `node tests/overview-factory.cjs`: médias, zeros, ausências, dias considerados, metas e sentidos das faixas.

Nenhum número simulado foi tratado como resultado real. Para confirmar a instalação completa em produção, ainda é necessário comparar as respostas mensal/anual da API com os fatos reais e a revisão efetivamente instalada da API da Fábrica de Ração.
