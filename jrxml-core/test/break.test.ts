import { describe, expect, it } from 'vitest';
import type { BreakElement, ReportTemplate } from '../src/index.js';
import { parseJrxml, serializeJrxml, validateContract } from '../src/index.js';

/** REP-13: `<element kind="break">` de página e de coluna. */

function relatorio(corpo: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" columnCount="2" pageWidth="595" pageHeight="842" columnWidth="270" columnSpacing="15" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<detail>
		<band height="60">
${corpo}
		</band>
	</detail>
</jasperReport>`;
}

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

const QUEBRAS = `			<element kind="break" x="0" y="20" width="270" height="1"/>
			<element kind="break" x="0" y="40" width="270" height="1" type="Column"/>`;

describe('REP-13 · break', () => {
  it('lê e escreve as quebras de página (padrão) e de coluna, sem guardar nada', () => {
    const t = ler(relatorio(QUEBRAS));
    const [pagina, coluna] = t.bands.detail[0]!.elements as BreakElement[];
    expect(pagina).toEqual({ kind: 'break', bounds: { x: 0, y: 20, width: 270, height: 1 } });
    expect(coluna).toEqual({ kind: 'break', bounds: { x: 0, y: 40, width: 270, height: 1 }, breakType: 'Column' });

    const xml = serializeJrxml(t);
    expect(xml).toContain(QUEBRAS);
    expect(ler(xml)).toEqual(t);
    expect(validateContract(t)).toEqual({ valid: true, messages: [] });
  });

  it('a quebra dentro de frame e com printWhen também faz o round-trip', () => {
    const t = ler(
      relatorio(`			<element kind="frame" x="0" y="0" width="270" height="60">
				<element kind="break" x="0" y="30" width="270" height="1">
					<printWhenExpression><![CDATA[$V{REPORT_COUNT} % 10 == 0]]></printWhenExpression>
				</element>
			</element>`),
    );
    expect(ler(serializeJrxml(t))).toEqual(t);
  });

  it('tipo fora de Page e Column é erro', () => {
    const r = parseJrxml(relatorio('			<element kind="break" x="0" y="20" width="270" height="1" type="Section"/>'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatchObject({ code: 'INVALID_ATTRIBUTE' });
  });
});
