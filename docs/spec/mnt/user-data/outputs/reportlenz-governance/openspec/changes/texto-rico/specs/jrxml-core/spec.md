# Spec: jrxml-core (capability) — texto rico e hyperlink (delta)

## ADDED Requirements

### Requirement: texto rico e hyperlink
O core SHALL ler e escrever, sem perda, `markup` e `<paragraph>` de staticText e textField, e
hyperlink, âncora e marcador de textField e image, com os nomes do JRXML 7.

#### Scenario: round-trip
- **WHEN** o JRXML traz `markup="html"`, `linkType="Reference"`, `bookmarkLevel="1"`, um `<paragraph>`
  com tabulações e as expressões de âncora e link
- **THEN** tudo vai para o modelo, nada fica guardado, e a serialização é idêntica

#### Scenario: link incoerente
- **WHEN** um elemento tem `linkType="LocalPage"` sem `hyperlinkPageExpression`, ou `bookmarkLevel` sem
  `anchorNameExpression`
- **THEN** o `validateContract` acusa `INVALID_ATTRIBUTE`
