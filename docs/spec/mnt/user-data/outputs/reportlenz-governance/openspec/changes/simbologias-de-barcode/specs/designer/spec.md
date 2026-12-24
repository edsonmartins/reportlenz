# Spec: designer (capability) — tipo de barcode e dados de exemplo (delta)

## MODIFIED Requirements

### Requirement: tipo de barcode
O painel SHALL oferecer todas as simbologias do core, com nome legível, e manter o "Texto legível" ao
trocar entre lineares.

#### Scenario: trocar para UPC-A
- **WHEN** o usuário troca um Code128 "sem texto" para UPC-A
- **THEN** o elemento vira `UPCA` e continua "sem texto"

### Requirement: dados de exemplo para código de barras
O preview SHALL gerar, para cada simbologia, um valor que o barcode4j aceita.

#### Scenario: amostras das simbologias novas
- **WHEN** um campo alimenta um UPC-A, UPC-E, Codabar, EAN-128 ou código postal
- **THEN** a amostra preenche e exporta no render restrito; as de varejo e o EAN-128 são lidos de volta
  pelo ZXing
