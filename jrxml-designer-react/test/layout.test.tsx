import { MantineProvider } from '@mantine/core';
import type { ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { executarFerramenta } from '../src/copiloto/ferramentas';
import { useCanvasStore } from '../src/store/canvasStore';
import type { CaminhoDeElemento } from '../src/store/documentoStore';
import { useDocumentoStore } from '../src/store/documentoStore';
import { definirLayout } from '../src/store/mutacoes';

/** REP-12 no designer: posição ao esticar, esticamento, remover linha e repetir valores. */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<field name="obs" class="java.lang.String"/>
	<detail>
		<band height="40">
			<element kind="textField" x="0" y="0" width="300" height="15" textAdjust="StretchHeight">
				<expression><![CDATA[$F{obs}]]></expression>
			</element>
			<element kind="staticText" x="0" y="20" width="300" height="15">
				<text><![CDATA[Total]]></text>
			</element>
		</band>
	</detail>
</jasperReport>`;

function relatorio(): ReportTemplate {
  const r = parseJrxml(XML);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const OBS: CaminhoDeElemento = { banda: { tipo: 'detail', indice: 0 }, indice: 0 };
const TOTAL: CaminhoDeElemento = { banda: { tipo: 'detail', indice: 0 }, indice: 1 };
const elemento = (t: ReportTemplate | null | undefined, i: number) => t?.bands.detail[0]?.elements[i];

describe('REP-12 · posição e esticamento no designer', () => {
  beforeAll(() => {
    // O Combobox do Mantine rola até a opção selecionada; o jsdom não tem scrollIntoView.
    if (!('scrollIntoView' in Element.prototype)) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  });

  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  it('definirLayout grava o valor e, no padrão do engine, remove o atributo', () => {
    let t = definirLayout(TOTAL, 'positionType', 'Float')(relatorio());
    t = definirLayout(OBS, 'removeLineWhenBlank', true)(t);
    t = definirLayout(OBS, 'printRepeatedValues', false)(t);
    expect(elemento(t, 1)).toMatchObject({ positionType: 'Float' });
    expect(elemento(t, 0)).toMatchObject({ removeLineWhenBlank: true, printRepeatedValues: false });
    expect(serializeJrxml(t)).toContain('height="15" positionType="Float">');

    t = definirLayout(TOTAL, 'positionType', 'FixRelativeToTop')(t);
    t = definirLayout(OBS, 'removeLineWhenBlank', false)(t);
    t = definirLayout(OBS, 'printRepeatedValues', true)(t);
    expect(serializeJrxml(t)).toBe(serializeJrxml(relatorio()));
  });

  it('o painel muda a posição, o esticamento e as duas caixas', async () => {
    useDocumentoStore.getState().novoDocumento(relatorio());
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
    const entrada = (testid: string) => screen.getByTestId(testid).querySelector('input')!;
    const atual = (i: number) => elemento(useDocumentoStore.getState().template, i);

    act(() => useDocumentoStore.getState().selecionar(TOTAL));
    expect(entrada('prop-positionType')).toHaveValue('Fixa no topo (padrão)');
    expect(entrada('prop-stretchType')).toHaveValue('Não estica (padrão)');
    fireEvent.click(entrada('prop-positionType'));
    fireEvent.click(await screen.findByRole('option', { name: 'Desce junto (flutua)' }));
    expect(atual(1)).toMatchObject({ positionType: 'Float' });

    act(() => useDocumentoStore.getState().selecionar(OBS));
    expect(entrada('prop-printRepeatedValues')).toBeChecked();
    fireEvent.click(entrada('prop-removeLineWhenBlank'));
    fireEvent.click(entrada('prop-printRepeatedValues'));
    expect(atual(0)).toMatchObject({ removeLineWhenBlank: true, printRepeatedValues: false });
  });

  it('o copiloto grava os atributos; valor antigo do JR 6 é recusado', () => {
    const json = (v: unknown) => JSON.stringify(v);
    const ok = executarFerramenta(relatorio(), 'definir_propriedades', json({ caminho: 'detail[0]/1', propriedades_json: json({ positionType: 'Float' }) }));
    expect(ok.resultado.ok).toBe(true);
    expect(elemento(ok.template, 1)).toMatchObject({ positionType: 'Float' });

    const antigo = executarFerramenta(
      relatorio(),
      'definir_propriedades',
      json({ caminho: 'detail[0]/1', propriedades_json: json({ stretchType: 'RelativeToTallestObject' }) }),
    );
    expect(antigo.resultado.ok).toBe(false);
  });
});
