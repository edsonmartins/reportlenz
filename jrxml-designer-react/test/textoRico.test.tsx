import { MantineProvider } from '@mantine/core';
import type { ReportTemplate, StaticText, TextField } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { semMarcacao } from '../src/canvas/ElementoCanvas';
import { useCanvasStore } from '../src/store/canvasStore';
import type { CaminhoDeElemento } from '../src/store/documentoStore';
import { useDocumentoStore, validarDocumento } from '../src/store/documentoStore';
import { definirLink, definirMarkup, definirParagrafo } from '../src/store/mutacoes';

/** REP-21: marcação, parágrafo e hyperlink no painel; texto sem tags na aproximação do canvas. */
function relatorio(): ReportTemplate {
  const r = parseJrxml(`<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<field name="codigo" class="java.lang.String"/>
	<detail>
		<band height="80">
			<element kind="textField" x="0" y="0" width="200" height="20">
				<expression><![CDATA[$F{codigo}]]></expression>
			</element>
			<element kind="staticText" x="0" y="30" width="200" height="20" markup="html">
				<text><![CDATA[<b>Total</b><br/>conferido]]></text>
			</element>
		</band>
	</detail>
</jasperReport>`);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const CAMPO: CaminhoDeElemento = { banda: { tipo: 'detail', indice: 0 }, indice: 0 };
const elemento = (t: ReportTemplate, i = 0) => t.bands.detail[0]!.elements[i]!;

function abrir() {
  useDocumentoStore.getState().novoDocumento(relatorio());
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
const campo = () => elemento(useDocumentoStore.getState().template!) as TextField;

describe('REP-21 · mutações de texto rico e link', () => {
  it('markup none e parágrafo vazio saem do modelo', () => {
    const caminho = CAMPO;
    let t = definirMarkup(caminho, 'styled')(relatorio());
    expect((elemento(t) as TextField).markup).toBe('styled');
    t = definirMarkup(caminho, 'none')(t);
    expect('markup' in elemento(t)).toBe(false);

    t = definirParagrafo(caminho, { lineSpacing: 'Fixed', lineSpacingSize: 14 })(t);
    expect((elemento(t) as TextField).paragraph).toEqual({ lineSpacing: 'Fixed', lineSpacingSize: 14 });
    t = definirParagrafo(caminho, { lineSpacing: undefined, lineSpacingSize: undefined })(t);
    expect('paragraph' in elemento(t)).toBe(false);
  });

  it('trocar o tipo do link tira as expressões que o tipo novo não usa', () => {
    let t = definirLink(CAMPO, { linkType: 'Reference', hyperlinkReferenceExpression: '"https://x.invalid"', hyperlinkTooltipExpression: '"dica"' })(relatorio());
    t = definirLink(CAMPO, { linkType: 'LocalAnchor', hyperlinkAnchorExpression: '"topo"' })(t);
    expect(elemento(t)).toMatchObject({ linkType: 'LocalAnchor', hyperlinkAnchorExpression: '"topo"', hyperlinkTooltipExpression: '"dica"' });
    expect('hyperlinkReferenceExpression' in elemento(t)).toBe(false);
    t = definirLink(CAMPO, { linkType: 'None' })(t);
    for (const chave of ['linkType', 'hyperlinkAnchorExpression', 'hyperlinkTooltipExpression']) expect(chave in elemento(t)).toBe(false);
  });

  it('o canvas mostra o texto sem as tags', () => {
    expect(semMarcacao('<b>Total</b><br/>conferido &amp; pago')).toBe('Total\nconferido & pago');
  });
});

describe('REP-21 · painel', () => {
  beforeAll(() => {
    if (!('scrollIntoView' in Element.prototype)) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  });
  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  it('marcação HTML no campo', () => {
    abrir();
    selecionar('el-detail[0]/0');
    fireEvent.click(entrada('prop-markup'));
    fireEvent.click(screen.getByRole('option', { name: 'HTML (<b>, <i>, <br>…)' }));
    expect(campo().markup).toBe('html');
  });

  it('link URL mostra "URL do link" e "Abrir em"; sem link, somem', () => {
    abrir();
    selecionar('el-detail[0]/0');
    expect(screen.queryByTestId('prop-hyperlinkReferenceExpression')).not.toBeInTheDocument();
    fireEvent.click(entrada('prop-linkType'));
    fireEvent.click(screen.getByRole('option', { name: 'URL' }));
    expect(campo().linkType).toBe('Reference');
    expect(screen.getByTestId('prop-hyperlinkReferenceExpression')).toBeInTheDocument();
    expect(screen.getByTestId('prop-linkTarget')).toBeInTheDocument();
    // Sem a URL, o validador acusa o link morto.
    expect(validarDocumento(useDocumentoStore.getState().template!).map((p) => p.message)).toContain(
      'hyperlink Reference exige hyperlinkReferenceExpression',
    );
  });

  it('entrelinha proporcional pede o fator', () => {
    abrir();
    selecionar('el-detail[0]/0');
    expect(screen.queryByTestId('prop-lineSpacingSize')).not.toBeInTheDocument();
    fireEvent.click(entrada('prop-lineSpacing'));
    fireEvent.click(screen.getByRole('option', { name: 'Proporcional (fator)' }));
    expect(campo().paragraph).toEqual({ lineSpacing: 'Proportional' });
    fireEvent.change(screen.getByLabelText('Fator da entrelinha'), { target: { value: '1.5' } });
    expect(campo().paragraph).toEqual({ lineSpacing: 'Proportional', lineSpacingSize: 1.5 });
  });

  it('staticText com HTML aparece sem as tags no canvas', () => {
    abrir();
    expect(screen.getByTestId('el-detail[0]/1')).toHaveTextContent('Total conferido');
    expect((elemento(useDocumentoStore.getState().template!, 1) as StaticText).markup).toBe('html');
  });
});
