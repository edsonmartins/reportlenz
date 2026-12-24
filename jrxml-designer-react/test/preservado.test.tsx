import { MantineProvider } from '@mantine/core';
import type { FrameElement, ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { executarFerramenta } from '../src/copiloto/ferramentas';
import { descreverGuardado } from '../src/props/AvisoDoGuardado';
import { useCanvasStore } from '../src/store/canvasStore';
import type { CaminhoDeElemento } from '../src/store/documentoStore';
import { useDocumentoStore } from '../src/store/documentoStore';
import { atualizarBoundsDoElemento, colarElementos } from '../src/store/mutacoes';

/**
 * REP-10 no designer: o que o JRXML trouxe e o modelo não conhece passa pelas edições e volta no
 * salvar; o painel avisa que está lá e não é editável; o copiloto não o enxerga nem o grava.
 */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="studio" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30" uuid="aaaa-raiz">
	<field name="cliente" class="java.lang.String"/>
	<detail>
		<band height="60">
			<element kind="textField" uuid="aaaa-1" x="0" y="0" width="200" height="20" hyperlinkType="Reference" evaluationTime="Report">
				<expression><![CDATA[$F{cliente}]]></expression>
				<box padding="2"><pen lineWidth="0.5"/></box>
				<property name="com.jaspersoft.studio.unit.y" value="px"/>
				<property name="com.jaspersoft.studio.unit.x" value="px"/>
			</element>
			<element kind="frame" uuid="aaaa-2" x="0" y="25" width="300" height="30">
				<element kind="staticText" uuid="aaaa-3" x="2" y="2" width="100" height="20" hyperlinkType="LocalAnchor">
					<text><![CDATA[Dentro]]></text>
				</element>
			</element>
		</band>
	</detail>
	<lastPageFooter height="20"/>
</jasperReport>`;

function studio(): ReportTemplate {
  const r = parseJrxml(XML);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const CAMPO: CaminhoDeElemento = { banda: { tipo: 'detail', indice: 0 }, indice: 0 };
const json = (v: unknown) => JSON.stringify(v);

describe('REP-10 · designer com o que o modelo não conhece', () => {
  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  it('mover o elemento mantém o guardado no salvar', () => {
    const movido = atualizarBoundsDoElemento(CAMPO, { x: 40, y: 0, width: 200, height: 20 })(studio());
    const xml = serializeJrxml(movido);
    expect(xml).toContain('x="40"');
    expect(xml).toContain('evaluationTime="Report" uuid="aaaa-1" hyperlinkType="Reference"');
    expect(xml).toContain('<box padding="2">');
    expect(xml).toContain('<lastPageFooter height="20"/>');
  });

  it('colar copia o guardado sem o uuid, também o dos filhos de um frame', () => {
    const t = studio();
    const elementos = t.bands.detail[0]!.elements;
    const { template } = colarElementos(t, { tipo: 'detail', indice: 0 }, elementos, 10);
    const [, , campo, frame] = template.bands.detail[0]!.elements;
    expect(campo?.preservado?.atributos).toEqual({ hyperlinkType: 'Reference' });
    expect(campo?.preservado?.filhos?.map((f) => f.tag)).toEqual(['box', 'property', 'property']);
    expect(frame?.preservado).toBeUndefined();
    expect((frame as FrameElement).elements[0]?.preservado?.atributos).toEqual({ hyperlinkType: 'LocalAnchor' });
    // O original não perde o dele.
    expect(t.bands.detail[0]!.elements[0]?.preservado?.atributos?.uuid).toBe('aaaa-1');
  });

  it('o copiloto edita o elemento sem apagar o guardado, e não consegue gravar nem apagar o guardado', () => {
    const t = studio();
    const ok = executarFerramenta(t, 'definir_propriedades', json({ caminho: 'detail[0]/0', propriedades_json: json({ pattern: '#,##0' }) }));
    expect(ok.resultado.ok).toBe(true);
    expect(ok.template?.bands.detail[0]?.elements[0]?.preservado?.atributos?.hyperlinkType).toBe('Reference');

    for (const props of [{ preservado: { atributos: { x: '1' } } }, { preservado: null }]) {
      const r = executarFerramenta(t, 'definir_propriedades', json({ caminho: 'detail[0]/0', propriedades_json: json(props) }));
      expect(r.resultado.ok).toBe(false);
      expect(r.template).toBe(t);
    }
  });

  it('o painel avisa o que veio no arquivo, no elemento e na página', () => {
    useDocumentoStore.getState().novoDocumento(studio());
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Página' }));
    const pagina = within(screen.getByTestId('painel-da-pagina')).getByTestId('aviso-preservado');
    expect(pagina).toHaveTextContent('uuid="aaaa-raiz"');
    expect(pagina).toHaveTextContent('<lastPageFooter>');

    act(() => useDocumentoStore.getState().selecionar(CAMPO));
    const aviso = within(screen.getByTestId('painel-propriedades')).getByTestId('aviso-preservado');
    expect(aviso).toHaveTextContent('hyperlinkType="Reference"');
    expect(aviso).toHaveTextContent('<property> ×2');
  });

  it('descreverGuardado: atributos com valor, elementos por tag; nada quando não há o que guardar', () => {
    expect(descreverGuardado({ atributos: { a: 'x'.repeat(50) }, filhos: [{ tag: 'box' }] }, undefined)).toEqual([
      `a="${'x'.repeat(40)}…"`,
      '<box>',
    ]);
    expect(descreverGuardado(undefined)).toEqual([]);
  });
});
