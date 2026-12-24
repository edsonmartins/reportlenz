# Tasks — simbologias-de-barcode

- [x] 1.1 Pacote OpenSpec e emenda do ADR-023
- [x] 2.1 Core: `BarcodeType`, `BARCODES`, `BARCODES_LINEARES`; parser derivado de `BARCODES`
- [x] 2.2 Core: catálogo da IA (enum e regra do `textPosition`)
- [x] 2.3 Testes do core (`test/simbologias.test.ts`): round-trip com e sem texto legível, 2D recusa,
      kind fora do subconjunto recusado
- [x] 3.1 Designer: "Tipo de barcode" com `BARCODES` e nomes legíveis
- [x] 3.2 Designer: amostras do preview para as simbologias novas
- [x] 3.3 Testes do designer (`painelProps`, `dadosDeExemplo`)
- [x] 4.1 Engine: `SimbologiasTest` (fill e PDF das sete; UPC-A, UPC-E, Codabar e EAN-128 lidos pelo ZXing)
- [x] 5.1 Avaliação ao vivo: caso "código GS1-128 do lote no rodapé"
