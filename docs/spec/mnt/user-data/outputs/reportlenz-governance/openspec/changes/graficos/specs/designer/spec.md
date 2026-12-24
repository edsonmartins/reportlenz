# Spec: designer (capability) — gráfico na paleta e no painel (delta)

## ADDED Requirements

### Requirement: gráfico no designer
O designer SHALL inserir gráficos pré-preenchidos a partir do contrato e editá-los no painel. O canvas
SHALL mostrar um marcador rotulado; o gráfico real sai no preview do serviço.

#### Scenario: pizza das linhas
- **WHEN** o usuário escolhe "Pizza das linhas do relatório" com a detail selecionada
- **THEN** a pizza entra no summary com a série do primeiro campo texto e do primeiro numérico

#### Scenario: render real
- **WHEN** o relatório com gráficos é preenchido e exportado
- **THEN** cada gráfico vira desenho no PDF, e um `customizerClass` é recusado pelo G7
