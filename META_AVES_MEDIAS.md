# Meta de Aves médias por dia

## Regra e escopo

Somente `aves_media` dos setores `pcp_10` e `pcp_111` recebe a meta média do calendário. A regra única da API está em `backend/bi_generic/mapa_calor_meta_aves.py`: soma das metas dos dias/turnos produzidos dividida pelos dias distintos com Cabeças > 0 da empresa no intervalo efetivo, até D−1. O valor realizado segue a apuração anterior. Sem dias produzidos, a meta e o indicador ficam sem dados. Não há valores fixos de meta na implementação.

A base é a mesma do calendário: tabelas PCP de diário da indústria, turnos e metas da tela `calendario_producao_produtividade`. A seleção prioriza Abate - Total sobre Recepção e usa MAX por data/seção/turno. A Ave Nova considera turnos positivos; quando apenas T1 produz, usa a referência SAB, conforme `productivityTargets.grade` do calendário. Referência obrigatória ausente deixa a meta indisponível.

## Histórico

`assets/js/mapa-calor.js` recebe `meta` de cada ponto da API, sem recalcular uma média de metas no navegador. Para os dois indicadores, exibe uma série Meta dourada tracejada, com segmentos diretos e valores acima dos pontos, preservando a cor e a espessura, com as metas individuais de cada mês, semana ou dia. `null` permanece sem ponto e sem conexão através da lacuna. O eixo inclui os valores dessas metas. Os outros indicadores mantêm suas linhas de meta anteriores. A navegação para o calendário não mudou.

## Instalação

O ZIP completo `_entregas/visao-geral-meta-aves-20261216/api_zootecnico20-meta-aves.zip` na raiz GitHub foi baseado em `api_zootecnico(20).zip`. Ele altera somente `bi_generic/mapa_calor_pcp.py` e adiciona `bi_generic/mapa_calor_meta_aves.py`; os outros 362 itens originais foram preservados byte a byte. O ZIP anterior dessa mesma entrega já contém a correção da API e continua válido.

O gráfico também exige atualizar os arquivos da Visão Geral: `assets/js/mapa-calor.js`, `index.html`, `visao-geral.html` e `mapa-calor.html` (versões dos assets). Nada é instalado ou publicado automaticamente.

## Verificação

- `python tests/meta-aves-calendario.py`: compara diretamente a função Python com a função real JavaScript do calendário, em dois meses para ambas as empresas; cobre dias próprios, ausência de abate, duplicatas, prioridades, turno único, semana, dia e referências ausentes.
- `node tests/overview-sector-layout.cjs`: Chrome com respostas simuladas; verifica metas variáveis para as duas empresas nos três modos, lacunas sem zero, ausência da antiga meta fixa, navegação e layout.
- A integridade do ZIP e a igualdade dos arquivos backend foram conferidas. As expressões dos outros indicadores no adaptador permanecem iguais às da API 20.

Os dados dos testes são simulados. Na referência fornecida pelo usuário para Ave Nova/dezembro de 2026: meta anterior 106.903, nova meta 1.340.000 / 13 = 103.076,92307692308; com realizado 100.165, desvio -2,825% (laranja). Não houve acesso autenticado aos dados reais de Real Alimentos para registrar seu antes/depois; isso deve ser conferido no portal após a instalação.
