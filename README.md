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
