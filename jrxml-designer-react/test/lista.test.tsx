import { MantineProvider } from '@mantine/core';
import type { ListElement, ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { comCampoNaLista, listaDaColecao } from '../src/palette/inserir';
import { useCanvasStore } from '../src/store/canvasStore';
import { useDocumentoStore, validarDocumento } from '../src/store/documentoStore';

/** REP-18: lista (jr:list) pela paleta, no canvas e no painel. */
function relatorio(): ReportTemplate {
  const r = parseJrxml(`<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<detail>
		<band height="80"/>
	</detail>
</jasperReport>`);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return {
    ...r.value,
    dataContract: {
      ...r.value.dataContract,
      fields: [
        {
          name: 'itens',
          type: 'collection',
          itemFields: [
            { name: 'descricao', type: 'string' },
            { name: 'valor', type: 'decimal' },
            { name: 'data', type: 'date' },
          ],
        },
        { name: 'vazia', type: 'collection' },
      ],
    },
  };
}

const ITENS = relatorio().dataContract.fields[0]!;

function abrir(t: ReportTemplate) {
  useDocumentoStore.getState().novoDocumento(t);
  render(
    <MantineProvider>
      <App />
    </MantineProvider>,
  );
}

function selecionar(testid: string) {
  const alvo = screen.getByTestId(testid);
  fireEvent.pointerDown(alvo, { pointerId: 1 });
  fireEvent.pointerUp(alvo, { pointerId: 1 });
}

const entrada = (testid: string) => screen.getByTestId(testid).querySelector('input')!;
const lista = () => useDocumentoStore.getState().template!.bands.detail[0]!.elements[0] as ListElement;

/** Relatório com a lista de $F{itens} já no detail, só com o primeiro campo. */
function comLista(): ReportTemplate {
  const t = relatorio();
  const l = listaDaColecao({ ...ITENS, itemFields: ITENS.itemFields!.slice(0, 1) });
  return { ...t, bands: { ...t.bands, detail: [{ ...t.bands.detail[0]!, elements: [l] }] } };
}

describe('REP-18 · lista', () => {
  beforeAll(() => {
    if (!('scrollIntoView' in Element.prototype)) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  });
  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  it('a lista nasce do campo-coleção, com um campo por item lado a lado, e passa na validação', () => {
    const l = listaDaColecao(ITENS);
    expect(l).toMatchObject({ kind: 'list', datasetField: 'itens', contentsHeight: 16, contentsWidth: 240, bounds: { width: 240, height: 16 } });
    expect(l.elements).toMatchObject([
      { kind: 'textField', bounds: { x: 0 }, expression: '$F{descricao}' },
      { kind: 'textField', bounds: { x: 80 }, expression: '$F{valor}', pattern: '#,##0.00' },
      { kind: 'textField', bounds: { x: 160 }, expression: '$F{data}', pattern: 'dd/MM/yyyy' },
    ]);
    const t = comLista();
    expect(validarDocumento(t)).toEqual([]);
    const xml = serializeJrxml(t);
    expect(xml).toContain('<dataset name="itens_ds">');
    expect(xml).toContain('<component kind="list">');
    expect(xml).toContain('<contents width="80" height="16">');
  });

  it('entra pela paleta e aparece rotulada no canvas', () => {
    abrir(relatorio());
    fireEvent.click(screen.getByRole('button', { name: '+ Inserir' }));
    // No jsdom o findByRole não encontra o item habilitado; pelo texto, sim (como na tabela).
    fireEvent.click(screen.getByText('Lista de $F{itens}').closest('button')!);
    expect(lista()).toMatchObject({ kind: 'list', datasetField: 'itens' });
    expect(screen.getByTestId('el-detail[0]/0')).toHaveTextContent('lista · $F{itens} · 3 campo(s)');
  });

  it('comCampoNaLista acrescenta à direita e alarga a repetição', () => {
    const l = comCampoNaLista(listaDaColecao({ ...ITENS, itemFields: [] }), ITENS.itemFields![1]!);
    expect(l).toMatchObject({ contentsWidth: 80, bounds: { width: 80 }, elements: [{ bounds: { x: 0 }, expression: '$F{valor}' }] });
    const l2 = comCampoNaLista(l, ITENS.itemFields![0]!);
    expect(l2).toMatchObject({ contentsWidth: 160, bounds: { width: 160 } });
    expect(l2.elements[1]!.bounds.x).toBe(80);
  });

  it('painel: adicionar campo do item', () => {
    abrir(comLista());
    selecionar('el-detail[0]/0');
    expect(screen.getByTestId('campos-da-lista')).toHaveTextContent('1 elemento(s) no bloco repetido');
    fireEvent.click(entrada('prop-camposDaLista'));
    fireEvent.click(screen.getByRole('option', { name: '$F{valor}' }));
    expect(lista().elements.map((e) => (e.kind === 'textField' ? e.expression : e.kind))).toEqual(['$F{descricao}', '$F{valor}']);
    expect(lista().contentsWidth).toBe(160);
  });

  it('painel: ordem lado a lado mostra "Usar a largura da página"', () => {
    abrir(comLista());
    selecionar('el-detail[0]/0');
    expect(screen.queryByTestId('prop-ignoreWidth')).not.toBeInTheDocument();
    fireEvent.click(entrada('prop-printOrder'));
    fireEvent.click(screen.getByRole('option', { name: 'Lado a lado' }));
    expect(lista().printOrder).toBe('Horizontal');
    fireEvent.click(screen.getByLabelText('Usar a largura da página'));
    expect(lista().ignoreWidth).toBe(true);
    expect(validarDocumento(useDocumentoStore.getState().template!)).toEqual([]);
  });

  it('painel: altura da repetição', () => {
    abrir(comLista());
    selecionar('el-detail[0]/0');
    fireEvent.change(screen.getByLabelText('Altura da repetição'), { target: { value: '24' } });
    expect(lista().contentsHeight).toBe(24);
  });
});
