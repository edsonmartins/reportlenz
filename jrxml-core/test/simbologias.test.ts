import { describe, expect, it } from 'vitest';
import type { BarcodeElement, BarcodeType, ReportTemplate } from '../src/index.js';
import { BARCODES, BARCODES_LINEARES, parseJrxml, serializeJrxml } from '../src/index.js';

/** REP-22: simbologias novas do barcode4j (UPC-A, UPC-E, Codabar, EAN-128 e as postais). */

const NOVAS: BarcodeType[] = ['UPCA', 'UPCE', 'Codabar', 'EAN128', 'RoyalMailCustomer', 'USPSIntelligentMail', 'POSTNET'];

function relatorio(tipo: string, atributos = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<title height="60">
		<element kind="component" x="0" y="0" width="200" height="50">
			<component kind="barcode4j:${tipo}"${atributos}>
				<codeExpression><![CDATA["123"]]></codeExpression>
			</component>
		</element>
	</title>
</jasperReport>
`;
}

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

describe('REP-22 · simbologias novas', () => {
  it.each(NOVAS)('%s: lê, guarda o texto legível e volta idêntico', (tipo) => {
    for (const atributos of ['', ' textPosition="none"', ' textPosition="top"']) {
      const xml = relatorio(tipo, atributos);
      const t = ler(xml);
      const el = t.bands.title!.elements[0] as BarcodeElement;
      expect(el.barcodeType).toBe(tipo);
      expect(el.preservadoDoComponente).toBeUndefined();
      expect(serializeJrxml(t)).toBe(xml);
    }
  });

  it('as novas são lineares e aparecem antes das 2D na lista completa', () => {
    for (const tipo of NOVAS) expect(BARCODES_LINEARES).toContain(tipo);
    expect(BARCODES.slice(-3)).toEqual(['QRCode', 'DataMatrix', 'PDF417']);
    expect(new Set(BARCODES).size).toBe(BARCODES.length);
  });

  it('textPosition segue recusado nas 2D (ADR-023)', () => {
    const r = parseJrxml(relatorio('DataMatrix', ' textPosition="bottom"'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.message).toContain('textPosition só vale para códigos lineares');
  });

  it('kind barcode4j fora do subconjunto continua recusado', () => {
    const r = parseJrxml(relatorio('Code93'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.code).toBe('UNSUPPORTED_ELEMENT');
  });
});
