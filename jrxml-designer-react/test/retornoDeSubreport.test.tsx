import { MantineProvider } from '@mantine/core';
import type { ReportTemplate, SubreportElement } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { executarFerramenta } from '../src/copiloto/ferramentas';
import { useCanvasStore } from '../src/store/canvasStore';
import type { CaminhoDeElemento } from '../src/store/documentoStore';
import { useDocumentoStore, validarDocumento } from '../src/store/documentoStore';
import { definirRetornosDoSubreport } from '../src/store/mutacoes';

/** REP-15 no designer: retornos do sub-relatório no painel, na mutação e no copiloto. */
function xml(variaveis: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<field name="itens" class="java.util.List"/>${variaveis}
	<detail>
		<band height="30">
			<element kind="subreport" x="0" y="0" width="555" height="30">
				<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression>
				<expression><![CDATA["repo:itens"]]></expression>
			</element>
		</band>
	</detail>
</jasperReport>`;
}
const COM_VARIAVEL = `
	<variable name="total_geral" class="java.math.BigDecimal" calculation="System"/>`;

function relatorio(variaveis = COM_VARIAVEL): ReportTemplate {
  const r = parseJrxml(xml(variaveis));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const SUB: CaminhoDeElemento = { banda: { tipo: 'detail', indice: 0 }, indice: 0 };
const sub = (t: ReportTemplate | null | undefined) => t?.bands.detail[0]?.elements[0] as SubreportElement;

describe('REP-15 · retornos do sub-relatório no designer', () => {
  beforeAll(() => {
    // O Combobox do Mantine rola até a opção selecionada; o jsdom não tem scrollIntoView.
    if (!('scrollIntoView' in Element.prototype)) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  });

  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  it('definirRetornosDoSubreport grava a lista e, vazia, remove', () => {
    const t = definirRetornosDoSubreport(SUB, [{ subreportVariable: 'total', toVariable: 'total_geral', calculation: 'Sum' }])(relatorio());
    expect(serializeJrxml(t)).toContain('<returnValue toVariable="total_geral" calculation="Sum" subreportVariable="total"/>');
    expect(validarDocumento(t)).toEqual([]);
    expect(serializeJrxml(definirRetornosDoSubreport(SUB, [])(t))).toBe(serializeJrxml(relatorio()));
  });

  it('o painel adiciona, troca o cálculo e remove um retorno', async () => {
    useDocumentoStore.getState().novoDocumento(relatorio());
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
    act(() => useDocumentoStore.getState().selecionar(SUB));
    const painel = screen.getByTestId('retornos-subreport');

    fireEvent.click(within(painel).getByRole('button', { name: '+ retorno' }));
    expect(sub(useDocumentoStore.getState().template).returnValues).toEqual([
      { subreportVariable: 'total', toVariable: 'total_geral', calculation: 'Sum' },
    ]);

    fireEvent.click(within(painel).getByLabelText('cálculo do retorno 1', { selector: 'input' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Último' }));
    expect(sub(useDocumentoStore.getState().template).returnValues).toEqual([{ subreportVariable: 'total', toVariable: 'total_geral' }]);

    fireEvent.click(within(painel).getByLabelText('remover retorno 1'));
    expect(sub(useDocumentoStore.getState().template)).not.toHaveProperty('returnValues');
  });

  it('sem variável no relatório, "+ retorno" fica desligado com a dica', () => {
    useDocumentoStore.getState().novoDocumento(relatorio(''));
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
    act(() => useDocumentoStore.getState().selecionar(SUB));
    const painel = screen.getByTestId('retornos-subreport');
    expect(within(painel).getByRole('button', { name: '+ retorno' })).toBeDisabled();
    expect(painel).toHaveTextContent('Declare no contrato uma variável com cálculo System');
  });

  it('o copiloto grava retornos pelo catálogo; retorno para variável inexistente volta como problema', () => {
    const json = (v: unknown) => JSON.stringify(v);
    const ok = executarFerramenta(
      relatorio(),
      'definir_propriedades',
      json({ caminho: 'detail[0]/0', propriedades_json: json({ returnValues: [{ subreportVariable: 'total', toVariable: 'total_geral', calculation: 'Sum' }] }) }),
    );
    expect(ok.resultado.ok).toBe(true);
    expect(sub(ok.template).returnValues).toHaveLength(1);

    const fora = executarFerramenta(
      relatorio(),
      'definir_propriedades',
      json({ caminho: 'detail[0]/0', propriedades_json: json({ returnValues: [{ subreportVariable: 'total', toVariable: 'nao_existe' }] }) }),
    );
    expect(fora.resultado.ok).toBe(true);
    expect(JSON.stringify(fora.resultado)).toContain('nao_existe');
  });
});
