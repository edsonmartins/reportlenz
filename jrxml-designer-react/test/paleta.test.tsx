import { MantineProvider } from '@mantine/core';
import type { ReportTemplate, TableElement } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { useCanvasStore } from '../src/store/canvasStore';
import { useDocumentoStore, validarDocumento } from '../src/store/documentoStore';

/** REP-16: elipse, frame e tabela pela paleta "+ Inserir"; a tabela pede o campo-coleção. */
function xml(campos: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
${campos}
	<detail>
		<band height="80"/>
	</detail>
</jasperReport>`;
}

function relatorio(campos: string): ReportTemplate {
  const r = parseJrxml(xml(campos));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

/** Coleção com dois campos de item (contrato do designer: `reportlenz.field.items`). */
function comItens(): ReportTemplate {
  const t = relatorio('');
  return {
    ...t,
    dataContract: {
      ...t.dataContract,
      fields: [
        {
          name: 'itens',
          type: 'collection',
          itemFields: [
            { name: 'descricao', type: 'string' },
            { name: 'valor', type: 'decimal' },
          ],
        },
        { name: 'vazia', type: 'collection' },
      ],
    },
  };
}

function abrir(t: ReportTemplate) {
  useDocumentoStore.getState().novoDocumento(t);
  render(
    <MantineProvider>
      <App />
    </MantineProvider>,
  );
}

async function inserir(item: string) {
  fireEvent.click(screen.getByRole('button', { name: '+ Inserir' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: item }));
}

const elementos = () => useDocumentoStore.getState().template!.bands.detail[0]!.elements;

describe('REP-16 · paleta com elipse, frame e tabela', () => {
  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  for (const [item, kind] of [
    ['Elipse', 'ellipse'],
    ['Frame (contêiner)', 'frame'],
  ] as const) {
    it(`${item} entra pela paleta`, async () => {
      abrir(relatorio(''));
      await inserir(item);
      expect(elementos().map((e) => e.kind)).toEqual([kind]);
      expect(validarDocumento(useDocumentoStore.getState().template!)).toEqual([]);
    });
  }

  it('a tabela nasce do campo-coleção, com uma coluna por campo do item', async () => {
    abrir(comItens());
    expect(screen.queryByRole('menuitem', { name: /sem campos de item/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ Inserir' }));
    expect(await screen.findByRole('menuitem', { name: 'Tabela de $F{vazia} (sem campos de item)' })).toBeDisabled();
    // No jsdom o findByRole não encontra este item habilitado; pelo texto, sim.
    fireEvent.click(screen.getByText('Tabela de $F{itens}').closest('button')!);

    const tabela = elementos()[0] as TableElement;
    expect(tabela).toMatchObject({ kind: 'table', datasetField: 'itens', bounds: { width: 200 } });
    expect(tabela.columns.map((c) => ('detail' in c ? c.detail.elements[0] : undefined))).toMatchObject([
      { kind: 'textField', expression: '$F{descricao}' },
      { kind: 'textField', expression: '$F{valor}', pattern: '#,##0.00' },
    ]);
    const t = useDocumentoStore.getState().template!;
    expect(validarDocumento(t)).toEqual([]);
    expect(serializeJrxml(t)).toContain('<element kind="component"');
  });

  it('sem campo collection, a paleta explica o que falta', async () => {
    abrir(relatorio(''));
    fireEvent.click(screen.getByRole('button', { name: '+ Inserir' }));
    expect(await screen.findByRole('menuitem', { name: 'Declare um campo collection no contrato' })).toBeDisabled();
  });
});
