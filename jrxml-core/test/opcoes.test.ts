import { describe, expect, it } from 'vitest';
import type { ReportTemplate } from '../src/index.js';
import { parseJrxml, serializeJrxml } from '../src/index.js';

/** REP-14: opções do grupo e do relatório. */

const RAIZ =
  'whenNoDataType="AllSectionsNoDetail" ignorePagination="true" titleNewPage="true" summaryNewPage="true" summaryWithPageHeaderAndFooter="true" floatColumnFooter="true"';
const GRUPO =
  'name="porCliente" startNewColumn="true" startNewPage="true" resetPageNumber="true" reprintHeaderOnEachPage="true" minHeightToStartNewPage="60" footerPosition="StackAtBottom" keepTogether="true"';

function relatorio(raiz: string, grupo: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" ${raiz} leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<field name="cliente" class="java.lang.String"/>
	<group ${grupo}>
		<expression><![CDATA[$F{cliente}]]></expression>
	</group>
</jasperReport>`;
}

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

describe('REP-14 · opções do grupo e do relatório', () => {
  it('lê as doze opções para o modelo, sem guardar nada', () => {
    const t = ler(relatorio(RAIZ, GRUPO));
    expect(t.pageFormat).toMatchObject({
      whenNoDataType: 'AllSectionsNoDetail',
      ignorePagination: true,
      titleNewPage: true,
      summaryNewPage: true,
      summaryWithPageHeaderAndFooter: true,
      floatColumnFooter: true,
    });
    expect(t.bands.groups[0]).toMatchObject({
      startNewColumn: true,
      startNewPage: true,
      resetPageNumber: true,
      reprintHeaderOnEachPage: true,
      minHeightToStartNewPage: 60,
      footerPosition: 'StackAtBottom',
      keepTogether: true,
    });
    expect(t.preservado).toBeUndefined();
    expect(t.bands.groups[0]?.preservado).toBeUndefined();
  });

  it('escreve na ordem do JRXmlWriter e o round-trip fecha', () => {
    const t = ler(relatorio(RAIZ, GRUPO));
    const xml = serializeJrxml(t);
    expect(xml).toContain(`<group ${GRUPO}>`);
    expect(xml).toContain('whenNoDataType="AllSectionsNoDetail" leftMargin="20"');
    expect(xml).toContain('bottomMargin="30" ignorePagination="true" titleNewPage="true" summaryNewPage="true" summaryWithPageHeaderAndFooter="true" floatColumnFooter="true">');
    expect(ler(xml)).toEqual(t);
  });

  it('ausentes ficam ausentes; com banda noData, NoDataSection continua derivado', () => {
    const t = ler(relatorio('', 'name="porCliente"'));
    expect(serializeJrxml(t)).not.toMatch(/whenNoDataType|ignorePagination|NewPage|keepTogether|footerPosition|minHeight/);

    const comNoData = { ...t, bands: { ...t.bands, noData: { height: 20, splitType: 'Stretch' as const, elements: [] } } };
    expect(serializeJrxml(comNoData)).toContain('whenNoDataType="NoDataSection"');
    const explicito = { ...comNoData, pageFormat: { ...comNoData.pageFormat, whenNoDataType: 'BlankPage' as const } };
    expect(serializeJrxml(explicito)).toContain('whenNoDataType="BlankPage"');
  });

  it('valores fora do JR 7 são erro', () => {
    for (const [raiz, grupo] of [
      ['whenNoDataType="Nada"', 'name="g"'],
      ['', 'name="g" footerPosition="Rodape"'],
      ['', 'name="g" minHeightToStartNewPage="muito"'],
    ] as const) {
      const r = parseJrxml(relatorio(raiz, grupo));
      expect(r.ok, `${raiz} ${grupo}`).toBe(false);
    }
  });
});
