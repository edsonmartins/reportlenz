import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CrosstabElement, ReportTemplate } from '../src/index.js';
import { parseJrxml, serializeJrxml, validateContract, variaveisDaCrosstab } from '../src/index.js';

/** REP-20 (ADR-033): tabela cruzada, alimentada por campo-coleção ou pelas linhas do relatório. */

const celula = (expr: string, w: number) => `
						<element kind="textField" x="0" y="0" width="${w}" height="20">
							<expression><![CDATA[${expr}]]></expression>
						</element>`;

function crosstab(dados: string, campoLinha: string, campoColuna: string, campoValor: string, celulaDeDados = '$V{soma}'): string {
  return `			<element kind="crosstab" x="0" y="0" width="555" height="80">
${dados}
				<rowGroup name="linha" totalPosition="End" width="100">
					<bucket class="java.lang.String">
						<expression><![CDATA[$F{${campoLinha}}]]></expression>
					</bucket>
					<header>${celula('$V{linha}', 100)}
					</header>
				</rowGroup>
				<columnGroup name="coluna" height="20">
					<bucket order="Descending" class="java.lang.String">
						<expression><![CDATA[$F{${campoColuna}}]]></expression>
					</bucket>
					<header>${celula('$V{coluna}', 60)}
					</header>
				</columnGroup>
				<measure name="soma" calculation="Sum" class="java.math.BigDecimal">
					<expression><![CDATA[$F{${campoValor}}]]></expression>
				</measure>
				<cell width="60" height="20">
					<contents>${celula(celulaDeDados, 60)}
					</contents>
				</cell>
				<cell width="60" height="20" rowTotalGroup="linha">
					<contents>${celula('$V{soma_linha_ALL}', 60)}
					</contents>
				</cell>
			</element>`;
}

const DA_COLECAO = `				<dataset>
					<datasetRun subDataset="itens_ds">
						<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression>
					</datasetRun>
				</dataset>`;

function relatorio(elemento: string, banda: 'summary' | 'detail' = 'detail'): string {
  const secao = banda === 'detail' ? `\t<detail>\n\t\t<band height="90">\n${elemento}\n\t\t</band>\n\t</detail>` : `\t<summary height="90">\n${elemento}\n\t</summary>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<dataset name="itens_ds">
		<field name="produto" class="java.lang.String"/>
		<field name="loja" class="java.lang.String"/>
		<field name="valor" class="java.math.BigDecimal"/>
	</dataset>
	<field name="categoria" class="java.lang.String"/>
	<field name="mes" class="java.lang.String"/>
	<field name="total" class="java.math.BigDecimal"/>
	<field name="itens" class="java.util.List"/>
${secao}
</jasperReport>
`;
}

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

const doDetail = (t: ReportTemplate) => t.bands.detail[0]!.elements[0] as CrosstabElement;
const mensagens = (t: ReportTemplate) => validateContract(t).messages.map((m) => m.message);

