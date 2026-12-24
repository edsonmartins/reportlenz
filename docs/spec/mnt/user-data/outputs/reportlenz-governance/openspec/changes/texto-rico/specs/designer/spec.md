# Spec: designer (capability) — painel de texto e link (delta)

## ADDED Requirements

### Requirement: texto rico e link no painel
O painel SHALL editar marcação, entrelinha e recuos de staticText e textField, e o link, a âncora e o
marcador de textField e image, mostrando só as expressões que o tipo de link usa.

#### Scenario: link URL
- **WHEN** o usuário escolhe o link "URL" num campo
- **THEN** aparecem "URL do link" e "Abrir em", e sem a URL o validador acusa o link morto

#### Scenario: render real
- **WHEN** o relatório com link, marcador e markup é exportado para PDF
- **THEN** o PDF tem a anotação com a URL de cada registro, o marcador no sumário e o texto sem as tags
