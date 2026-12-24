# Spec: designer (capability) — inserir frame, tabela e elipse (delta)

## ADDED Requirements

### Requirement: paleta com frame, tabela e elipse
A paleta "+ Inserir" SHALL oferecer elipse, frame e uma tabela por campo collection do contrato.

#### Scenario: tabela do campo-coleção
- **WHEN** o contrato tem `itens` (collection com `descricao` e `valor`) e o usuário escolhe
  "Tabela de $F{itens}"
- **THEN** entra uma tabela com `datasetField="itens"` e duas colunas (`$F{descricao}`, `$F{valor}` com
  `#,##0.00`), sem problemas de validação

#### Scenario: coleção sem campos de item
- **WHEN** a coleção não declara campos de item
- **THEN** o item da paleta aparece desligado, com "(sem campos de item)"
