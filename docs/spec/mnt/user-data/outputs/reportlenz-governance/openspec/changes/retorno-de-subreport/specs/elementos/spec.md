# Spec: elementos (capability) — retorno de subreport (delta)

## ADDED Requirements

### Requirement: returnValue do subreport
O modelo SHALL ler e escrever `<returnValue subreportVariable toVariable calculation?>` no subreport. A
validação SHALL acusar `toVariable` que não seja variável declarada do relatório.

#### Scenario: total dos pedidos
- **WHEN** cada linha do relatório roda o sub-relatório dos itens, que soma `total`, e o retorno leva
  `total` para `total_geral` (System) com `calculation="Sum"`
- **THEN** o summary mostra a soma dos totais de todas as execuções (10,50 + 4,50 + 100,00 = 115,00)

#### Scenario: variável que não existe
- **WHEN** um retorno aponta para uma variável que não está no contrato ou para `PAGE_NUMBER`
- **THEN** a validação acusa `EXPR_UNKNOWN_REF` no caminho do retorno
