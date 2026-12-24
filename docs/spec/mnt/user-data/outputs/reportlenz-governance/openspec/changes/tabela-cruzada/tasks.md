# Tasks — tabela-cruzada

- [x] 1.1 ADR-033 aceito; pacote OpenSpec
- [x] 1.2 G7 recusa incrementerFactoryClass/percentageCalculatorClass na medida (PR #47)
- [x] 2.1 Core: modelo `CrosstabElement` e afins; parse e serialize; guardados
- [x] 2.2 Core: validação (origem, escopo das células, nomes, células, classe na medida)
- [x] 2.3 Core: catálogo da IA; resumo dentro do teto de 18k
- [x] 2.4 Testes do core (`test/crosstab.test.ts`) e fixture do Studio (`studio-crosstab.jrxml` → harness)
- [x] 2.5 Engine: `CrosstabTest` (totais no fill restrito; G7) e `PreservadoDoStudioTest` com a crosstab
- [x] 3.1 Designer: grade no canvas, `EditorDeCrosstab`, paleta, mutações, copiloto (crosstab sem células ganha as de dados e total)
- [x] 3.2 Testes do designer (`test/crosstab.test.tsx`) e o JRXML gerado pelo designer compilado e preenchido na Library 7.1.1
- [x] 3.3 Avaliação ao vivo: caso "total por categoria e cliente numa tabela cruzada no summary"
