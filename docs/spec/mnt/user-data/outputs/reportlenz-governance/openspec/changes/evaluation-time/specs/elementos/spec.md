# Spec: elementos (capability) — momento de avaliação (delta)

## ADDED Requirements

### Requirement: evaluationTime em textField e image
O modelo SHALL ler e escrever `evaluationTime` e `evaluationGroup` em textField e image. Ausente, vale
`Now`. A validação SHALL acusar `Group` sem grupo existente no escopo e `evaluationGroup` sem `Group`.

#### Scenario: Página X de Y
- **WHEN** o rodapé tem um campo com `$V{PAGE_NUMBER}` e outro igual com `evaluationTime="Report"`
- **THEN** o PDF mostra em cada página o número dela e o total de páginas

#### Scenario: Fim do grupo
- **WHEN** o usuário escolhe "Fim do grupo" em "Avaliar em"
- **THEN** o campo recebe o primeiro grupo do relatório, que pode ser trocado em "Grupo da avaliação"

#### Scenario: Grupo inválido
- **WHEN** `evaluationGroup` cita um grupo que não existe no escopo (inclusive dentro de célula de tabela)
- **THEN** a validação acusa `INVALID_ATTRIBUTE`
