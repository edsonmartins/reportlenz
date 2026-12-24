# Spec: designer (capability) — lista na paleta e no painel (delta)

## ADDED Requirements

### Requirement: lista na paleta e no painel
A paleta SHALL oferecer uma lista por campo-coleção do contrato, e o painel SHALL editar coleção,
ordem, tamanho da repetição e campos do item.

#### Scenario: lista pela paleta
- **WHEN** o usuário escolhe "Lista de $F{itens}"
- **THEN** entra uma lista com um `$F{campo}` por campo do item, válida, rotulada como aproximação no
  canvas

#### Scenario: render real
- **WHEN** o relatório com a lista é renderizado com dois pedidos de 3 e 1 itens
- **THEN** o PDF repete o bloco por item, empilhado no Vertical e lado a lado no Horizontal
