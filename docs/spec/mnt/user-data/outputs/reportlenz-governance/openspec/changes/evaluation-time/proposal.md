# Change: evaluation-time

## Why
`evaluationTime` é o que faz o "Página X de Y" funcionar: o total de páginas só existe no fim do
relatório. Desde o REP-10 o atributo sobrevive ao round-trip, mas só como conteúdo guardado, sem edição.
REP-11 (épico REP-2).

## What Changes
- **Modelo:** `evaluationTime` (`Now`, `Report`, `Page`, `Column`, `Group`, `Band`, `Auto`, `Master`) e
  `evaluationGroup` em textField e image (`Avaliacao`). Os dois saem da lista do que é guardado (ADR-031).
- **Validação:** `Group` exige `evaluationGroup` de um grupo do escopo (na célula de tabela não há
  grupos); `evaluationGroup` só vale com `Group`.
- **Designer:** "Avaliar em" no painel, com rótulos em português, e "Grupo da avaliação" quando o momento
  é o fim do grupo.
- **IA:** a propriedade entra no catálogo, com a regra do "Página X de Y", e a avaliação ao vivo ganha esse
  caso.

## Impact
- Affected specs: `elementos` (ADDED: momento de avaliação)
- Affected code: `jrxml-core` (model, parse, serialize, validate, ia), `jrxml-designer-react` (props,
  store, avaliacoes), `reportlenz-core` (teste).
- Jira: REP-11 (épico REP-2). Sem ADR novo: expansão do subconjunto prevista na RFC-001 e na regra do
  ADR-031.
