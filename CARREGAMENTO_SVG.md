# Carregamento central da Visão Geral

O SVG fornecido foi copiado sem alterações para `assets/img/carregamento_sem_texto.svg`. A camada central aparece na entrada e nas consultas por ano/mês/modo. O tamanho se adapta à tela, e `color-scheme` acompanha o tema claro/escuro do portal, inclusive quando diferente da preferência do aparelho. O fundo usa as variáveis do tema; o SVG já respeita movimento reduzido.

Assim que a primeira resposta principal é confirmada, os cards são exibidos e a camada é retirada. A consulta complementar de Eficiência de Abate e os indicadores assíncronos da fábrica continuam em seus próprios cards. A resposta complementar atualiza apenas a eficiência, sem reconstruir a tela ou reiniciar as consultas da fábrica. Respostas de consultas anteriores não alteram a seleção atual. Em falha da consulta principal, o SVG é retirado e a mensagem de erro continua disponível.

A linha de mensagens de consulta abaixo dos filtros foi retirada da apresentação normal. O aviso de atividade do cabeçalho mantém o mesmo código, estilo e comportamento. API, autenticação, cálculos e regras de cores não foram alterados.

## Voltar ao estado anterior

Backup dos arquivos de execução originais, com hashes conferidos:

`C:\Users\vchaves\Documents\GitHub\_backups\bi-visao-geral-antes-svg-20261218-152228`

O arquivo `RESTAURAR.ps1` dessa pasta copia os cinco arquivos originais de volta para `bi-visao-geral`: três HTMLs, `mapa-calor.js` e `mapa-calor.css`. O SVG adicional pode ficar na pasta, pois os arquivos restaurados não o utilizam. Depois da restauração, publicar os arquivos restaurados caso a versão com SVG já tenha sido publicada.

## Verificação

`node tests/overview-sector-layout.cjs` verifica a camada enquanto a primeira resposta está pendente; retirada antes do fim da consulta complementar; aviso superior preservado; primeira apresentação e atualização da eficiência; falha sem camada presa; celular claro/escuro com preferência do aparelho invertida; histórico, navegação e layout nas larguras existentes. Respostas são simuladas e não representam resultados operacionais.
