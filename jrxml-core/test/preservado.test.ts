import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ReportTemplate, TextField } from '../src/index.js';
import { parseJrxml, serializeJrxml, validateContract } from '../src/index.js';

/**
 * REP-10: o que o JRXML traz e o modelo não conhece volta no salvar. A prova na Library 7.1.1 (os
 * dois arquivos lidos como o mesmo design) é o PreservadoDoStudioTest do render-service, sobre o
 * que o `emit:fixtures` grava a partir deste mesmo fixture.
 */
const STUDIO = readFileSync(new URL('./fixtures/studio-preservado.jrxml', import.meta.url), 'utf8');

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(`parse falhou: ${JSON.stringify(r.errors, null, 2)}`);
  return r.value;
}

function relatorio(corpo: string, raiz = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30"${raiz}>
${corpo}
</jasperReport>`;
}

describe('REP-10 · JRXML do Studio abre e salva sem perder o que o modelo não conhece', () => {
  const modelo = ler(STUDIO);
  const salvo = serializeJrxml(modelo);

  it('o salvo traz de volta cada atributo e elemento que o modelo não lê', () => {
    for (const trecho of [
      'uuid="5f0c2a9e-1b7d-4c3e-9a51-0d2e8f6b7c10"',
      'language="java"',
      'whenNoDataType="AllSectionsNoDetail"',
      'whenResourceMissingType="Empty"',
      'summaryWithPageHeaderAndFooter="true"',
      '<import><![CDATA[java.text.NumberFormat]]></import>',
      'markup="styled" blankWhenNull="true"',
      '<paragraph lineSpacing="Proportional" lineSpacingSize="1.1"/>',
      '<pen lineWidth="1.0" lineColor="#B00020"/>',
      'forPrompting="false"',
      '<property name="com.jaspersoft.studio.parameter.label" value="Título"/>',
      '<property name="com.jaspersoft.studio.field.label" value="Cliente"/>',
      'incrementType="Report"',
      'reprintHeaderOnEachPage="true" keepTogether="true"',
      '<property name="com.jaspersoft.studio.layout"',
      'printRepeatedValues="false"',
      'positionType="Float" stretchType="ElementGroupHeight" removeLineWhenBlank="true" markup="styled" evaluationTime="Report" uuid="1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f" hyperlinkType="Reference" hyperlinkTarget="Blank"',
      '<hyperlinkReferenceExpression><![CDATA["https://exemplo.invalid/pedidos?c=" + $F{codigo}]]></hyperlinkReferenceExpression>',
      '<box padding="2">',
      '<bottomPen lineWidth="1.0" lineColor="#333333"/>',
      '<paragraph lineSpacing="Single"/>',
      'textPosition="bottom" moduleWidth="1.0"',
      '<pen lineWidth="0.25" lineColor="#999999"/>',
      'uuid="7c8d9e0f-1a2b-4c3d-4e5f-6a7b8c9d0e1f"',
      '<property name="com.jaspersoft.studio.components.table.model.column.name" value="Descrição"/>',
      '<columnHeader height="20" rowSpan="1">',
      '<lastPageFooter height="20">',
      '<text><![CDATA[Fim do pedido]]></text>',
    ]) {
      expect(salvo).toContain(trecho);
    }
  });

  it('abrir de novo o salvo dá o mesmo modelo, e salvar de novo, o mesmo XML', () => {
    const reaberto = ler(salvo);
    expect(reaberto).toEqual(modelo);
    expect(serializeJrxml(reaberto)).toBe(salvo);
  });

  it('o guardado fica no nó de onde veio, fora das propriedades que o designer edita', () => {
    const titulo = modelo.bands.title?.elements[0] as TextField;
    expect(titulo.kind).toBe('textField');
    // REP-11, REP-12 e REP-21: lidos pelo modelo, saíram do guardado.
    expect(titulo).toMatchObject({ evaluationTime: 'Report', positionType: 'Float', stretchType: 'ElementGroupHeight', removeLineWhenBlank: true });
    expect(titulo).toMatchObject({ markup: 'styled', paragraph: { lineSpacing: 'Single' } });
    expect(titulo.hyperlinkReferenceExpression).toBe('"https://exemplo.invalid/pedidos?c=" + $F{codigo}');
    // hyperlinkType/hyperlinkTarget são os nomes antigos; no JR 7 são linkType/linkTarget. Seguem guardados.
    expect(titulo.preservado?.atributos).toEqual({
      uuid: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
      hyperlinkType: 'Reference',
      hyperlinkTarget: 'Blank',
    });
    expect(titulo.preservado?.filhos?.map((f) => f.tag)).toEqual(['property', 'box']);
    expect(modelo.preservado?.filhos?.map((f) => f.tag)).toEqual(['import', 'lastPageFooter']);
    // REP-14: opções do grupo e do relatório são lidas pelo modelo.
    expect(modelo.bands.groups[0]).toMatchObject({ keepTogether: true, reprintHeaderOnEachPage: true });
    expect(modelo.bands.groups[0]?.preservado).toBeUndefined();
    expect(modelo.pageFormat).toMatchObject({ whenNoDataType: 'AllSectionsNoDetail', summaryWithPageHeaderAndFooter: true });
    expect(modelo.preservado?.atributos).not.toHaveProperty('whenNoDataType');
  });

  it('o template do Studio passa no validateContract, inclusive as expressões guardadas', () => {
    expect(validateContract(modelo).messages).toEqual([]);
  });
});

describe('REP-10 · regras do que é guardado', () => {
  it('editar o elemento mantém o guardado, e o que o modelo emite vence um atributo guardado de mesmo nome', () => {
    const t = ler(
      relatorio(`	<title height="40">
		<element kind="staticText" x="0" y="0" width="100" height="20" hyperlinkType="Reference">
			<text><![CDATA[A]]></text>
		</element>
	</title>`),
    );
    const el = t.bands.title?.elements[0];
    if (!el) throw new Error('sem elemento');
    // Estado vindo de fora (ex.: rascunho antigo) com um atributo que o modelo também emite.
    const editado = { ...el, bounds: { ...el.bounds, x: 30 }, preservado: { atributos: { ...el.preservado?.atributos, x: '999' } } };
    const xml = serializeJrxml({ ...t, bands: { ...t.bands, title: { ...t.bands.title!, elements: [editado] } } });
    expect(xml).toContain('x="30"');
    expect(xml).not.toContain('x="999"');
    expect(xml).toContain('hyperlinkType="Reference"');
  });

  it('whenNoDataType: o derivado da banda noData fica ausente; outro valor vai para o modelo', () => {
    const comNoData = ler(relatorio('	<noData height="20"/>', ' whenNoDataType="NoDataSection"'));
    expect(comNoData.preservado).toBeUndefined();
    expect(comNoData.pageFormat).not.toHaveProperty('whenNoDataType');
    const semNoData = ler(relatorio('', ' whenNoDataType="AllSectionsNoDetail"'));
    expect(semNoData.preservado).toBeUndefined();
    expect(semNoData.pageFormat.whenNoDataType).toBe('AllSectionsNoDetail');
  });

  it('texto e atributos guardados sobrevivem a caracteres especiais e a "]]>"', () => {
    const t = ler(
      relatorio(`	<title height="40">
		<element kind="staticText" x="0" y="0" width="100" height="20">
			<text><![CDATA[A]]></text>
			<property name="p" value="a &quot;b&quot; &amp; &lt;c&gt;"/>
			<propertyExpression name="q"><![CDATA["x ]]]]><![CDATA[> y" + 1 < 2]]></propertyExpression>
		</element>
	</title>`),
    );
    const xml = serializeJrxml(t);
    expect(ler(xml)).toEqual(t);
    const filhos = t.bands.title?.elements[0]?.preservado?.filhos ?? [];
    expect(filhos[0]?.atributos?.value).toBe('a "b" & <c>');
    expect(filhos[1]?.texto).toBe('"x ]]> y" + 1 < 2');
  });

  it('o gate anti-Pull continua valendo dentro do que seria guardado', () => {
    const r = parseJrxml(relatorio('	<lastPageFooter height="20"><query language="sql"><![CDATA[select 1]]></query></lastPageFooter>'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toContain('CONTRACT_PULL_FORBIDDEN');
  });

  it('expressão guardada que cita o que o contrato não declara é apontada pelo validateContract', () => {
    const t = ler(
      relatorio(`	<title height="40">
		<element kind="staticText" x="0" y="0" width="100" height="20" hyperlinkType="Reference">
			<text><![CDATA[A]]></text>
			<hyperlinkReferenceExpression><![CDATA["u" + $F{naoDeclarado}]]></hyperlinkReferenceExpression>
		</element>
	</title>`),
    );
    const mensagens = validateContract(t).messages;
    expect(mensagens).toHaveLength(1);
    expect(mensagens[0]).toMatchObject({ code: 'EXPR_UNKNOWN_REF', path: 'bands/title/elements[0]/preservado/hyperlinkReferenceExpression' });
  });

  it('JRXML só com o que o modelo conhece não ganha nada guardado', () => {
    const t = ler(relatorio('	<title height="40"/>'));
    expect(t.preservado).toBeUndefined();
    expect(t.bands.title?.preservado).toBeUndefined();
  });
});
