# Spec: elementos (capability) — opções do grupo e do relatório (delta)

## ADDED Requirements

### Requirement: opções do grupo
O modelo SHALL ler e escrever `startNewColumn`, `resetPageNumber`, `reprintHeaderOnEachPage`,
`keepTogether`, `minHeightToStartNewPage` e `footerPosition` em cada grupo. Ausentes valem os padrões do
engine e não são emitidos.

#### Scenario: Library lê o que o core escreve
- **WHEN** o JRXML emitido pelo core traz as seis opções num grupo
- **THEN** o `JRXmlLoader` da 7.1.1 devolve cada uma com o mesmo valor, e o compilador aceita

### Requirement: opções do relatório
O modelo SHALL ler e escrever `whenNoDataType`, `titleNewPage`, `summaryNewPage`,
`summaryWithPageHeaderAndFooter`, `floatColumnFooter` e `ignorePagination`. Com banda noData e sem
`whenNoDataType`, o serializer SHALL emitir `NoDataSection`.

#### Scenario: sem dados
- **WHEN** o relatório não recebe linhas
- **THEN** sem `whenNoDataType` não há páginas; com `AllSectionsNoDetail` sai uma página com o title

#### Scenario: title em página própria
- **WHEN** `titleNewPage="true"`
- **THEN** o title sai sozinho na primeira página, e o detail começa na segunda
