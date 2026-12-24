import { describe, expect, it } from 'vitest';
import type { ListElement, ReportTemplate } from '../src/index.js';
import { parseJrxml, serializeJrxml, validateContract } from '../src/index.js';

/** REP-18: `<component kind="list">` em modo Push, alimentado por campo-coleção do contrato. */

function relatorio(componente: string, conteudo = '', extraContents = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<dataset name="itens_ds">
		<field name="descricao" class="java.lang.String"/>
		<field name="quantidade" class="java.lang.Long"/>
	</dataset>
	<field name="cliente" class="java.lang.String"/>
	<field name="itens" class="java.util.List"/>
	<detail>
		<band height="60">
			<element kind="component" x="0" y="0" width="300" height="20">
				<component kind="list"${componente}>
					<datasetRun subDataset="itens_ds">
						<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression>
					</datasetRun>
					<contents width="150" height="20"${extraContents}>
${conteudo || `						<element kind="textField" x="0" y="0" width="150" height="20">
							<expression><![CDATA[$F{descricao}]]></expression>
						</element>`}
					</contents>
				</component>
			</element>
		</band>
	</detail>
</jasperReport>
`;
}

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

const lista = (t: ReportTemplate) => t.bands.detail[0]!.elements[0] as ListElement;

describe('REP-18 · lista', () => {
  it('lê a lista, liga o dataset aos itemFields da coleção e volta idêntica', () => {
    const xml = relatorio('');
    const t = ler(xml);
    expect(lista(t)).toMatchObject({ kind: 'list', datasetField: 'itens', contentsHeight: 20, contentsWidth: 150 });
    expect(lista(t).elements).toHaveLength(1);
    expect(lista(t).preservadoDoComponente).toBeUndefined();
    expect(lista(t).preservadoDoConteudo).toBeUndefined();
    expect(t.dataContract.fields.find((f) => f.name === 'itens')?.itemFields?.map((f) => f.name)).toEqual(['descricao', 'quantidade']);
    expect(serializeJrxml(t)).toBe(xml);
    expect(validateContract(t)).toEqual({ valid: true, messages: [] });
  });

  it('Horizontal com ignoreWidth: printOrder no componente e ignoreWidth como filho, na forma do JRXmlWriter', () => {
    const xml = relatorio(' printOrder="Horizontal"').replace(
      '\t\t\t\t\t<datasetRun',
      '\t\t\t\t\t<ignoreWidth>true</ignoreWidth>\n\t\t\t\t\t<datasetRun',
    );
    const t = ler(xml);
    expect(lista(t)).toMatchObject({ printOrder: 'Horizontal', ignoreWidth: true });
    expect(serializeJrxml(t)).toBe(xml);
  });

  it('guarda o desconhecido do componente e do contents (ADR-031)', () => {
    const xml = relatorio(' printOrder="Vertical" x-novo="1"', '', ' x-conteudo="2"');
    const t = ler(xml);
    expect(lista(t).preservadoDoComponente).toEqual({ atributos: { 'x-novo': '1' } });
    expect(lista(t).preservadoDoConteudo).toEqual({ atributos: { 'x-conteudo': '2' } });
    expect(serializeJrxml(t)).toBe(xml);
  });

  it('valida no escopo do item: campo do mestre e campo inexistente acusam', () => {
    const conteudo = `						<element kind="textField" x="0" y="0" width="75" height="20">
							<expression><![CDATA[$F{cliente}]]></expression>
						</element>
						<element kind="textField" x="75" y="0" width="75" height="20">
							<expression><![CDATA[$F{preco}]]></expression>
						</element>`;
    const r = validateContract(ler(relatorio('', conteudo)));
    expect(r.valid).toBe(false);
    expect(r.messages.map((m) => m.path)).toEqual(['bands/detail[0]/elements[0]/elements[0]', 'bands/detail[0]/elements[0]/elements[1]']);
    expect(r.messages.every((m) => m.code === 'EXPR_UNKNOWN_REF')).toBe(true);
  });

  it('Horizontal sem largura da repetição acusa', () => {
    const t = ler(relatorio(' printOrder="Horizontal"'));
    const semLargura: ReportTemplate = structuredClone(t);
    delete (semLargura.bands.detail[0]!.elements[0] as ListElement).contentsWidth;
    expect(validateContract(semLargura).messages.map((m) => m.message)).toEqual(['lista horizontal exige a largura de cada repetição (contentsWidth)']);
  });

  it('coleção ausente ou de tipo errado acusa', () => {
    const t = ler(relatorio(''));
    const errado: ReportTemplate = { ...t, bands: { ...t.bands, detail: [{ ...t.bands.detail[0]!, elements: [{ ...lista(t), datasetField: 'cliente' }] }] } };
    expect(validateContract(errado).messages[0]!.message).toBe('lista exige campo do tipo collection; "cliente" é "string"');
    const ausente: ReportTemplate = { ...t, bands: { ...t.bands, detail: [{ ...t.bands.detail[0]!, elements: [{ ...lista(t), datasetField: 'nada' }] }] } };
    expect(validateContract(ausente).messages[0]!.message).toBe('lista referencia campo-coleção $F{nada} não declarado no contrato');
  });

  it('sem <contents> ou alimentada por parâmetro é recusada no parse', () => {
    const semContents = relatorio('').replace(/\t+<contents[\s\S]*<\/contents>\n/, '');
    const r1 = parseJrxml(semContents);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.errors[0]!.message).toBe('lista sem <contents>');

    const pull = relatorio('').replace('($F{itens})', '($P{itens})');
    const r2 = parseJrxml(pull);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.errors[0]!.message).toContain('lista deve ser alimentada por campo-coleção do contrato');
  });
});
