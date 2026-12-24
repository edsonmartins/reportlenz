# Spec: elementos (capability) — posição e esticamento (delta)

## ADDED Requirements

### Requirement: atributos de layout em todo elemento
O modelo SHALL ler e escrever `positionType`, `stretchType`, `removeLineWhenBlank` e
`printRepeatedValues` em qualquer elemento. Ausentes, valem os padrões do engine e não são emitidos.
Valores fora do JR 7 SHALL ser recusados com `INVALID_ATTRIBUTE`.

#### Scenario: texto que estica
- **WHEN** um campo com `textAdjust="StretchHeight"` cresce, o elemento abaixo tem `positionType="Float"` e
  a moldura tem `stretchType="ContainerHeight"`
- **THEN** no PDF o elemento abaixo desce o quanto o campo cresceu e a moldura cresce o mesmo tanto

#### Scenario: linha vazia e valor repetido
- **WHEN** um campo com `removeLineWhenBlank="true"` sai vazio e um campo com `printRepeatedValues="false"`
  repete o valor da linha anterior
- **THEN** a banda perde a faixa do campo vazio e o valor repetido não é reimpresso

#### Scenario: padrão volta a limpar o XML
- **WHEN** o usuário volta um atributo ao padrão no painel
- **THEN** o atributo some do JRXML salvo
