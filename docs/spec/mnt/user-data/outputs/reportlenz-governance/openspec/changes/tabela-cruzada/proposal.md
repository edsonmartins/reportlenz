# Change: tabela-cruzada

## Why
A tabela cruzada (crosstab) com grupos de linha e de coluna, medidas e totais é a última peça do épico
REP-3. Um `kind="crosstab"` vindo do Studio era recusado no parse. REP-20, decidido no ADR-033.

## What Changes
Entrega em três PRs (ADR-033 §6):

1. **G7 da medida (PR #47):** `incrementerFactoryClass` e `percentageCalculatorClass` em medida de
   crosstab passam a ser recusados. Era um achado que já existia.
2. **Core e engine (este PR):**
   - **modelo:** `CrosstabElement`, com:
     - grupos de linha e de coluna (até 3 de cada), bucket com classe Java fiel ao JRXML, ordem e
       posição do total;
     - medidas (Sum, Count, DistinctCount, Average, Lowest, Highest, First, Nothing);
     - células de dados e de total, e o canto (`headerCell`);
     - conteúdo de célula só com staticText, textField, line, rectangle e frame;
   - **origem:** campo-coleção (`datasetRun`) ou linhas do relatório (`<dataset/>`), esta só no
     summary e no rodapé de grupo;
   - **escopo das células:** só as variáveis da crosstab (`$V{grupo}`, `$V{medida}` e os totais `_ALL`).
     O `$F` ali sai como erro, como no compile da Library;
   - **validação:** nomes únicos, célula repetida, total de grupo inexistente, classe instanciada na
     medida;
   - **total sem célula:** a Library completa sozinha a célula de total que falta, como o compile
     confirmou, então o validador não exige essa célula. Esse é um ajuste ao texto do ADR-033 §3;
   - **guardado (ADR-031):** `orderByExpression`, `comparatorExpression`, `percentageType`,
     `<parameter>` da crosstab, `repeatColumnHeaders`, estilo e borda de célula;
   - **catálogo da IA:** `crosstab`, `crosstabGroup`, `crosstabMeasure`, `crosstabCell` e
     `crosstabContents`. O resumo coube em 17.992 caracteres enxugando descrições, e o teto de 18 mil
     ficou como estava.
3. **Designer e avaliação (PR 3):**
   - grade de amostra no canvas;
   - `EditorDeCrosstab` no painel: origem, campo e total dos grupos, campo e cálculo da medida, expressão
     das células;
   - paleta com "Tabela cruzada das linhas do relatório" e "Tabela cruzada de $F{coleção}";
   - resumo no contexto do copiloto;
   - caso da avaliação ao vivo.
   A largura do elemento é a da coluna da página e nunca encolhe: a Library usa essa largura como espaço
   da grade.

## Impact
- Affected specs: `jrxml-core` (ADDED: tabela cruzada), `designer` (ADDED, no PR 3)
- Affected code:
  - `jrxml-core`: model, parse, serialize, validate, ia, emit-fixtures;
  - `reportlenz-core`: VerificadorDeExpressoes (PR #47) e testes.
- Jira: REP-20 (épico REP-3).
