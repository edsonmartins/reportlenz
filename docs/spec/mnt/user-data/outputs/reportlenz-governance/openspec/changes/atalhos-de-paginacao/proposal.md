# Change: atalhos-de-paginacao

## Why
"Página X de Y", número da página e data de emissão estão em quase todo relatório, e o Studio os oferece
prontos (Composite Elements). Com o `evaluationTime` no modelo (REP-11), dá para oferecer o mesmo na paleta.
REP-17 (épico REP-2).

## What Changes
- **Paleta:** seção "Paginação e data" no "+ Inserir":
  - "Número da página": `$V{PAGE_NUMBER}`;
  - "Total de páginas": `$V{PAGE_NUMBER}` com `evaluationTime="Report"`;
  - "Página X de Y": frame com dois campos, `"Página " + $V{PAGE_NUMBER} + " de"` à direita e
    `" " + $V{PAGE_NUMBER}` avaliado no fim do relatório;
  - "Data e hora atuais": `new java.util.Date()` com `dd/MM/yyyy HH:mm`.

## Impact
- Affected specs: `designer` (ADDED: atalhos de paginação e data)
- Affected code: `jrxml-designer-react` (palette, designer), `reportlenz-core` (teste).
- Jira: REP-17 (épico REP-2). Sem mudança no core, no catálogo nem nas ferramentas do copiloto; a
  avaliação ao vivo não se aplica.
