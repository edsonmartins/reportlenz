# Spec: jrxml-core (capability) — gráficos 2D (delta)

## ADDED Requirements

### Requirement: gráficos 2D
O core SHALL ler e escrever `<element kind="chart">` dos tipos pie, bar, stackedBar, line e area, na forma
do `JRXmlWriter` 7.1.1, alimentado por campo-coleção ou pelas linhas do relatório, e recusar os demais tipos.

#### Scenario: round-trip
- **WHEN** o JRXML traz uma pizza das linhas no summary e linhas de um campo-coleção no detail
- **THEN** os dois vão para o modelo, a validação passa e a serialização é idêntica

#### Scenario: JRXML do Studio
- **WHEN** o gráfico traz atributos e filhos fora do modelo (titleColor, legendPosition, itemLabel, eixo)
- **THEN** ficam guardados e voltam no salvar, e a Library lê o mesmo design (G1)

#### Scenario: gráfico incoerente
- **WHEN** a série não bate com o tipo, o resetGroup não existe, ou o gráfico das linhas está numa banda
  em que sairia vazio
- **THEN** o `validateContract` acusa `INVALID_ATTRIBUTE`
