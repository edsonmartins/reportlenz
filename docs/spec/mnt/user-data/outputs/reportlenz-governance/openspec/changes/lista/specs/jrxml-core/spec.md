# Spec: jrxml-core (capability) — lista (delta)

## ADDED Requirements

### Requirement: lista alimentada por campo-coleção
O core SHALL ler e escrever, sem perda, o `<component kind="list">` alimentado por um campo-coleção do
contrato, e validar as expressões de dentro no escopo do item.

#### Scenario: round-trip
- **WHEN** o JRXML traz uma lista com `datasetRun` sobre `$F{itens}` e um `<contents>` com elementos
- **THEN** o modelo tem `kind: 'list'`, `datasetField: 'itens'` e os elementos, os campos do dataset
  viram `itemFields` de `itens`, e a serialização é idêntica

#### Scenario: escopo do item
- **WHEN** um elemento da lista usa um campo do mestre ou um campo que o item não tem
- **THEN** o `validateContract` acusa `EXPR_UNKNOWN_REF` no caminho do elemento

#### Scenario: Pull recusado
- **WHEN** a lista é alimentada por algo que não é `$F{...}`
- **THEN** o parse falha com `INVALID_ATTRIBUTE`
