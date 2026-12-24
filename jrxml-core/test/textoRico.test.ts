import { describe, expect, it } from 'vitest';
import type { ImageElement, ReportTemplate, StaticText, TextField } from '../src/index.js';
import { parseJrxml, serializeJrxml, validateContract } from '../src/index.js';

/** REP-21: markup, paragraph e hyperlink/âncora/marcador, com os nomes do JRXML 7. */

function relatorio(corpo: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<parameter name="logo" class="java.lang.String"/>
	<field name="codigo" class="java.lang.String"/>
	<field name="secao" class="java.lang.String"/>
	<title height="80">
${corpo}
	</title>
</jasperReport>
`;
}

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

const elementos = (t: ReportTemplate) => t.bands.title!.elements;

const CAMPO = `		<element kind="textField" x="0" y="0" width="300" height="20" markup="html" linkType="Reference" linkTarget="Blank" bookmarkLevel="1">
			<paragraph lineSpacing="Proportional" lineSpacingSize="1.5" firstLineIndent="10" leftIndent="5" rightIndent="3" spacingBefore="2" spacingAfter="4" tabStopWidth="40">
				<tabStop position="50" alignment="Right"/>
				<tabStop position="120"/>
			</paragraph>
			<expression><![CDATA["<b>Pedido</b> " + $F{codigo}]]></expression>
			<anchorNameExpression><![CDATA[$F{secao}]]></anchorNameExpression>
			<hyperlinkReferenceExpression><![CDATA["https://exemplo.invalid/p/" + $F{codigo}]]></hyperlinkReferenceExpression>
			<hyperlinkTooltipExpression><![CDATA["Abrir o pedido"]]></hyperlinkTooltipExpression>
		</element>
		<element kind="staticText" x="0" y="20" width="300" height="20" markup="styled">
			<paragraph lineSpacing="Double"/>
			<text><![CDATA[<style isBold="true">Total</style>]]></text>
		</element>
		<element kind="image" x="0" y="40" width="40" height="40" linkType="LocalAnchor">
			<expression><![CDATA[$P{logo}]]></expression>
			<hyperlinkAnchorExpression><![CDATA["topo"]]></hyperlinkAnchorExpression>
		</element>`;

describe('REP-21 · texto rico e hyperlink', () => {
  it('lê markup, paragraph com tabulações e hyperlink, sem guardar nada, e volta idêntico', () => {
    const xml = relatorio(CAMPO);
    const t = ler(xml);
    const [campo, texto, imagem] = elementos(t) as [TextField, StaticText, ImageElement];
    expect(campo).toMatchObject({
      markup: 'html',
      linkType: 'Reference',
      linkTarget: 'Blank',
      bookmarkLevel: 1,
      anchorNameExpression: '$F{secao}',
      hyperlinkTooltipExpression: '"Abrir o pedido"',
      paragraph: {
        lineSpacing: 'Proportional',
        lineSpacingSize: 1.5,
        firstLineIndent: 10,
        tabStopWidth: 40,
        tabStops: [{ position: 50, alignment: 'Right' }, { position: 120 }],
      },
    });
    expect(texto).toMatchObject({ markup: 'styled', paragraph: { lineSpacing: 'Double' } });
    expect(imagem).toMatchObject({ linkType: 'LocalAnchor', hyperlinkAnchorExpression: '"topo"' });
    for (const el of [campo, texto, imagem]) expect(el.preservado).toBeUndefined();
    expect(serializeJrxml(t)).toBe(xml);
    expect(validateContract(t)).toEqual({ valid: true, messages: [] });
  });

  it('guarda o desconhecido do <paragraph> (ADR-031)', () => {
    const xml = relatorio(`		<element kind="staticText" x="0" y="0" width="300" height="20">
			<paragraph lineSpacing="Single" x-novo="1"/>
			<text><![CDATA[A]]></text>
		</element>`);
    const t = ler(xml);
    expect((elementos(t)[0] as StaticText).paragraph).toEqual({ lineSpacing: 'Single', preservado: { atributos: { 'x-novo': '1' } } });
    expect(serializeJrxml(t)).toBe(xml);
  });

  it('expressões de link no escopo do contrato', () => {
    const t = ler(relatorio(CAMPO.replace('$F{secao}', '$F{inexistente}')));
    expect(validateContract(t).messages.map((m) => m.code)).toEqual(['EXPR_UNKNOWN_REF']);
  });

  it('tipo de link sem a expressão que usa, e marcador sem âncora, acusam', () => {
    const t = ler(relatorio(`		<element kind="textField" x="0" y="0" width="300" height="20" linkType="LocalPage" bookmarkLevel="2">
			<expression><![CDATA["x"]]></expression>
		</element>
		<element kind="image" x="0" y="40" width="40" height="40" linkType="RemoteAnchor">
			<expression><![CDATA[$P{logo}]]></expression>
			<hyperlinkReferenceExpression><![CDATA["https://exemplo.invalid/doc.pdf"]]></hyperlinkReferenceExpression>
		</element>`));
    expect(validateContract(t).messages.map((m) => m.message)).toEqual([
      'hyperlink LocalPage exige hyperlinkPageExpression',
      'bookmarkLevel exige anchorNameExpression (o marcador aponta para a âncora)',
      'hyperlink RemoteAnchor exige hyperlinkAnchorExpression',
    ]);
  });

  it('valores fora do subconjunto são recusados no parse', () => {
    for (const [atributo, valor] of [
      ['markup', 'xhtml'],
      ['linkType', 'Custom'],
      ['linkTarget', 'Custom'],
    ]) {
      const r = parseJrxml(relatorio(`		<element kind="textField" x="0" y="0" width="300" height="20" ${atributo}="${valor}">
			<expression><![CDATA["x"]]></expression>
		</element>`));
      expect(r.ok, `${atributo}=${valor}`).toBe(false);
    }
  });
});
