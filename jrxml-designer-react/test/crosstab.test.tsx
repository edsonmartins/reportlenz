import { MantineProvider } from '@mantine/core';
import type { CrosstabElement, ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import { parseJrxml, serializeJrxml } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { contextoDoRelatorio } from '../src/copiloto/contexto';
import { useCanvasStore } from '../src/store/canvasStore';
import type { CaminhoDeElemento } from '../src/store/documentoStore';
import { useDocumentoStore, validarDocumento } from '../src/store/documentoStore';
import {
  adicionarGrupoDaCrosstab,
  crosstabDosCampos,
  definirMedidaDaCrosstab,
  definirOrigemDaCrosstab,
  definirTotalDoGrupo,
  removerGrupoDaCrosstab,
} from '../src/store/mutacoes';

/** REP-20 (ADR-033 §4): tabela cruzada na paleta, no painel e no canvas. */
function relatorio(): ReportTemplate {
  const r = parseJrxml(`<?xml version="1.0" encoding="UTF-8"?>
<jasperReport name="r" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<dataset name="itens_ds">
		<field name="produto" class="java.lang.String"/>
		<field name="loja" class="java.lang.String"/>
		<field name="quantidade" class="java.lang.Long"/>
	</dataset>
	<field name="categoria" class="java.lang.String"/>
	<field name="cliente" class="java.lang.String"/>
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
	<summary height="200"/>
</jasperReport>`);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const NO_SUMMARY: CaminhoDeElemento = { banda: { tipo: 'secao', secao: 'summary' }, indice: 0 };
const crosstab = (t: ReportTemplate) => t.bands.summary!.elements[0] as CrosstabElement;
const comCrosstab = (x: CrosstabElement): ReportTemplate => {
  const t = relatorio();
  return { ...t, bands: { ...t.bands, summary: { ...t.bands.summary!, elements: [x] } } };
};

describe('REP-20 · paleta e mutações da tabela cruzada', () => {
  it('a paleta cruza o primeiro texto (linha) pelo segundo (coluna) e soma o primeiro numérico, com totais', () => {
    const t = relatorio();
    const x = crosstabDosCampos(t.dataContract.fields)!;
    expect(x).toMatchObject({
      rowGroups: [{ name: 'linha', bucketExpression: '$F{categoria}', bucketClass: 'java.lang.String', totalPosition: 'End' }],
      columnGroups: [{ name: 'coluna', bucketExpression: '$F{cliente}', totalPosition: 'End' }],
      measures: [{ name: 'medida', calculation: 'Sum', valueExpression: '$F{total}', valueClass: 'java.math.BigDecimal' }],
    });
    expect(x.cells.map((c) => [c.rowTotalGroup, c.columnTotalGroup, (c.contents.elements[0] as { expression: string }).expression])).toEqual([
      [undefined, undefined, '$V{medida}'],
      [undefined, 'coluna', '$V{medida_coluna_ALL}'],
      ['linha', undefined, '$V{medida_linha_ALL}'],
      ['linha', 'coluna', '$V{medida_linha_coluna_ALL}'],
    ]);
    expect(x.bounds).toMatchObject({ width: 555, height: 20 + 20 * 2 });
    const doc = comCrosstab(x);
    expect(validarDocumento(doc)).toEqual([]);
    // O JRXML volta igual (o harness e o CrosstabTest provam o lado da Library).
    const r = parseJrxml(serializeJrxml(doc));
    expect(r.ok && crosstab(r.value)).toEqual(x);

    const itens = t.dataContract.fields.find((f) => f.name === 'itens')!;
    expect(crosstabDosCampos(t.dataContract.fields, itens)).toMatchObject({
      datasetField: 'itens',
      rowGroups: [{ bucketExpression: '$F{produto}' }],
      columnGroups: [{ bucketExpression: '$F{loja}' }],
      measures: [{ valueExpression: '$F{quantidade}', valueClass: 'java.lang.Long' }],
    });
    expect(crosstabDosCampos([{ name: 'a', type: 'string' }, { name: 'v', type: 'decimal' }])).toBeUndefined();
  });

  it('total liga e desliga com as células; grupo entra e sai até o máximo; tudo continua válido', () => {
    let t = comCrosstab(crosstabDosCampos(relatorio().dataContract.fields)!);
    t = definirTotalDoGrupo(NO_SUMMARY, 'coluna', 0, false)(t);
    expect(crosstab(t).columnGroups[0]).not.toHaveProperty('totalHeader');
    expect(crosstab(t).cells).toHaveLength(2);
    expect(crosstab(t).bounds.width).toBe(555);

    t = adicionarGrupoDaCrosstab(NO_SUMMARY, 'linha')(t);
    expect(crosstab(t).rowGroups.map((g) => [g.name, g.bucketExpression])).toEqual([
      ['linha', '$F{categoria}'],
      ['linha2', '$F{total}'],
    ]);
    expect(crosstab(t).cells.map((c) => c.rowTotalGroup ?? '')).toEqual(['', 'linha', 'linha2']);
    expect(validarDocumento(t)).toEqual([]);
    t = adicionarGrupoDaCrosstab(NO_SUMMARY, 'linha')(adicionarGrupoDaCrosstab(NO_SUMMARY, 'linha')(t));
    expect(crosstab(t).rowGroups).toHaveLength(3);
    t = removerGrupoDaCrosstab(NO_SUMMARY, 'linha')(removerGrupoDaCrosstab(NO_SUMMARY, 'linha')(t));
    expect(crosstab(t).cells.map((c) => c.rowTotalGroup ?? '')).toEqual(['', 'linha']);
    expect(validarDocumento(t)).toEqual([]);
  });

  it('a contagem vira Long; trocar a origem leva grupos e medida para os campos do item', () => {
    let t = comCrosstab(crosstabDosCampos(relatorio().dataContract.fields)!);
    t = definirMedidaDaCrosstab(NO_SUMMARY, 0, { calculation: 'Count' })(t);
    expect(crosstab(t).measures[0]).toMatchObject({ calculation: 'Count', valueClass: 'java.lang.Long' });
    t = definirMedidaDaCrosstab(NO_SUMMARY, 0, { calculation: 'Average' })(t);
    expect(crosstab(t).measures[0]).toMatchObject({ valueClass: 'java.math.BigDecimal' });

    t = definirOrigemDaCrosstab(NO_SUMMARY, 'itens')(t);
    expect(crosstab(t)).toMatchObject({
      datasetField: 'itens',
      rowGroups: [{ bucketExpression: '$F{produto}' }],
      measures: [{ valueExpression: '$F{quantidade}', valueClass: 'java.lang.Long' }],
    });
    expect(validarDocumento(t)).toEqual([]);
  });

  it('o contexto do copiloto resume o que a grade cruza', () => {
    expect(contextoDoRelatorio(comCrosstab(crosstabDosCampos(relatorio().dataContract.fields)!)).texto).toContain(
      'linhas{linha="$F{categoria}"+total} colunas{coluna="$F{cliente}"+total} medidas{medida=Sum("$F{total}")} celulas=4',
    );
  });
});

describe('REP-20 · designer', () => {
  beforeAll(() => {
    if (!('scrollIntoView' in Element.prototype)) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  });
  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useCanvasStore.setState({ zoom: 1, mostrarGrid: false, passoGridMm: 5, snapAtivo: false, guiasDeSnap: null });
  });

  function abrir(t: ReportTemplate = relatorio()) {
    useDocumentoStore.getState().novoDocumento(t);
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
  }

  it('o menu insere a tabela cruzada das linhas no summary e o canvas mostra a grade', () => {
    abrir();
    fireEvent.click(screen.getByText('+ Inserir'));
    fireEvent.click(screen.getByText('Tabela cruzada das linhas do relatório').closest('button')!);
    expect(useDocumentoStore.getState().template!.bands.summary!.elements[0]).toMatchObject({ kind: 'crosstab' });
    expect(screen.getByLabelText('tabela cruzada')).toBeInTheDocument();
    expect(screen.getByText('$V{medida_linha_coluna_ALL}')).toBeInTheDocument();
    expect(screen.getByText('tabela cruzada · linhas do relatório')).toBeInTheDocument();
  });

  it('o painel liga o total e troca o cálculo', () => {
    const x = crosstabDosCampos(relatorio().dataContract.fields)!;
    abrir(comCrosstab({ ...x, rowGroups: x.rowGroups.map((g) => ({ ...g, totalPosition: 'None' as const })) }));
    const alvo = screen.getByTestId('el-summary/0');
    fireEvent.pointerDown(alvo, { pointerId: 1 });
    fireEvent.pointerUp(alvo, { pointerId: 1 });
    // A linha começa sem total; o checkbox liga o total (e a célula dele).
    fireEvent.click(screen.getByLabelText('Total do grupo linha'));
    expect(crosstab(useDocumentoStore.getState().template!).rowGroups[0]?.totalPosition).toBe('End');
    fireEvent.click(screen.getAllByLabelText('Cálculo da medida medida').find((e) => e.tagName === 'INPUT')!);
    fireEvent.click(screen.getByRole('option', { name: 'Contagem' }));
    expect(crosstab(useDocumentoStore.getState().template!).measures[0]).toMatchObject({ calculation: 'Count', valueClass: 'java.lang.Long' });
    expect(screen.getByLabelText('Célula: Dados')).toBeInTheDocument();
  });
});
