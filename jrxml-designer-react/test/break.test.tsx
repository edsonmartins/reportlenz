import { MantineProvider } from '@mantine/core';
import type { ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { executarFerramenta } from '../src/copiloto/ferramentas';
import { PRESETS_DE_ELEMENTO } from '../src/palette/inserir';
import { useCanvasStore } from '../src/store/canvasStore';
import type { CaminhoDeElemento } from '../src/store/documentoStore';
import { useDocumentoStore, validarDocumento } from '../src/store/documentoStore';

/** REP-13 no designer: quebra na paleta, no canvas, no painel e no copiloto. */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<detail>
		<band height="40">
			<element kind="staticText" x="0" y="0" width="100" height="15">
				<text><![CDATA[A]]></text>
			</element>
		</band>
	</detail>
</jasperReport>`;

function relatorio(): ReportTemplate {
  const r = parseJrxml(XML);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const preset = (rotulo: string) => PRESETS_DE_ELEMENTO.find((p) => p.rotulo === rotulo)!;

describe('REP-13 · break no designer', () => {
  beforeAll(() => {
    // O Combobox do Mantine rola até a opção selecionada; o jsdom não tem scrollIntoView.
    if (!('scrollIntoView' in Element.prototype)) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  });

  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  it('a paleta insere a quebra; o canvas mostra o tipo e o painel troca para coluna', async () => {
    useDocumentoStore.getState().novoDocumento(relatorio());
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
    act(() => useDocumentoStore.getState().inserirElemento(preset('Quebra de página').criar()));
    const quebra = () => useDocumentoStore.getState().template!.bands.detail[0]!.elements[1]!;
    expect(quebra()).toMatchObject({ kind: 'break' });
    expect(quebra()).not.toHaveProperty('breakType');
    expect(screen.getByTestId('el-detail[0]/1')).toHaveTextContent('quebra de página');

    const caminho: CaminhoDeElemento = { banda: { tipo: 'detail', indice: 0 }, indice: 1 };
    act(() => useDocumentoStore.getState().selecionar(caminho));
    const tipo = screen.getByTestId('prop-breakType').querySelector('input')!;
    expect(tipo).toHaveValue('Página');
    fireEvent.click(tipo);
    fireEvent.click(await screen.findByRole('option', { name: 'Coluna' }));
    expect(quebra()).toMatchObject({ breakType: 'Column' });
    expect(screen.getByTestId('el-detail[0]/1')).toHaveTextContent('quebra de coluna');

    const t = useDocumentoStore.getState().template!;
    expect(serializeJrxml(t)).toContain('<element kind="break" x="0" y="5" width="200" height="1" type="Column"/>');
    expect(validarDocumento(t)).toEqual([]);
  });

  it('o copiloto insere uma quebra de coluna; tipo inválido volta como problema', () => {
    const json = (v: unknown) => JSON.stringify(v);
    const ok = executarFerramenta(
      relatorio(),
      'inserir_elemento',
      json({ banda: 'detail[0]', elemento_json: json({ kind: 'break', bounds: { x: 0, y: 20, width: 555, height: 1 }, breakType: 'Column' }) }),
    );
    expect(ok.resultado.ok).toBe(true);
    expect(ok.template?.bands.detail[0]?.elements[1]).toMatchObject({ kind: 'break', breakType: 'Column' });

    const ruim = executarFerramenta(
      relatorio(),
      'inserir_elemento',
      json({ banda: 'detail[0]', elemento_json: json({ kind: 'break', bounds: { x: 0, y: 20, width: 555, height: 1 }, breakType: 'Secao' }) }),
    );
    expect(ruim.resultado.ok).toBe(false);
  });
});