describe('REP-20 · tabela cruzada', () => {
  it('da coleção: lê, liga os itemFields, valida e volta idêntica', () => {
    const xml = relatorio(crosstab(DA_COLECAO, 'produto', 'loja', 'valor'));
    const t = ler(xml);
    const x = doDetail(t);
    expect(x).toMatchObject({
      kind: 'crosstab',
      datasetField: 'itens',
      rowGroups: [{ name: 'linha', bucketExpression: '$F{produto}', bucketClass: 'java.lang.String', totalPosition: 'End', size: 100 }],
      columnGroups: [{ name: 'coluna', order: 'Descending', size: 20 }],
      measures: [{ name: 'soma', calculation: 'Sum', valueExpression: '$F{valor}', valueClass: 'java.math.BigDecimal' }],
    });
    expect(x.cells).toHaveLength(2);
    expect(x.cells[1]).toMatchObject({ rowTotalGroup: 'linha' });
    expect(x.preservado).toBeUndefined();
    expect(serializeJrxml(t)).toBe(xml);
    expect(validateContract(t)).toEqual({ valid: true, messages: [] });
  });

  it('das linhas do relatório no summary, com <dataset/> vazio', () => {
    const xml = relatorio(crosstab('\t\t\t\t<dataset/>', 'categoria', 'mes', 'total'), 'summary');
    const t = ler(xml);
    expect((t.bands.summary!.elements[0] as CrosstabElement).datasetField).toBeUndefined();
    const escrito = serializeJrxml(t);
    expect(escrito).toContain('<dataset/>');
    expect(serializeJrxml(ler(escrito))).toBe(escrito);
    expect(validateContract(t).valid).toBe(true);
    // No detail, a crosstab das linhas sairia uma por registro: o validador recusa.
    const noDetail = ler(relatorio(crosstab('\t\t\t\t<dataset/>', 'categoria', 'mes', 'total')));
    expect(mensagens(noDetail).some((m) => m.startsWith('tabela cruzada das linhas do relatório só vale no summary'))).toBe(true);
  });

  it('dentro da célula só valem as variáveis da crosstab', () => {
    expect(variaveisDaCrosstab(doDetail(ler(relatorio(crosstab(DA_COLECAO, 'produto', 'loja', 'valor')))))).toEqual([
      'linha',
      'coluna',
      'soma',
      'soma_linha_ALL',
      'soma_coluna_ALL',
      'soma_linha_coluna_ALL',
    ]);
    const comCampo = ler(relatorio(crosstab(DA_COLECAO, 'produto', 'loja', 'valor', '$F{valor}')));
    expect(validateContract(comCampo).messages).toContainEqual(expect.objectContaining({ code: 'EXPR_UNKNOWN_REF' }));
    const comTotalErrado = ler(relatorio(crosstab(DA_COLECAO, 'produto', 'loja', 'valor', '$V{soma_nada_ALL}')));
    expect(validateContract(comTotalErrado).valid).toBe(false);
    // O bucket lê o item da coleção, não o relatório.
    const bucketErrado = ler(relatorio(crosstab(DA_COLECAO, 'categoria', 'loja', 'valor')));
    expect(validateContract(bucketErrado).messages).toContainEqual(expect.objectContaining({ code: 'EXPR_UNKNOWN_REF' }));
  });

  it('o JRXML do Studio abre, guarda o que o modelo não lê e volta com os guardados', () => {
    const studio = readFileSync(resolve(__dirname, 'fixtures/studio-crosstab.jrxml'), 'utf8');
    const t = ler(studio);
    const resumo = t.bands.summary!.elements[0] as CrosstabElement;
    expect(resumo.preservado?.atributos).toMatchObject({ repeatColumnHeaders: 'false' });
    expect(resumo.preservado?.filhos?.map((f) => f.tag)).toEqual(['parameter']);
    expect(resumo.rowGroups[0]!.preservadoDoBucket?.filhos?.map((f) => f.tag)).toEqual(['orderByExpression']);
    expect(resumo.measures[0]!.preservado?.atributos).toEqual({ percentageType: 'GrandTotal' });
    expect(resumo.cells[1]!.contents.preservado?.atributos).toMatchObject({ mode: 'Opaque', backcolor: '#EEEEEE' });
    expect(validateContract(t)).toEqual({ valid: true, messages: [] });
    const denovo = serializeJrxml(t);
    expect(denovo).toContain('<orderByExpression><![CDATA[$V{soma}]]></orderByExpression>');
    expect(denovo).toContain('percentageType="GrandTotal"');
    expect(serializeJrxml(ler(denovo))).toBe(denovo);
  });

  it('recusa no parse elemento fora do subconjunto na célula e classe desconhecida', () => {
    const comTabela = relatorio(crosstab(DA_COLECAO, 'produto', 'loja', 'valor')).replace(
      '<contents>',
      '<contents>\n<element kind="break" x="0" y="0" width="1" height="1"/>',
    );
    const r = parseJrxml(comTabela);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.message).toContain('break não é suportado dentro de célula de tabela cruzada');
    const classe = parseJrxml(relatorio(crosstab(DA_COLECAO, 'produto', 'loja', 'valor')).replace('class="java.math.BigDecimal">', 'class="com.exemplo.Dinheiro">'));
    expect(classe.ok).toBe(false);
  });

  it('acusa célula repetida, total de grupo inexistente, nome repetido e classe instanciada na medida', () => {
    const t = ler(relatorio(crosstab(DA_COLECAO, 'produto', 'loja', 'valor')));
    const x = doDetail(t);
    const errado: CrosstabElement = {
      ...x,
      measures: [{ ...x.measures[0]!, name: 'linha', preservado: { atributos: { incrementerFactoryClass: 'x.Fabrica' } } }],
      cells: [x.cells[0]!, x.cells[0]!, { ...x.cells[1]!, rowTotalGroup: 'nada' }],
    };
    const m = mensagens({ ...t, bands: { ...t.bands, detail: [{ ...t.bands.detail[0]!, elements: [errado] }] } });
    expect(m).toEqual(
      expect.arrayContaining([
        'nome repetido entre grupos e medidas da tabela cruzada: "linha"',
        'célula repetida na tabela cruzada (mesmos rowTotalGroup e columnTotalGroup)',
        'rowTotalGroup referencia grupo de linha inexistente: "nada"',
        'incrementerFactoryClass não permitido (medida linha)',
      ]),
    );
  });
});
