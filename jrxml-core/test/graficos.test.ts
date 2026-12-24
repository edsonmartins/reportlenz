import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChartElement, ReportTemplate } from '../src/index.js';
import { parseJrxml, serializeJrxml, validateContract } from '../src/index.js';

/** REP-19 (ADR-032): gráficos 2D, alimentados por campo-coleção ou pelas linhas do relatório. */

function relatorio(grafico: string, banda: 'summary' | 'detail' | 'title' = 'summary'): string {
  const secao = banda === 'detail' ? `\t<detail>\n\t\t<band height="200">\n${grafico}\n\t\t</band>\n\t</detail>` : `\t<${banda} height="200">\n${grafico}\n\t</${banda}>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<dataset name="itens_ds">
		<field name="produto" class="java.lang.String"/>
		<field name="quantidade" class="java.lang.Long"/>
	</dataset>
	<field name="categoria" class="java.lang.String"/>
	<field name="total" class="java.math.BigDecimal"/>
	<field name="itens" class="java.util.List"/>
	<group name="cat">
		<expression><![CDATA[$F{categoria}]]></expression>
	</group>
${secao}
</jasperReport>
`;
}

const PIZZA = `\t\t<element kind="chart" x="0" y="0" width="250" height="190" evaluationTime="Report" showLegend="false" chartType="pie">
			<titleExpression><![CDATA["Por categoria"]]></titleExpression>
			<dataset kind="pie">
				<series>
					<keyExpression><![CDATA[$F{categoria}]]></keyExpression>
					<valueExpression><![CDATA[$F{total}]]></valueExpression>
				</series>
			</dataset>
			<plot showLabels="true">
				<seriesColor order="0" color="#1F77B4"/>
			</plot>
		</element>`;

const LINHAS_DA_COLECAO = `\t\t\t<element kind="chart" x="0" y="0" width="300" height="110" chartType="line">
				<dataset kind="category">
					<datasetRun subDataset="itens_ds">
						<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression>
					</datasetRun>
					<series>
						<seriesExpression><![CDATA["Quantidade"]]></seriesExpression>
						<categoryExpression><![CDATA[$F{produto}]]></categoryExpression>
						<valueExpression><![CDATA[$F{quantidade}]]></valueExpression>
					</series>
				</dataset>
				<plot/>
			</element>`;

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

const noSummary = (t: ReportTemplate) => t.bands.summary!.elements[0] as ChartElement;
const mensagens = (t: ReportTemplate) => validateContract(t).messages.map((m) => m.message);

