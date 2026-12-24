# Spec: elementos (capability) — preservar o que o modelo não conhece (delta)

## ADDED Requirements

### Requirement: Round-trip sem perda do que o modelo não conhece
O parse SHALL guardar, no nó de origem, os atributos e elementos filhos que o modelo não lê, e o
serializer SHALL devolvê-los no mesmo nó. Um atributo que o modelo emite SHALL vencer o guardado de mesmo
nome. O designer e o copiloto SHALL NOT editar o guardado.

#### Scenario: JRXML do Studio aberto e salvo
- **WHEN** um JRXML do Studio com `evaluationTime`, `positionType`, `<box>`, hyperlink, `uuid`, opções de
  grupo e `<lastPageFooter>` passa por parse → serialize
- **THEN** o salvo traz cada um deles de volta, e a Library 7.1.1 lê o original e o salvo como o mesmo
  design

#### Scenario: Edição no designer
- **WHEN** o usuário move ou altera um elemento que tem conteúdo guardado
- **THEN** o conteúdo guardado continua no salvo, e o painel lista o que veio no arquivo como não editável

#### Scenario: Colar
- **WHEN** um elemento com `uuid` guardado é colado
- **THEN** a cópia leva o resto do guardado, sem o `uuid` (nem o dos filhos)

#### Scenario: Copiloto
- **WHEN** o copiloto tenta gravar ou apagar `preservado`
- **THEN** a ferramenta recusa sem tocar no documento

#### Scenario: Gates continuam valendo
- **WHEN** o conteúdo guardado traz `<query>` ou `<import>`, ou uma expressão que cita o que o contrato não
  declara
- **THEN** o parse recusa o Pull, o G7 recusa o `<import>` e o `validateContract` aponta a referência
