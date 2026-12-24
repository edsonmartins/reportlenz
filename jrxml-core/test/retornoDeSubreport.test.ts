import { describe, expect, it } from 'vitest';
import type { ReportTemplate, SubreportElement } from '../src/index.js';
import { parseJrxml, serializeJrxml, validateContract } from '../src/index.js';

/** REP-15: `<returnValue>` do subreport. */

const RETORNOS = `				<returnValue toVariable="total_geral" calculation="Sum" subreportVariable="total"/>
				<returnValue toVariable="ultimo" subreportVariable="nome"/>`;

function relatorio(retornos: string, variaveis = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<field name="itens" class="java.util.List"/>
	<variable name="total_geral" class="java.math.BigDecimal" calculation="System"/>
	<variable name="ultimo" class="java.lang.String" calculation="System"/>${variaveis}
	<detail>
		<band height="30">
			<element kind="subreport" x="0" y="0" width="555" height="30">
				<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression>
				<expression><![CDATA["repo:itens"]]></expression>
${retornos}
			</element>
		</band>
	</detail>
</jasperReport>`;
}

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

const subreport = (t: ReportTemplate) => t.bands.detail[0]!.elements[0] as SubreportElement;

describe('REP-15 · returnValue do subreport', () => {
  it('lê e escreve os retornos, na forma do JRXmlWriter da 7.1.1', () => {
    const t = ler(relatorio(RETORNOS));
    expect(subreport(t).returnValues).toEqual([
      { subreportVariable: 'total', toVariable: 'total_geral', calculation: 'Sum' },
      { subreportVariable: 'nome', toVariable: 'ultimo' },
    ]);
    expect(subreport(t).preservado).toBeUndefined();

    const xml = serializeJrxml(t);
    expect(xml).toContain(RETORNOS);
    expect(ler(xml)).toEqual(t);
    expect(validateContract(t)).toEqual({ valid: true, messages: [] });
  });

  it('sem retornos, nada muda', () => {
    const t = ler(relatorio(''));
    expect(subreport(t)).not.toHaveProperty('returnValues');
    expect(serializeJrxml(t)).not.toContain('returnValue');
  });

  it('retorno para variável inexistente ou do engine é acusado', () => {
    const t = ler(
      relatorio(`				<returnValue toVariable="nao_existe" subreportVariable="total"/>
				<returnValue toVariable="PAGE_NUMBER" subreportVariable="total"/>`),
    );
    const v = validateContract(t);
    expect(v.valid).toBe(false);
    expect(v.messages.map((m) => [m.path, m.message])).toEqual([
      ['bands/detail[0]/elements[0]/returnValues[0]', 'returnValue para variável não declarada no relatório: "nao_existe"'],
      ['bands/detail[0]/elements[0]/returnValues[1]', 'returnValue para variável não declarada no relatório: "PAGE_NUMBER"'],
    ]);
  });

  it('retorno sem os dois nomes ou com cálculo inválido é erro de parse', () => {
    for (const r of ['<returnValue toVariable="total_geral"/>', '<returnValue toVariable="total_geral" subreportVariable="t" calculation="Soma"/>']) {
      expect(parseJrxml(relatorio(`				${r}`)).ok, r).toBe(false);
    }
  });
});