describe('REP-19 · gráficos', () => {
  it('pizza das linhas do relatório no summary: lê, valida e volta idêntica', () => {
    const xml = relatorio(PIZZA);
    const t = ler(xml);
    expect(noSummary(t)).toMatchObject({
      kind: 'chart',
      chartType: 'pie',
      titleExpression: '"Por categoria"',
      showLegend: false,
      evaluationTime: 'Report',
      showLabels: true,
      seriesColors: [{ order: 0, color: '#1F77B4' }],
      series: [{ keyExpression: '$F{categoria}', valueExpression: '$F{total}' }],
    });
    expect(noSummary(t).datasetField).toBeUndefined();
    expect(noSummary(t).preservado).toBeUndefined();
    // O subdataset sem uso não volta (só o que alimenta tabela, lista ou gráfico de coleção).
    expect(serializeJrxml(t)).toBe(xml.replace(/\t<dataset name="itens_ds">[\s\S]*?<\/dataset>\n/, ''));
    expect(validateContract(t)).toEqual({ valid: true, messages: [] });
  });

  it('linhas de um campo-coleção: séries no escopo do item', () => {
    const xml = relatorio(LINHAS_DA_COLECAO, 'detail');
    const t = ler(xml);
    const g = t.bands.detail[0]!.elements[0] as ChartElement;
    expect(g).toMatchObject({ chartType: 'line', datasetField: 'itens' });
    expect(t.dataContract.fields.find((f) => f.name === 'itens')?.itemFields?.map((f) => f.name)).toEqual(['produto', 'quantidade']);
    expect(serializeJrxml(t)).toBe(xml);
    expect(validateContract(t).valid).toBe(true);

    // $F{total} é do relatório, não do item.
    const errado = ler(xml.replace('$F{quantidade}]]></valueExpression>', '$F{total}]]></valueExpression>'));
    expect(validateContract(errado).messages.map((m) => m.code)).toContain('EXPR_UNKNOWN_REF');
  });

  it('o JRXML do Studio abre, guarda o que o modelo não lê e volta com os guardados', () => {
    const studio = readFileSync(resolve(__dirname, 'fixtures/studio-graficos.jrxml'), 'utf8');
    const t = ler(studio);
    const barras = t.bands.groups[0]!.footer!.elements[0] as ChartElement;
    expect(barras).toMatchObject({ chartType: 'bar', resetType: 'Group', resetGroup: 'cat', orientation: 'Horizontal' });
    expect(barras.preservado?.atributos).toMatchObject({ titleColor: '#333333' });
    expect(barras.preservadoDoPlot?.filhos?.map((f) => f.tag)).toEqual(['itemLabel']);
    expect(noSummary(t).preservado?.atributos).toMatchObject({ legendPosition: 'Right' });
    expect(validateContract(t)).toEqual({ valid: true, messages: [] });
    const denovo = serializeJrxml(t);
    expect(denovo).toContain('titleColor="#333333"');
    expect(denovo).toContain('<categoryAxisLabelExpression><![CDATA["Produto"]]></categoryAxisLabelExpression>');
    // Idempotente: o segundo ciclo não muda nada.
    expect(serializeJrxml(ler(denovo))).toBe(denovo);
  });

  it('tipo fora do subconjunto é recusado no parse', () => {
    const r = parseJrxml(relatorio(PIZZA.replace('chartType="pie"', 'chartType="pie3D"')));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatchObject({ code: 'UNSUPPORTED_ELEMENT' });
    const semDataset = parseJrxml(relatorio(PIZZA.replace('<dataset kind="pie">', '<dataset kind="category">')));
    expect(semDataset.ok).toBe(false);
  });

  it('acusa o gráfico das linhas fora do resumo e o title sem evaluationTime Report', () => {
    const noDetail = ler(relatorio(PIZZA, 'detail').replace('\t\t<element', '\t\t\t<element'));
    expect(mensagens(noDetail).some((m) => m.startsWith('gráfico das linhas do relatório só vale no summary'))).toBe(true);
    const noTitle = ler(relatorio(PIZZA.replace(' evaluationTime="Report"', ''), 'title'));
    expect(mensagens(noTitle)).toContain('gráfico das linhas do relatório no title ou pageHeader exige evaluationTime Report (senão sai vazio)');
    expect(validateContract(ler(relatorio(PIZZA, 'title'))).valid).toBe(true);
  });

  it('acusa série incoerente com o tipo, resetGroup inexistente e propriedades fora do tipo', () => {
    const t = ler(relatorio(PIZZA));
    const g = noSummary(t);
    const comErros: ChartElement = {
      ...g,
      series: [{ seriesExpression: '"x"', valueExpression: '$F{total}' }],
      orientation: 'Horizontal',
      resetType: 'Group',
      resetGroup: 'nada',
      seriesColors: [{ order: 0, color: 'azul' }],
    };
    const m = mensagens({ ...t, bands: { ...t.bands, summary: { ...t.bands.summary!, elements: [comErros] } } });
    expect(m).toEqual(
      expect.arrayContaining([
        'série do gráfico pie exige keyExpression',
        'seriesExpression não vale no gráfico pie',
        'orientation não vale no gráfico de pizza',
        'resetGroup referencia grupo inexistente: "nada"',
        'cor de série inválida: "azul" (use #RRGGBB)',
      ]),
    );
    const linha: ChartElement = { ...g, chartType: 'line', series: [{ seriesExpression: '"x"', categoryExpression: '$F{categoria}', valueExpression: '$F{total}' }] };
    delete linha.seriesColors;
    expect(mensagens({ ...t, bands: { ...t.bands, summary: { ...t.bands.summary!, elements: [linha] } } })).toEqual([
      'showLabels só vale em pie, bar, stackedBar',
    ]);
  });
});
