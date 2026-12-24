# Change: posicao-e-esticamento

## Why
Em faturas e comprovantes com texto variável, o que está abaixo de um campo que estica precisa descer,
as molduras precisam acompanhar a banda e as linhas vazias precisam sumir. Desde o REP-10 os quatro
atributos que fazem isso sobreviviam ao round-trip só como conteúdo guardado, sem edição. REP-12 (épico
REP-2).

## What Changes
- **Modelo:** `positionType` (`FixRelativeToTop`, `Float`, `FixRelativeToBottom`), `stretchType`
  (`NoStretch`, `ContainerHeight`, `ContainerBottom`, `ElementGroupHeight`, `ElementGroupBottom`),
  `removeLineWhenBlank` e `printRepeatedValues` em todo elemento (`ElementBase`). Os quatro saem da lista
  do que é guardado (ADR-031). Os `RelativeTo*` antigos, que o loader da 7.x recusa, são erro de parse.
- **Designer:** "Posição ao esticar", "Esticar", "Remover linha se vazio" e "Repetir valores iguais" no
  painel. O valor padrão do engine remove o atributo, e o XML fica limpo.
- **IA:** as quatro propriedades entram no catálogo; a avaliação ao vivo ganha o caso "elementos descem
  quando o nome cresce".

## Impact
- Affected specs: `elementos` (ADDED: posição e esticamento)
- Affected code: `jrxml-core` (model, parse, serialize, ia), `jrxml-designer-react` (props, store,
  avaliacoes), `reportlenz-core` (teste).
- Jira: REP-12 (épico REP-2). Sem ADR novo: expansão do subconjunto prevista na RFC-001 e na regra do
  ADR-031.
