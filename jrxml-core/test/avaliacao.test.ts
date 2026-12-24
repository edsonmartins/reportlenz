import { describe, expect, it } from 'vitest';
import type { ImageElement, ReportTemplate, TextField } from '../src/index.js';
import { REFERENCIA_FATURA, parseJrxml, serializeJrxml, validateContract } from '../src/index.js';

/** REP-11: `evaluationTime` e `evaluationGroup` em textField e image. */

function relatorio(corpo: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<field name="cliente" class="java.lang.String"/>
	<group name="porCliente">
		<expression><![CDATA[$F{cliente}]]></expression>
	</group>
${corpo}
</jasperReport>`;
}

function ler(xml: string): ReportTemplate {
  const r = parseJrxml(xml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

const PAGINA_X_DE_Y = `	<pageFooter height="20">
		<element kind="textField" x="0" y="0" width="100" height="20">
			<expression><![CDATA["Página " + $V{PAGE_NUMBER} + " de"]]></expression>
		</element>
		<element kind="textField" x="100" y="0" width="40" height="20" evaluationTime="Report">
			<expression><![CDATA[$V{PAGE_NUMBER}]]></expression>
		</element>
		<element kind="image" x="200" y="0" width="20" height="20" onErrorType="Blank" evaluationTime="Group" evaluationGroup="porCliente">
			<expression><![CDATA["logo.png"]]></expression>
		</element>
	</pageFooter>`;

describe('REP-11 · evaluationTime e evaluationGroup', () => {
  it('lê e escreve no modelo, fora do que é guardado', () => {
    const t = ler(relatorio(PAGINA_X_DE_Y));
    const [agora, total, imagem] = t.bands.pageFooter!.elements as [TextField, TextField, ImageElement];
    expect(agora.evaluationTime).toBeUndefined();
    expect(total.evaluationTime).toBe('Report');
    expect(total.preservado).toBeUndefined();
    expect(imagem).toMatchObject({ evaluationTime: 'Group', evaluationGroup: 'porCliente' });
    expect(imagem.preservado).toBeUndefined();

    const xml = serializeJrxml(t);
    expect(xml).toContain('width="40" height="20" evaluationTime="Report">');
    expect(xml).toContain('onErrorType="Blank" evaluationTime="Group" evaluationGroup="porCliente">');
    expect(ler(xml)).toEqual(t);
    expect(validateContract(t).messages).toEqual([]);
  });

  it('valor fora do JR 7 é erro de parse', () => {
    const r = parseJrxml(
      relatorio(`	<title height="20">
		<element kind="textField" x="0" y="0" width="40" height="20" evaluationTime="Fim">
			<expression><![CDATA[1]]></expression>
		</element>
	</title>`),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatchObject({ code: 'INVALID_ATTRIBUTE', path: 'jasperReport/title/element[0]' });
  });

  it('validação: Group exige grupo existente, e evaluationGroup só vale com Group', () => {
    const base = ler(relatorio(PAGINA_X_DE_Y));
    const comTotal = (patch: Partial<TextField>): ReportTemplate => {
      const footer = base.bands.pageFooter!;
      const total = { ...(footer.elements[1] as TextField), ...patch };
      if (patch.evaluationGroup === undefined) delete total.evaluationGroup;
      return { ...base, bands: { ...base.bands, pageFooter: { ...footer, elements: [footer.elements[0]!, total, footer.elements[2]!] } } };
    };
    const mensagens = (t: ReportTemplate) => validateContract(t).messages.map((m) => m.message);

    expect(mensagens(comTotal({ evaluationTime: 'Group' }))).toEqual([
      'evaluationTime Group exige evaluationGroup (o grupo cujo fim dispara a avaliação)',
    ]);
    expect(mensagens(comTotal({ evaluationTime: 'Group', evaluationGroup: 'naoExiste' }))).toEqual([
      'evaluationGroup referencia grupo inexistente neste escopo: "naoExiste"',
    ]);
    expect(mensagens(comTotal({ evaluationTime: 'Report', evaluationGroup: 'porCliente' }))).toEqual([
      'evaluationGroup só vale com evaluationTime Group',
    ]);
  });

  it('na célula de tabela, os grupos do relatório não valem (o dataset da tabela não tem grupos)', () => {
    const t = structuredClone(REFERENCIA_FATURA);
    const tabela = [t.bands.title, ...t.bands.detail, t.bands.summary]
      .flatMap((b) => b?.elements ?? [])
      .find((e) => e.kind === 'table');
    if (!tabela || tabela.kind !== 'table') throw new Error('a fatura de referência não tem tabela');
    t.bands.groups = [{ name: 'g', expression: '1' }];
    const col = tabela.columns[0]!;
    if (!('detail' in col)) throw new Error('coluna simples esperada');
    const campo = col.detail.elements.find((e) => e.kind === 'textField') as TextField;
    campo.evaluationTime = 'Group';
    campo.evaluationGroup = 'g';
    expect(validateContract(t).messages.map((m) => m.message)).toContain('evaluationGroup referencia grupo inexistente neste escopo: "g"');
  });
});
