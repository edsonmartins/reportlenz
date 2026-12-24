# Change: opcoes-de-grupo-e-relatorio

## Why
Repetir o cabeçalho do grupo em cada página, manter o grupo junto, reiniciar a numeração, decidir o que sai
quando não há dados, deixar o title ou o summary em página própria: são opções do dia a dia no Studio que o
modelo não lia. As do Studio sobreviviam ao round-trip só como conteúdo guardado (REP-10), e o
`whenNoDataType` só saía derivado da banda noData. REP-14 (épico REP-2).

## What Changes
- **Grupo:** `startNewColumn`, `resetPageNumber`, `reprintHeaderOnEachPage`, `keepTogether`,
  `minHeightToStartNewPage` e `footerPosition` (`Normal`, `StackAtBottom`, `ForceAtBottom`,
  `CollateAtBottom`).
- **Relatório:** `whenNoDataType` (`NoPages`, `BlankPage`, `AllSectionsNoDetail`, `NoDataSection`),
  `titleNewPage`, `summaryNewPage`, `summaryWithPageHeaderAndFooter`, `floatColumnFooter` e
  `ignorePagination`.
  - Ficam no `PageFormat`, como o `dpi` (ADR-030): são atributos da raiz. Assim ganham o painel da página,
    o objeto do catálogo e o `definir_pagina` do copiloto.
  - `whenNoDataType` ausente com banda noData continua saindo `NoDataSection`. O parser não grava esse
    valor derivado, e o round-trip fecha.
- Todas saem da lista do que é guardado (ADR-031), na ordem de atributos do `JRXmlWriter` da 7.1.1.
- **Designer:**
  - quatro caixas, "Altura mín." e "Rodapé do grupo" em cada grupo;
  - seção "Relatório" na aba Página, com "Sem dados" e cinco caixas;
  - aviso quando "A banda noData" é escolhida sem a banda.
  - O valor padrão do engine remove o atributo.
- **IA:** as opções entram no catálogo; `definir_grupo` ganha `opcoes_json`; a avaliação ao vivo ganha o
  caso "cabeçalho do grupo repetido e grupo junto".

## Impact
- Affected specs: `elementos` (ADDED: opções do grupo e do relatório)
- Affected code: `jrxml-core` (model, parse, serialize, ia), `jrxml-designer-react` (props, store,
  copiloto, avaliacoes), `reportlenz-core` (teste).
- Jira: REP-14 (épico REP-2). Sem ADR novo: expansão do subconjunto prevista na RFC-001 e na regra do
  ADR-031.
