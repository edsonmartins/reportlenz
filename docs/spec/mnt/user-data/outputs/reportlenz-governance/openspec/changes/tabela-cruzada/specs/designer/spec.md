# Spec: designer (capability) — tabela cruzada (delta)

## ADDED Requirements

### Requirement: tabela cruzada no designer
O designer SHALL mostrar a crosstab como a grade que o engine monta (aproximação rotulada) e editar
grupos, medidas, totais e o conteúdo das células no painel.

#### Scenario: inserir da paleta
- **WHEN** o usuário escolhe "Tabela cruzada de $F{coleção}"
- **THEN** a crosstab entra com o primeiro campo texto na linha, o segundo na coluna, Sum do primeiro numérico e os totais no fim
