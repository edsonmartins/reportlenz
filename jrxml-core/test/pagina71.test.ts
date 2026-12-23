import { describe, expect, it } from 'vitest';
import { PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA, REFERENCIA_FATURA, CATALOGO_PARA_IA, parseJrxml, serializeJrxml } from '../src/index.js';
import type { ReportTemplate } from '../src/index.js';

/**
 * JRXML 7.1 (ADR-030, REP-8): DPI do template e cor de fundo da página.
 * O XML abaixo é o que a própria Library 7.1.1 emite (`JRXmlWriter`) para
 * um JasperDesign com `setDpi(150)` e a propriedade de cor de fundo.
 */
const DA_LIBRARY_711 = `<jasperReport name="sonda" dpi="150" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30" uuid="bcc8223b-bdf0-4f8f-b7bf-acf14c4bfa3a">
	<property name="net.sf.jasperreports.page.backcolor" value="#FFF5E0"/>
	<title height="20"/>
</jasperReport>`;

function parse(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

describe('jrxml-core · página do JRXML 7.1 (ADR-030)', () => {
  it('lê o dpi e a cor de fundo que a Library 7.1.1 emite', () => {
    const t = parse(DA_LIBRARY_711);
    expect(t.pageFormat.dpi).toBe(150);
    expect(t.properties[PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA]).toBe('#FFF5E0');
  });

  it('escreve dpi logo depois de name, como a Library, e o round-trip é estável', () => {
    const t = parse(DA_LIBRARY_711);
    const xml = serializeJrxml(t);
    expect(xml).toMatch(/<jasperReport name="sonda" dpi="150" /);
    expect(xml).toContain(`<property name="${PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA}" value="#FFF5E0"/>`);
    expect(serializeJrxml(parse(xml))).toBe(xml);
  });

  it('sem dpi, nada muda no XML (templates da 7.0 seguem byte a byte)', () => {
    const xml = serializeJrxml(REFERENCIA_FATURA);
    expect(xml).not.toContain('dpi=');
    expect(parse(xml).pageFormat).not.toHaveProperty('dpi');
  });

  it('dpi não numérico é erro de parse', () => {
    const r = parseJrxml(DA_LIBRARY_711.replace('dpi="150"', 'dpi="alto"'));
    expect(r.ok).toBe(false);
  });

  it('o catálogo da IA conhece o dpi da página', () => {
    expect(JSON.stringify(CATALOGO_PARA_IA)).toContain('dpi');
  });
});
