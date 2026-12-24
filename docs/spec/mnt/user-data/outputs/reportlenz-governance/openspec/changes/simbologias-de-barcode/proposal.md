# Change: simbologias-de-barcode

## Why
O barcode4j do JR 7.1.1 oferece simbologias que o subconjunto recusava: UPC-A e UPC-E (varejo), Codabar
(bibliotecas, bancos de sangue), EAN-128/GS1-128 (logística, com AIs) e as postais Royal Mail, USPS
Intelligent Mail e POSTNET. Um JRXML do Studio com qualquer uma delas não abria. REP-22 (épico REP-3).

## What Changes
- **Modelo:** `BarcodeType` ganha `UPCA`, `UPCE`, `Codabar`, `EAN128`, `RoyalMailCustomer`,
  `USPSIntelligentMail` e `POSTNET` (o nome é o sufixo do kind `barcode4j:<nome>`). Nova constante
  `BARCODES` (todas, lineares primeiro) exportada pelo core; o parser deriva dela o mapa de kinds.
- **ADR-023 (emenda):** as sete entram em `BARCODES_LINEARES` e aceitam `textPosition`.
- **Catálogo da IA:** enum de simbologias atualizado; a regra do `textPosition` passa a citar as 2D.
- **Designer:** o "Tipo de barcode" lista todas, com nomes legíveis ("UPC-A", "EAN-128 (GS1-128)", …);
  o preview gera amostra válida para cada simbologia nova.

## Impact
- Affected specs: `jrxml-core` (MODIFIED: simbologias de código de barras), `designer` (MODIFIED:
  tipo de barcode e dados de exemplo)
- Affected code: `jrxml-core` (model, parse, ia), `jrxml-designer-react` (props, preview, avaliação),
  `reportlenz-core` (teste), ADR-023.
- Jira: REP-22 (épico REP-3). Avaliação ao vivo: caso novo "código GS1-128 do lote no rodapé".
