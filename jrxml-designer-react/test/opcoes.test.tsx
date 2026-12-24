import { MantineProvider } from '@mantine/core';
import type { ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { executarFerramenta } from '../src/copiloto/ferramentas';
import { useCanvasStore } from '../src/store/canvasStore';
import { useDocumentoStore } from '../src/store/documentoStore';
import { atualizarGrupo, atualizarPagina } from '../src/store/mutacoes';

/** REP-14 no designer: opções do grupo e do relatório, nos painéis, nas mutações e no copiloto. */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<field name="cliente" class="java.lang.String"/>
	<group name="porCliente">
		<expression><![CDATA[$F{cliente}]]></expression>
	</group>
	<detail>
		<band height="20"/>
	</detail>
</jasperReport>`;

function relatorio(): ReportTemplate {
  const r = parseJrxml(XML);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const atual = () => useDocumentoStore.getState().template!;

describe('REP-14 · opções do grupo e do relatório no designer', () => {
  beforeAll(() => {
    // O Combobox do Mantine rola até a opção selecionada; o jsdom não tem scrollIntoView.
    if (!('scrollIntoView' in Element.prototype)) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  });

  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  it('as mutações gravam as opções e, no padrão do engine, removem o atributo', () => {
    let t = atualizarGrupo('porCliente', { keepTogether: true, minHeightToStartNewPage: 60, footerPosition: 'StackAtBottom' })(relatorio());
    t = atualizarPagina({ titleNewPage: true, whenNoDataType: 'BlankPage' })(t);
    const xml = serializeJrxml(t);
    expect(xml).toContain('<group name="porCliente" minHeightToStartNewPage="60" footerPosition="StackAtBottom" keepTogether="true">');
    expect(xml).toContain('whenNoDataType="BlankPage"');
    expect(xml).toContain('titleNewPage="true"');

    t = atualizarGrupo('porCliente', { keepTogether: false, minHeightToStartNewPage: 0, footerPosition: 'Normal' })(t);
    t = atualizarPagina({ titleNewPage: false, whenNoDataType: undefined })(t);
    expect(serializeJrxml(t)).toBe(serializeJrxml(relatorio()));
  });

  const abrir = () => {
    useDocumentoStore.getState().novoDocumento(relatorio());
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
  };

  it('a aba Página edita as opções do relatório', async () => {
    abrir();
    fireEvent.click(screen.getByRole('tab', { name: 'Página' }));
    const pagina = screen.getByTestId('painel-da-pagina');
    fireEvent.click(within(pagina).getByLabelText('Summary em página própria'));
    expect(atual().pageFormat.summaryNewPage).toBe(true);
    const semDados = within(pagina).getByLabelText('sem dados', { selector: 'input' });
    expect(semDados).toHaveValue('Não gera páginas (padrão)');
    fireEvent.click(semDados);
    fireEvent.click(await screen.findByRole('option', { name: 'A banda noData' }));
    expect(atual().pageFormat.whenNoDataType).toBe('NoDataSection');
    expect(screen.getByTestId('aviso-sem-banda-nodata')).toBeInTheDocument();

  });

  it('a aba Grupos edita as opções do grupo', async () => {
    abrir();
    fireEvent.click(screen.getByRole('tab', { name: 'Grupos' }));
    const grupos = screen.getByTestId('gerenciador-de-grupos');
    fireEvent.click(within(grupos).getByText('porCliente', { selector: 'p' }).closest('button')!);
    fireEvent.click(within(grupos).getByLabelText('posição do rodapé porCliente', { selector: 'input' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Forçado no pé da página' }));
    fireEvent.click(await within(grupos).findByLabelText('repetir cabeçalho em cada página porCliente'));
    fireEvent.click(within(grupos).getByLabelText('reiniciar nº da página porCliente'));
    fireEvent.change(within(grupos).getByLabelText('altura mínima para começar porCliente'), { target: { value: '80' } });
    expect(atual().bands.groups[0]).toMatchObject({
      reprintHeaderOnEachPage: true,
      resetPageNumber: true,
      minHeightToStartNewPage: 80,
      footerPosition: 'ForceAtBottom',
    });
  });

  it('o copiloto define as opções do grupo e do relatório; valor fora do catálogo é recusado', () => {
    const json = (v: unknown) => JSON.stringify(v);
    const grupo = executarFerramenta(
      relatorio(),
      'definir_grupo',
      json({ nome: 'porCliente', opcoes_json: json({ keepTogether: true, footerPosition: 'StackAtBottom' }) }),
    );
    expect(grupo.resultado.ok).toBe(true);
    expect(grupo.template?.bands.groups[0]).toMatchObject({ keepTogether: true, footerPosition: 'StackAtBottom' });

    const pagina = executarFerramenta(relatorio(), 'definir_pagina', json({ propriedades_json: json({ summaryNewPage: true, whenNoDataType: 'AllSectionsNoDetail' }) }));
    expect(pagina.resultado.ok).toBe(true);
    expect(pagina.template?.pageFormat).toMatchObject({ summaryNewPage: true, whenNoDataType: 'AllSectionsNoDetail' });

    for (const opcoes of [{ footerPosition: 'Rodape' }, { name: 'outro' }]) {
      const ruim = executarFerramenta(relatorio(), 'definir_grupo', json({ nome: 'porCliente', opcoes_json: json(opcoes) }));
      expect(ruim.resultado.ok, json(opcoes)).toBe(false);
    }
  });
});
