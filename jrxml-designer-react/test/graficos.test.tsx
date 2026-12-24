import { MantineProvider } from '@mantine/core';
import type { ChartElement, ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { graficoDosCampos } from '../src/palette/inserir';
import { useCanvasStore } from '../src/store/canvasStore';
import type { CaminhoDeElemento } from '../src/store/documentoStore';
import { useDocumentoStore, validarDocumento } from '../src/store/documentoStore';
import { adicionarSerieDoGrafico, definirCorDaSerie, definirOrigemDoGrafico, definirTipoDoGrafico } from '../src/store/mutacoes';

/** REP-19 (ADR-032): gráficos na paleta, no painel e no canvas. */
function relatorio(): ReportTemplate {
  const r = parseJrxml(`<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<dataset name="itens_ds">
		<field name="produto" class="java.lang.String"/>
		<field name="quantidade" class="java.lang.Long"/>
	</dataset>
	<field name="categoria" class="java.lang.String"/>
	<field name="total" class="java.math.BigDecimal"/>
	<field name="itens" class="java.util.List"/>
	<detail>
		<band height="40">
			<element kind="component" x="0" y="0" width="300" height="20">
				<component kind="list">
					<datasetRun subDataset="itens_ds">
						<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression>
					</datasetRun>
					<contents width="300" height="20"/>
				</component>
			</element>
		</band>
	</detail>
	<summary height="200">
		<element kind="chart" x="0" y="0" width="250" height="190" chartType="pie">
			<dataset kind="pie">
				<series>
					<keyExpression><![CDATA[$F{categoria}]]></keyExpression>
					<valueExpression><![CDATA[$F{total}]]></valueExpression>
				</series>
			</dataset>
			<plot/>
		</element>
	</summary>
</jasperReport>`);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const PIZZA: CaminhoDeElemento = { banda: { tipo: 'secao', secao: 'summary' }, indice: 0 };
const grafico = (t: ReportTemplate) => t.bands.summary!.elements[0] as ChartElement;
const atual = () => grafico(useDocumentoStore.getState().template!);

describe('REP-19 · paleta e mutações do gráfico', () => {
  it('a paleta pré-preenche a série com o campo texto e o numérico da origem', () => {
    const t = relatorio();
    expect(graficoDosCampos('pie', t.dataContract.fields)).toMatchObject({
      chartType: 'pie',
      series: [{ keyExpression: '$F{categoria}', valueExpression: '$F{total}' }],
    });
    const itens = t.dataContract.fields.find((f) => f.name === 'itens')!;
    expect(graficoDosCampos('bar', t.dataContract.fields, itens)).toMatchObject({
      datasetField: 'itens',
      series: [{ seriesExpression: '"quantidade"', categoryExpression: '$F{produto}', valueExpression: '$F{quantidade}' }],
    });
    expect(graficoDosCampos('pie', [{ name: 'so_texto', type: 'string' }])).toBeUndefined();
  });

  it('trocar o tipo converte a série; trocar a origem refaz a série no escopo novo', () => {
    let t = definirTipoDoGrafico(PIZZA, 'bar')(relatorio());
    expect(grafico(t).series).toEqual([{ seriesExpression: '"Série 1"', categoryExpression: '$F{categoria}', valueExpression: '$F{total}' }]);
    t = definirTipoDoGrafico(PIZZA, 'pie')(t);
    expect(grafico(t).series).toEqual([{ keyExpression: '$F{categoria}', valueExpression: '$F{total}' }]);

    t = definirOrigemDoGrafico(PIZZA, 'itens')(t);
    expect(grafico(t)).toMatchObject({ datasetField: 'itens', series: [{ keyExpression: '$F{produto}', valueExpression: '$F{quantidade}' }] });
    expect(validarDocumento(t)).toEqual([]);
  });

  it('séries e cores', () => {
    let t = definirTipoDoGrafico(PIZZA, 'line')(relatorio());
    t = adicionarSerieDoGrafico(PIZZA)(t);
    expect(grafico(t).series.map((s) => s.seriesExpression)).toEqual(['"Série 1"', '"Série 2"']);
    t = definirCorDaSerie(PIZZA, 1, '#FF7F0E')(t);
    t = definirCorDaSerie(PIZZA, 0, '#1F77B4')(t);
    expect(grafico(t).seriesColors).toEqual([
      { order: 0, color: '#1F77B4' },
      { order: 1, color: '#FF7F0E' },
    ]);
    t = definirCorDaSerie(PIZZA, 0, undefined)(definirCorDaSerie(PIZZA, 1, undefined)(t));
    expect('seriesColors' in grafico(t)).toBe(false);
  });
});

describe('REP-19 · designer', () => {
  beforeAll(() => {
    if (!('scrollIntoView' in Element.prototype)) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  });
  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  function abrir() {
    useDocumentoStore.getState().novoDocumento(relatorio());
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
  }

  it('o canvas mostra o marcador com o tipo, a origem e as séries', () => {
    abrir();
    expect(screen.getByText('gráfico · pizza · linhas do relatório · 1 série(s)')).toBeInTheDocument();
  });

  it('o menu insere a pizza das linhas no summary, mesmo com a detail selecionada', () => {
    abrir();
    fireEvent.click(screen.getByText('+ Inserir'));
    fireEvent.click(screen.getByText('Pizza das linhas do relatório').closest('button')!);
    const summary = useDocumentoStore.getState().template!.bands.summary!.elements;
    expect(summary).toHaveLength(2);
    expect(summary[1]).toMatchObject({ kind: 'chart', chartType: 'pie' });
  });

  it('o painel troca o tipo e mostra a orientação só fora da pizza', () => {
    abrir();
    const alvo = screen.getByTestId('el-summary/0');
    fireEvent.pointerDown(alvo, { pointerId: 1 });
    fireEvent.pointerUp(alvo, { pointerId: 1 });
    expect(screen.getByLabelText('Fatia')).toBeInTheDocument();
    expect(screen.queryByTestId('prop-orientation')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('prop-chartType').querySelector('input')!);
    fireEvent.click(screen.getByRole('option', { name: 'barras' }));
    expect(atual().chartType).toBe('bar');
    expect(screen.getByTestId('prop-orientation')).toBeInTheDocument();
    expect(screen.getByLabelText('Categoria')).toBeInTheDocument();
  });
});
