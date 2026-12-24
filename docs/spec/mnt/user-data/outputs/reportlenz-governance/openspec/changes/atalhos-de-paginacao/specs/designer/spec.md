# Spec: designer (capability) — atalhos de paginação e data (delta)

## ADDED Requirements

### Requirement: atalhos de paginação e data na paleta
A paleta SHALL oferecer número da página, total de páginas, "Página X de Y" e data e hora atuais, prontos
para o pipeline restrito.

#### Scenario: Página X de Y
- **WHEN** o usuário insere "Página X de Y" no pageFooter de um relatório de várias páginas
- **THEN** cada página do PDF mostra "Página N de T", com T igual ao total de páginas

#### Scenario: data e hora
- **WHEN** o usuário insere "Data e hora atuais"
- **THEN** o PDF mostra o momento do render no formato `dd/MM/yyyy HH:mm`
