# Spec: jrxml-core (capability) — simbologias de código de barras (delta)

## MODIFIED Requirements

### Requirement: simbologias de código de barras
O core SHALL ler e escrever, sem perda, os componentes `barcode4j:` Code128, Code39, EAN13, EAN8,
Interleaved2Of5, UPCA, UPCE, Codabar, EAN128, RoyalMailCustomer, USPSIntelligentMail, POSTNET, QRCode,
DataMatrix e PDF417. Kinds `barcode4j:` fora dessa lista SHALL ser recusados com `UNSUPPORTED_ELEMENT`.

#### Scenario: simbologia nova com texto legível
- **WHEN** o JRXML traz `<component kind="barcode4j:UPCA" textPosition="top">`
- **THEN** o modelo tem `barcodeType: 'UPCA'` e `textPosition: 'top'`, e a serialização é idêntica

#### Scenario: 2D com texto legível
- **WHEN** o JRXML traz `textPosition` num `barcode4j:DataMatrix`
- **THEN** o parse falha com `INVALID_ATTRIBUTE` (ADR-023)
