import { MantineProvider } from '@mantine/core';
import type { ReportTemplate, TextField } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { contextoDoRelatorio } from '../src/copiloto/contexto';
import { executarFerramenta } from '../src/copiloto/ferramentas';
import { useCanvasStore } from '../src/store/canvasStore';
import type { CaminhoDeElemento } from '../src/store/documentoStore';
import { useDocumentoStore, validarDocumento } from '../src/store/documentoStore';
import { definirAvaliacao } from '../src/store/mutacoes';

/** REP-11 no designer: "Avaliar em" no painel, mutação, contexto e ferramenta do copiloto. */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<field name="cliente" class="java.lang.String"/>
	<group name="porCliente">
		<expression><![CDATA[$F{cliente}]]></expression>
	</group>
	<pageFooter height="20">
		<element kind="textField" x="0" y="0" width="40" height="20">
			<expression><![CDATA[$V{PAGE_NUMBER}]]></expression>
		</element>
	</pageFooter>
</jasperReport>`;

function relatorio(): ReportTemplate {
  const r = parseJrxml(XML);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const TOTAL: CaminhoDeElemento = { banda: { tipo: 'secao', secao: 'pageFooter' }, indice: 0 };
const campo = (t: ReportTemplate | null | undefined) => t?.bands.pageFooter?.elements[0] as TextField;

describe('REP-11 · evaluationTime no designer', () => {
  beforeAll(() => {
    // O Combobox do Mantine rola até a opção selecionada; o jsdom não tem scrollIntoView.
    if (!('scrollIntoView' in Element.prototype)) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  });

  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  it('definirAvaliacao: Report vai ao XML; Group pega o primeiro grupo; Now limpa os dois', () => {
    const report = definirAvaliacao(TOTAL, 'Report')(relatorio());
    expect(serializeJrxml(report)).toContain('evaluationTime="Report">');

    const grupo = definirAvaliacao(TOTAL, 'Group')(report);
    expect(campo(grupo)).toMatchObject({ evaluationTime: 'Group', evaluationGroup: 'porCliente' });
    expect(validarDocumento(grupo)).toEqual([]);

    const pagina = definirAvaliacao(TOTAL, 'Page')(grupo);
    expect(campo(pagina).evaluationTime).toBe('Page');
    expect(campo(pagina)).not.toHaveProperty('evaluationGroup');

    const agora = definirAvaliacao(TOTAL, 'Now')(pagina);
    expect(campo(agora)).not.toHaveProperty('evaluationTime');
    expect(serializeJrxml(agora)).toBe(serializeJrxml(relatorio()));
  });

  it('o painel mostra "Avaliar em" e, em Fim do grupo, o grupo da avaliação', async () => {
    useDocumentoStore.getState().novoDocumento(relatorio());
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
    act(() => useDocumentoStore.getState().selecionar(TOTAL));
    const entrada = (testid: string) => screen.getByTestId(testid).querySelector('input')!;
    const avaliarEm = entrada('prop-evaluationTime');
    expect(avaliarEm).toHaveValue('Na impressão (padrão)');

    expect(screen.queryByTestId('prop-evaluationGroup')).toBeNull();

    fireEvent.click(avaliarEm);
    fireEvent.click(await screen.findByRole('option', { name: 'Fim do grupo' }));
    expect(campo(useDocumentoStore.getState().template)).toMatchObject({ evaluationTime: 'Group', evaluationGroup: 'porCliente' });
    expect(entrada('prop-evaluationGroup')).toHaveValue('porCliente');
  });

  it('o copiloto vê e grava o momento de avaliação; grupo inexistente volta como problema', () => {
    const t = definirAvaliacao(TOTAL, 'Report')(relatorio());
    expect(contextoDoRelatorio(t).texto).toContain('evaluationTime="Report"');

    const json = (v: unknown) => JSON.stringify(v);
    const ok = executarFerramenta(relatorio(), 'definir_propriedades', json({ caminho: 'pageFooter/0', propriedades_json: json({ evaluationTime: 'Report' }) }));
    expect(ok.resultado.ok).toBe(true);
    expect(campo(ok.template).evaluationTime).toBe('Report');

    const fora = executarFerramenta(relatorio(), 'definir_propriedades', json({ caminho: 'pageFooter/0', propriedades_json: json({ evaluationTime: 'Fim' }) }));
    expect(fora.resultado.ok).toBe(false);
  });
});
