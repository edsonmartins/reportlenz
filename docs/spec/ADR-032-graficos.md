# ADR-032 — Gráficos 2D (jr:chart)

- **Status:** Proposed (rascunho para revisão do usuário, 2026-12-24)
- **Data:** 2026-12-24
- **Relacionado:** RFC-001 (modelo como subconjunto), ADR-007 (matriz Maven), ADR-016 (gates), ADR-023
  (barcode), ADR-029 (copiloto), ADR-030 (JR 7.1.1), ADR-031 (preservar o desconhecido)
- **Jira:** REP-19 (épico REP-3)

## Contexto

Gráfico é o componente mais pedido que o ReportLenz ainda não tem: "vendas por categoria" no summary,
"evolução do mês" no rodapé do grupo. O Jira pede pizza, barras, linhas e área.

Hoje um `<element kind="chart">` vindo do Studio é recusado no parse como componente não suportado.
Os fatos abaixo foram conferidos na 7.1.1 em 2026-12-24, com `JRXmlWriter`, `JRXmlLoader`, fill e export
num script à parte:

1. **Artefato separado.** Na 7.x os gráficos saíram do core: são o `net.sf.jasperreports:jasperreports-charts`.
   Sem ele, o loader não conhece `kind="chart"`. Contra o classpath atual do `reportlenz-core`, ele traz
   só três JARs novos: o próprio `jasperreports-charts`, o `jfreechart` 1.5.6 e o `batik-svggen`. Juntos
   somam cerca de 5,7 MB. O resto (batik-dom, xmlgraphics, Jackson) já vem com o barcode4j e com o BOM do
   Spring Boot.
2. **Forma canônica.**

   ```xml
   <element kind="chart" chartType="pie" x y width height>
     <dataset kind="pie">
       <datasetRun subDataset="itens_ds"><dataSourceExpression>…</dataSourceExpression></datasetRun>
       <series><keyExpression/><valueExpression/></series>
     </dataset>
     <plot><itemLabel/></plot>
   </element>
   ```

   No `chartType="bar"`, o dataset é `kind="category"` e a série tem `seriesExpression`,
   `categoryExpression` e `valueExpression`.
3. **Funciona sem tela.** Pizza e barras alimentadas por coleção preenchem e exportam para PDF e para
   Graphics2D (o caminho do PNG) com `java.awt.headless=true`.
4. **Sem 3D.** Os tipos 3D desenham em 2D (ADR-007, JFreeChart 1.5).
5. **Ponto de código arbitrário.** `customizerClass` carrega uma classe Java no fill. O G7 já recusa esse
   atributo por regex, mas sem teste.

## Decisão

### 1. Dependência

Adotar o `jasperreports-charts` 7.1.1 no `reportlenz-core` e no `tools/jr7-harness`, como emenda do
ADR-007. A versão do Jackson segue a do BOM do Spring Boot. Nenhum outro módulo da Library entra.

### 2. Subconjunto do modelo

Um elemento `chart` com os tipos:

| Tipo | `chartType` | Dataset |
|---|---|---|
| Pizza | `pie` | `pie`: chave e valor; rótulo opcional |
| Barras | `bar` | `category` |
| Barras empilhadas | `stackedBar` | `category` |
| Linhas | `line` | `category` |
| Área | `area` | `category` |

Ficam fora do V1:
- os 3D (desenham em 2D);
- XY, séries temporais, bolha, candlestick, high-low, medidor, termômetro, gantt e multi-eixo.

Um `chartType` fora da lista é recusado no parse como `UNSUPPORTED`, igual ao Code93 no barcode. Não
fica guardado, porque o elemento inteiro dependeria do que o modelo não lê.

O modelo cobre, além de bounds e estilo:
- **gráfico:** `titleExpression`, `subtitleExpression`, `showLegend`, `evaluationTime` e
  `evaluationGroup` (os do REP-11);
- **dataset:** a origem dos dados (§3) e as séries (várias no `category`; uma no `pie`);
- **plot:** `orientation` (barras na horizontal), as cores das séries (`<seriesColor>`) e
  `showLabels`.

