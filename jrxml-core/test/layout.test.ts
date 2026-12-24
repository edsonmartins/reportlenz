import { describe, expect, it } from 'vitest';
import type { ReportTemplate } from '../src/index.js';
import { parseJrxml, serializeJrxml } from '../src/index.js';

/** REP-12: positionType, stretchType, removeLineWhenBlank e printRepeatedValues em todo elemento. */

function relatorio(corpo: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<field name="obs" class="java.lang.String"/>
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

const FATURA_COM_OBS = `			<element kind="textField" x="0" y="0" width="300" height="15" textAdjust="StretchHeight" removeLineWhenBlank="true" printRepeatedValues="false">
				<expression><![CDATA[$F{obs}]]></expression>
			</element>
			<element kind="staticText" x="0" y="20" width="300" height="15" positionType="Float">
				<text><![CDATA[Total]]></text>
			</element>
			<element kind="rectangle" x="0" y="0" width="555" height="60" stretchType="ContainerHeight"/>
			<element kind="line" x="400" y="0" width="0" height="60" positionType="FixRelativeToBottom" stretchType="ElementGroupBottom"/>`;

describe('REP-12 · posição e esticamento', () => {
  it('lê e escreve os quatro atributos em qualquer kind, fora do que é guardado', () => {
    const t = ler(relatorio(FATURA_COM_OBS));
    const [obs, total, moldura, linha] = t.bands.detail[0]!.elements;
    expect(obs).toMatchObject({ removeLineWhenBlank: true, printRepeatedValues: false });
    expect(total).toMatchObject({ positionType: 'Float' });
    expect(moldura).toMatchObject({ stretchType: 'ContainerHeight' });
    expect(linha).toMatchObject({ positionType: 'FixRelativeToBottom', stretchType: 'ElementGroupBottom' });
    for (const el of [obs, total, moldura, linha]) expect(el?.preservado).toBeUndefined();

    const xml = serializeJrxml(t);
    expect(xml).toContain('height="15" removeLineWhenBlank="true" printRepeatedValues="false" textAdjust="StretchHeight">');
    expect(xml).toContain('height="15" positionType="Float">');
    expect(xml).toContain('<element kind="rectangle" x="0" y="0" width="555" height="60" stretchType="ContainerHeight"/>');
    expect(ler(xml)).toEqual(t);
  });

  it('ausentes continuam ausentes (padrões do engine)', () => {
    const t = ler(
      relatorio(`			<element kind="staticText" x="0" y="0" width="100" height="15">
				<text><![CDATA[A]]></text>
			</element>`),
    );
    const el = t.bands.detail[0]!.elements[0]!;
    for (const prop of ['positionType', 'stretchType', 'removeLineWhenBlank', 'printRepeatedValues']) expect(el).not.toHaveProperty(prop);
    expect(serializeJrxml(t)).not.toMatch(/positionType|stretchType|removeLineWhenBlank|printRepeatedValues/);
  });

  it('valor fora do JR 7 é erro, inclusive os RelativeTo* que o loader da 7.x recusa', () => {
    for (const attr of ['positionType="Flutuante"', 'stretchType="RelativeToTallestObject"', 'stretchType="RelativeToBandHeight"']) {
      const r = parseJrxml(relatorio(`			<element kind="staticText" x="0" y="0" width="100" height="15" ${attr}><text><![CDATA[A]]></text></element>`));
      expect(r.ok, attr).toBe(false);
      if (!r.ok) expect(r.errors[0]?.code).toBe('INVALID_ATTRIBUTE');
    }
  });
});
