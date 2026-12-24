# Spec: elementos (capability) — quebra (delta)

## ADDED Requirements

### Requirement: break de página e de coluna
O modelo SHALL ler e escrever `<element kind="break">` com `type` `Page` (padrão, omitido) ou `Column`,
em qualquer banda e dentro de frame. Outro `type` SHALL ser recusado com `INVALID_ATTRIBUTE`.

#### Scenario: quebra de página no detail
- **WHEN** o detail tem um texto acima e outro abaixo de uma quebra de página e o relatório tem duas linhas
- **THEN** o PDF tem três páginas, e o texto de baixo de cada linha abre a página seguinte

#### Scenario: quebra de coluna
- **WHEN** o relatório tem duas colunas e o detail tem uma quebra de coluna entre dois textos
- **THEN** o texto de baixo sai na segunda coluna, na mesma altura do de cima

#### Scenario: designer
- **WHEN** o usuário insere "Quebra de página" pela paleta e troca o tipo para "Coluna"
- **THEN** o canvas mostra "quebra de coluna" e o JRXML salvo traz `type="Column"`