O resto fica guardado pela regra do ADR-031 (`preservadoDoGrafico`, `preservadoDoDataset`,
`preservadoDoPlot`): fontes de título e legenda, eixos, formato dos rótulos, `itemHyperlink`, `theme`
e `renderType`.

### 3. De onde vêm os dados: duas origens, as duas em Push

- **Coleção (como a lista e a tabela).** O dataset tem `datasetRun` sobre um campo `collection` do
  contrato, com o mesmo leitor `lerCampoDaColecao` do REP-18. As expressões das séries ficam no escopo
  do item. É o caso "itens do pedido por categoria".
- **Linhas do relatório.** O dataset não tem `datasetRun` e acumula as linhas do detail, com
  `resetType`/`resetGroup` (`Report` ou `Group`). É o caso mais comum no Studio: o gráfico no summary ou
  no rodapé do grupo, resumindo o que passou. O validador exige:
  - gráfico só em `summary`, `groupFooter`, `title` ou `pageHeader`;
  - nos dois últimos, `evaluationTime="Report"`, para não desenhar vazio.

Nenhuma das duas abre `queryString` nem Pull: o dado continua vindo do JSON validado pelo contrato.

### 4. Segurança

- **`customizerClass`:** continua recusado. Fica fora do modelo e o G7 o rejeita; o REP-19 acrescenta o
  teste que falta.
- **Expressões:** as do dataset, das séries, do título e das cores passam pelo G7 como as demais. O
  `JRExpressionCollector` já coleta as expressões de gráfico, e um teste confere isso.
- **`theme`:** fica guardado. Um tema não registrado faz o fill falhar com erro claro. O ReportLenz não
  registra temas extras.

### 5. Designer e copiloto

- **Canvas:** marcador fixo, como a lista: um ícone do tipo, "gráfico · pizza · $F{itens}" e o número
  de séries. É uma aproximação (I-8). O gráfico de verdade aparece no preview, que já renderiza no
  serviço.
- **Painel:**
  - tipo, origem (coleção ou linhas do relatório), título e legenda;
  - séries: categoria, valor e nome da série, ou chave e valor na pizza;
  - orientação e cores.
- **Paleta:** "Gráfico de pizza" e "Gráfico de barras", com a origem e as séries pré-preenchidas a
  partir do contrato quando há um campo numérico.
- **Copiloto:** o catálogo da IA ganha o `chart` com as propriedades acima. A avaliação ao vivo ganha um
  caso, por exemplo "pizza do total por categoria no summary".

### 6. Dados de exemplo

O preview com dados de exemplo (`dadosDeExemplo.ts`) já gera coleções e números. O gráfico não precisa
de nada novo além de categorias repetidas, para que as fatias somem.

## Consequências

- **Imagem:** o JAR do app cresce cerca de 5,7 MB, e o harness passa a declarar o módulo.
- **Cobertura:** um relatório do Studio com gráfico de pizza, barras, linhas ou área passa a abrir.
  Um gráfico de outro tipo continua recusado, e a mensagem diz qual tipo falta.
- **Trabalho do REP-19:** cobre as cinco camadas, como o REP-18: core, designer, engine, catálogo da IA
  e avaliação. A estimativa é um PR do tamanho do REP-18.
- **Teste de engine:** exporta o PDF e confere que o gráfico virou desenho na página. O texto do título
  é extraível, e um JRXML com `customizerClass` é recusado.
- **Fora do escopo:** crosstab (REP-20, outro ADR), gráficos XY e temporais (uma próxima tarefa, se
  houver demanda) e hyperlink por fatia ou barra.

## Alternativas consideradas

- **Só a origem por coleção.** Seria mais simples, por reaproveitar o REP-18 inteiro. Mas deixaria de
  fora o gráfico de resumo no summary, que é o uso mais comum vindo do Studio.
- **Desenhar o gráfico no front.** Por exemplo, gerar SVG no designer e mandar como imagem. Isso
  quebraria a regra de que o JRXML é a fonte (RFC-001), e o relatório não abriria no Studio.
- **Todos os tipos de uma vez.** Os XY e temporais pedem modelo de dataset próprio (XY, timePeriod,
  timeSeries) e mais casos no validador. Entram depois, se forem pedidos, sem mudar esta decisão.
