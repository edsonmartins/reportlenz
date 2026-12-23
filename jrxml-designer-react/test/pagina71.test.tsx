import { MantineProvider } from '@mantine/core';
import { PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA, REFERENCIA_FATURA, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { contextoDoRelatorio } from '../src/copiloto/contexto';
import { useCanvasStore } from '../src/store/canvasStore';
import { useDocumentoStore, validarDocumento } from '../src/store/documentoStore';
import { atualizarPagina, definirCorDeFundoDaPagina } from '../src/store/mutacoes';

/** JRXML 7.1 no designer (ADR-030, REP-8): DPI e cor de fundo da página. */

describe('jrxml-designer-react · página do JRXML 7.1', () => {
  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  it('mutações: dpi vai ao XML e some quando vazio; a cor é propriedade e some quando vazia', () => {
    const com = definirCorDeFundoDaPagina('#FFF5E0')(atualizarPagina({ dpi: 150 })(REFERENCIA_FATURA));
    const xml = serializeJrxml(com);
    expect(xml).toContain('dpi="150"');
    expect(xml).toContain(`<property name="${PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA}" value="#FFF5E0"/>`);
    expect(validarDocumento(com)).toEqual([]);

    const sem = definirCorDeFundoDaPagina('')(atualizarPagina({ dpi: undefined })(com));
    expect(sem.pageFormat).not.toHaveProperty('dpi');
    expect(sem.properties).not.toHaveProperty(PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA);
    expect(serializeJrxml(sem)).toBe(serializeJrxml(REFERENCIA_FATURA));
  });

  it('aba Página edita o DPI e a cor de fundo; o canvas pinta a folha', () => {
    useDocumentoStore.getState().novoDocumento(structuredClone(REFERENCIA_FATURA));
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Página' }));
    const painel = screen.getByTestId('painel-da-pagina');

    fireEvent.change(within(painel).getByRole('textbox', { name: 'DPI' }), { target: { value: '300' } });
    expect(useDocumentoStore.getState().template?.pageFormat.dpi).toBe(300);

    fireEvent.change(within(painel).getByRole('textbox', { name: 'Cor de fundo da página' }), { target: { value: '#fff5e0' } });
    expect(useDocumentoStore.getState().template?.properties[PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA]).toBe('#FFF5E0');
    expect(screen.getByTestId('pagina-canvas')).toHaveStyle({ background: '#FFF5E0' });
  });

  it('o contexto do copiloto mostra o dpi', () => {
    const t = atualizarPagina({ dpi: 150 })(REFERENCIA_FATURA);
    expect(contextoDoRelatorio(t).texto).toMatch(/PÁGINA .*; dpi=150/);
  });
});
