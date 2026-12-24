# Change: graficos

## Why
Gráfico é o componente mais pedido que faltava ("vendas por categoria" no summary, total por grupo no
rodapé). Um `kind="chart"` vindo do Studio era recusado no parse. REP-19 (épico REP-3), decidido no
ADR-032.

## What Changes
- **Dependência:** `jasperreports-charts` 7.1.1 no `reportlenz-core` e no harness (emenda do ADR-007).
- **Modelo:** `ChartElement` com os tipos `pie`, `bar`, `stackedBar`, `line` e `area`, e com:
  - séries (`SerieDeGrafico`): chave e valor na pizza; série, categoria e valor nos demais;
  - título, subtítulo, legenda, `evaluationTime`/`evaluationGroup`;
  - orientação, cores das séries e rótulos.

  Outro `chartType` é recusado como `UNSUPPORTED_ELEMENT`.
- **Origem dos dados, ambas Push:**
  - **campo-coleção:** `datasetRun`, como a lista;
  - **linhas do relatório:** sem `datasetRun`, com `resetType`/`resetGroup`.
- **Validação:**
  - escopo das séries (item da coleção ou relatório);
  - séries coerentes com o tipo; propriedades fora do tipo;
  - `resetGroup` existente; cor `#RRGGBB`;
  - gráfico das linhas só no summary, no rodapé de grupo, ou no title/pageHeader com `evaluationTime="Report"`.
- **Guardado (ADR-031):** atributos e filhos do gráfico, do dataset (`preservadoDoDataset`), das séries
  e do plot (`preservadoDoPlot`), como fontes, eixos, `itemLabel`, `theme` e `renderType`.
- **Segurança:** `customizerClass` continua recusado pelo G7, agora com teste; as expressões das séries
  passam pelo G7.
- **Designer:**
  - **canvas:** marcador (aproximação, I-8);
  - **painel:** tipo (converte as séries), dados (refaz as séries no escopo novo), acumular até
    (grupo), título, subtítulo, legenda, valores, orientação, séries com cor, e "+ série";
  - **menu:** "Pizza/Barras das linhas do relatório" (no summary ou no rodapé de grupo selecionado) e
    "Pizza/Barras de $F{coleção}".
- **Copiloto:** catálogo com `chart`, `chartSeries` e `seriesColor`. O resumo do catálogo passa de 16 mil
  para 18 mil caracteres de teto (~4,5k tokens). O contexto mostra as séries.

## Impact
- Affected specs: `jrxml-core` (ADDED: gráficos 2D), `designer` (ADDED: gráfico na paleta e no painel)
- Affected code:
  - `jrxml-core`: model, parse, serialize, validate, ia, emit-fixtures;
  - `jrxml-designer-react`: canvas, painel, paleta, mutações, copiloto, avaliação;
  - `reportlenz-core`: pom, testes;
  - `tools/jr7-harness`: pom.
- Jira: REP-19 (épico REP-3). Avaliação ao vivo: caso novo "pizza do total por categoria no summary".
