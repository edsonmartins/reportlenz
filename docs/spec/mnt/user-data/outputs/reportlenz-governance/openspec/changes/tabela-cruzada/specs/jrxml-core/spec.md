# Spec: jrxml-core (capability) — tabela cruzada (delta)

## ADDED Requirements

### Requirement: tabela cruzada
O core SHALL ler e escrever `<element kind="crosstab">` na forma do `JRXmlWriter` 7.1.1, alimentado por
campo-coleção ou pelas linhas do relatório, com o escopo próprio das células.

#### Scenario: round-trip
- **WHEN** o JRXML traz uma crosstab de coleção no detail
- **THEN** grupos, medidas e células vão para o modelo, a validação passa e a serialização é idêntica

#### Scenario: JRXML do Studio
- **WHEN** a crosstab traz o que o modelo não lê (ordenação por medida, percentual, parâmetro, estilo de célula)
- **THEN** fica guardado e volta no salvar, e a Library lê o mesmo design (G1)

#### Scenario: escopo da célula
- **WHEN** uma célula usa `$F{...}` ou um total `_ALL` de grupo inexistente
- **THEN** o `validateContract` acusa `EXPR_UNKNOWN_REF`

#### Scenario: render real
- **WHEN** a crosstab é preenchida (das linhas e de uma coleção)
- **THEN** os totais por linha, por coluna e o geral saem certos no fill restrito, e o G7 enxerga o bucket e a medida
