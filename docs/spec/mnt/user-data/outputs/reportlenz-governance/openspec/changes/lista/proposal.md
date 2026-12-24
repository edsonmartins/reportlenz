# Change: lista

## Why
O Studio oferece o componente `jr:list`: um bloco de layout livre que se repete por item de uma
coleção. A tabela cobre o caso em grade, mas não o de cartões, endereços ou itens com várias linhas.
Um JRXML do Studio com lista não abria no ReportLenz. REP-18 (épico REP-3).

## What Changes
- **Modelo:** `ListElement` (`kind: 'list'`) com `datasetField`, `contentsHeight`, `contentsWidth?`,
  `printOrder?` (`Vertical` | `Horizontal`), `ignoreWidth?`, `elements` e o guardado do componente e
  do `contents` (ADR-031).
- **Push (ADR-003), como a tabela:** o `datasetRun` aponta para um campo-coleção do contrato via
  `$F{...}`; o `<dataset>` vira os `itemFields` da coleção. O parser compartilha essa ligação com a
  tabela (`lerCampoDaColecao`).
- **Dialeto:** a forma que o `JRXmlWriter` da 7.1.1 emite: `printOrder` no `<component>`,
  `<ignoreWidth>` como filho e `<contents width height>`.
- **Validação:** as expressões de dentro só enxergam os `itemFields`; coleção ausente ou de outro tipo
  acusa; Horizontal exige `contentsWidth`; com a grade multi-registro ativa a lista é recusada, como a
  tabela (ADR-015, V1).
- **Catálogo da IA:** objeto `list` (o copiloto insere lista com `inserir_elemento`).
- **Designer:** paleta "Lista de $F{coleção}" (um campo por item, lado a lado); canvas com rótulo de
  aproximação; painel com coleção, ordem, altura e largura da repetição, "Usar a largura da página" e
  "+ campo do item".
- **G7:** o `JRExpressionCollector` da Library já coleta as expressões do componente; o `ListaTest`
  prova a recusa.

## Impact
- Affected specs: `jrxml-core` (ADDED: lista), `designer` (ADDED: lista na paleta e no painel)
- Affected code: `jrxml-core` (model, parse, serialize, validate, ia), `jrxml-designer-react`
  (palette, canvas, props, copiloto, avaliação), `reportlenz-core` (teste).
- Jira: REP-18 (épico REP-3). Avaliação ao vivo: caso novo "descrições dos itens numa lista no summary".
