> Documento histórico: a seleção múltipla foi retirada e o cálculo anual foi corrigido. A regra atual está em [ANUAL_FORMULAS.md](ANUAL_FORMULAS.md).

# Períodos múltiplos e carregamento por setor

## Comportamento

- Modos exclusivos na ordem Diário, Semanal, Mês corrente, Ano.
- A entrada normal abre no mês e ano correntes, em Mês corrente. Não há persistência local da última seleção. Um retorno explícito de subrelatório mantém o contexto enviado no link.
- Os filtros permitem marcar vários anos, meses, semanas ou dias no mesmo modo. Os botões de modo não se combinam.
- Os indicadores mostram a média aritmética dos valores dos períodos selecionados. As metas são as médias das metas correspondentes aos valores disponíveis; desvio, situação e cor são recalculados. Ausência não é zero. Um zero registrado continua no cálculo.
- Ano mostra janeiro a dezembro do ano escolhido, limitado a D−1 para o ano em curso. Cada indicador anual é a média dos seus meses disponíveis. Com vários anos selecionados, calcula-se a média dos indicadores anuais.
- A fábrica também usa a seleção de períodos: Dosagem, Ocupação e Paradas calculam suas médias por período e depois a média da seleção. As faixas específicas de Dosagem são preservadas. Os custos mantêm o último mês disponível e sua referência explícita.
- Os cards aparecem assim que uma resposta com conteúdo é confirmada. Os outros setores continuam chegando; o SVG central sai e o aviso superior continua enquanto há consultas pendentes. Há no máximo quatro consultas principais simultâneas. Trocar os filtros cancela as consultas principais anteriores e ignora respostas antigas.
- Os históricos e o fluxo para relatórios de origem foram preservados. Os relatórios de origem continuam com sua navegação por período; não foram alterados para criar um novo relatório de média de seleções.

## API necessária

Base: `C:\Users\vchaves\Downloads\api_zootecnico(25).zip`.

ZIP completo atualizado:

`C:\Users\vchaves\Documents\GitHub\_entregas\visao-geral-periodos-20261222\api_zootecnico25-periodos-carregamento.zip`

Único arquivo alterado na API: `bi_generic/mapa_calor.py`. O endpoint existente admite o parâmetro opcional `etapa` com `producao_frango`, `pcp`, `matrizes`, `logistica` ou `fabrica`. Sem `etapa`, mantém a resposta completa anterior. Cache separado por etapa, mesmos acessos e mesmas fórmulas. Os outros 379 itens da API 25 foram preservados byte a byte; não há instalação de SQL, novas credenciais ou alteração de permissões.

Instalar essa atualização da API antes de publicar os arquivos do BI. Nada foi instalado, enviado ao GitHub ou publicado automaticamente.

## Arquivos do BI

Três HTMLs de entrada; `indicador.html`; scripts `mapa-calor`, `heatmap-selects`, `overview-periods` (novo), `overview-mixing`, `overview-factory`, `overview-navigation`, `overview-indicator`; cópia do adaptador em `backend/bi_generic/mapa_calor.py`; testes e este documento.

Backup anterior às mudanças:

`C:\Users\vchaves\Documents\GitHub\_backups\visao-geral-periodos-20261222-134138.zip`

## Verificação local

Dados de teste são simulados, sem representar resultados reais.

- `node tests/overview-periods.cjs`: médias, metas, zeros, ausência, anos e combinação de respostas por setor.
- `node tests/overview-multiselect.cjs`: navegador real; primeiro setor sem esperar pelos demais; ordem e exclusividade dos modos; checkbox de múltipla seleção; médias mensal/semanal/diária/anual e de vários anos; indicadores da fábrica; abertura sempre no mês corrente.
- `node tests/overview-sector-layout.cjs`: históricos, linhas de meta, navegação e layout responsivo anterior.
- `node tests/overview-factory.cjs`: regras específicas da fábrica preservadas.
- `python tests/overview-api-phases.py`: etapas isoladas, cache separado, compatibilidade sem etapa, D−1 e rejeição de etapa inválida.
- `python tests/meta-aves-calendario.py`: regra da meta de aves/dia preservada.

Para validar na operação, selecionar dois meses com valores conhecidos e conferir `(valor do mês 1 + valor do mês 2) / 2`, sem arredondamento intermediário. Repetir com duas semanas, dois dias e dois anos. No modo Ano, conferir a média dos meses com dados e o limite D−1.

## Correção dos cards indisponíveis (22/12/2026)

Diárias: a média preserva valores reais cuja meta é nula na API. A meta local de R$ 5.000 continua aplicada pelo apresentador do card; o valor não é mais apagado durante a consolidação anual. Teste de regressão com valores mensais e meta nula incluído.

Dosagem: o erro real informado foi o limite local de 15 segundos. Esse limite e o de 20 segundos dos indicadores do Diário foram removidos. O cancelamento por troca de filtros/sessão foi preservado. As consultas mensais da Dosagem executam no máximo duas simultaneamente, com o aviso superior ativo até terminarem. Erros de rede/API continuam sendo informados; não são convertidos em zero ou ignorados para apresentar uma média parcial. Não houve alteração adicional de backend nesta correção.
