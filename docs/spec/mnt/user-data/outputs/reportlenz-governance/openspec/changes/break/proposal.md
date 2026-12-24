# Change: break

## Why
Quebra de página ou de coluna é como se força uma categoria, um cliente ou um bloco a começar numa
página (ou coluna) nova. Hoje `<element kind="break">` é recusado com `UNSUPPORTED_ELEMENT`, e um JRXML do
Studio com quebra não abre. REP-13 (épico REP-2).

## What Changes
- **Modelo:** `BreakElement` (`kind: 'break'`, `breakType?: 'Page' | 'Column'`, no XML o atributo `type`;
  ausente = `Page`, como o `JRXmlWriter` da 7.1.1 emite).
- **Designer:**
  - "Quebra de página" e "Quebra de coluna" na paleta;
  - no canvas, uma linha tracejada vermelha com o tipo escrito acima;
  - "Tipo de quebra" no painel.
- **IA:** o kind entra no catálogo; a avaliação ao vivo ganha o caso "cada categoria numa página nova".
- **ADR-031:** o limite "elementos fora do subconjunto" deixa de citar o `break`.

## Impact
- Affected specs: `elementos` (ADDED: quebra)
- Affected code: `jrxml-core` (model, parse, serialize, validate, ia), `jrxml-designer-react` (canvas,
  palette, props, avaliacoes), `reportlenz-core` (teste).
- Jira: REP-13 (épico REP-2). Sem ADR novo: expansão do subconjunto prevista na RFC-001.
