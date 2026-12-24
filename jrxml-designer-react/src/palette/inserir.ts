/**
 * Presets de inserção de elementos (Fase 3, bloco 3 + pendência da paleta).
 *
 * Perfis de barcode pt-BR (tarefa 3.2) com dimensões dos padrões:
 * - Boleto bancário: ITF-25 (Interleaved 2 of 5), ~103×13mm (FEBRABAN);
 * - DANFE (chave de acesso NF-e, 44 dígitos): CODE-128C, ~80×12mm (SEFAZ);
 * - QR (NFC-e/Pix): quadrado ~25mm.
 * As expressões nascem com amostras literais VÁLIDAS — troque por `$F{...}`
 * no expression editor.
 */
import type { ChartElement, ChartType, Element, FieldDecl, ListElement, TableElement, TextField } from '@archbase/reportlenz-jrxml-core';
import { mmParaPt } from '../canvas/geometria';
import { camposDoGrafico, colunaDoCampo, patternDoCampo, serieDoGrafico } from '../store/mutacoes';

export interface PresetDeElemento {
  grupo: 'básicos' | 'paginação' | 'barcode';
  rotulo: string;
  criar: () => Element;
}

const pt = (mm: number) => Math.round(mmParaPt(mm));

export const PRESETS_DE_ELEMENTO: PresetDeElemento[] = [
  {
    grupo: 'básicos',
    rotulo: 'Texto fixo',
    criar: () => ({ kind: 'staticText', bounds: { x: 5, y: 5, width: 120, height: 16 }, text: 'Texto' }),
  },
  {
    grupo: 'básicos',
    rotulo: 'Campo (expressão)',
    criar: () => ({ kind: 'textField', bounds: { x: 5, y: 5, width: 160, height: 16 }, expression: '""' }),
  },
  {
    grupo: 'básicos',
    rotulo: 'Linha',
    criar: () => ({ kind: 'line', bounds: { x: 5, y: 5, width: 200, height: 1 }, pen: { lineWidth: 0.5 } }),
  },
  {
    grupo: 'básicos',
    rotulo: 'Retângulo',
    criar: () => ({ kind: 'rectangle', bounds: { x: 5, y: 5, width: 120, height: 40 }, pen: { lineWidth: 0.5 } }),
  },
  {
    grupo: 'básicos',
    rotulo: 'Elipse',
    // REP-16: já existia no modelo, no canvas e no painel; faltava a paleta.
    criar: () => ({ kind: 'ellipse', bounds: { x: 5, y: 5, width: 40, height: 40 }, pen: { lineWidth: 0.5 } }),
  },
  {
    grupo: 'básicos',
    rotulo: 'Frame (contêiner)',
    criar: () => ({ kind: 'frame', bounds: { x: 5, y: 5, width: 200, height: 60 }, elements: [] }),
  },
  {
    grupo: 'básicos',
    rotulo: 'Imagem',
    criar: () => ({ kind: 'image', bounds: { x: 5, y: 5, width: 80, height: 40 }, expression: '""', scaleImage: 'RetainShape' }),
  },
  {
    grupo: 'básicos',
    rotulo: 'Quebra de página',
    // REP-13: altura 1; o que vem abaixo dela na banda vai para a próxima página.
    criar: () => ({ kind: 'break', bounds: { x: 0, y: 5, width: 200, height: 1 } }),
  },
  {
    grupo: 'básicos',
    rotulo: 'Quebra de coluna',
    criar: () => ({ kind: 'break', bounds: { x: 0, y: 5, width: 200, height: 1 }, breakType: 'Column' }),
  },
  {
    grupo: 'básicos',
    rotulo: 'Sub-relatório',
    // Contrato do filho via parâmetros; datasource sobre coleção do contrato (ajuste no painel).
    criar: () => ({
      kind: 'subreport',
      bounds: { x: 5, y: 5, width: 300, height: 30 },
      // ADR-020: literal "repo:<codename>" de um template PUBLICADO (o checker aponta até ajustar).
      templateExpression: '"repo:codename_publicado"',
      parameters: [],
    }),
  },
  // REP-17: atalhos como os Composite Elements do Studio.
  {
    grupo: 'paginação',
    rotulo: 'Número da página',
    criar: () => ({ kind: 'textField', bounds: { x: 5, y: 2, width: 40, height: 16 }, expression: '$V{PAGE_NUMBER}' }),
  },
  {
    grupo: 'paginação',
    rotulo: 'Total de páginas',
    // O total só existe no fim do relatório (REP-11).
    criar: () => ({ kind: 'textField', bounds: { x: 5, y: 2, width: 40, height: 16 }, expression: '$V{PAGE_NUMBER}', evaluationTime: 'Report' }),
  },
  {
    grupo: 'paginação',
    rotulo: 'Página X de Y',
    // Dois campos num frame: o da página atual e o do total, avaliado no fim do relatório.
    criar: () => ({
      kind: 'frame',
      bounds: { x: 5, y: 2, width: 160, height: 16 },
      elements: [
        {
          kind: 'textField',
          bounds: { x: 0, y: 0, width: 110, height: 16 },
          style: { hAlign: 'Right' },
          expression: '"Página " + $V{PAGE_NUMBER} + " de"',
        },
        { kind: 'textField', bounds: { x: 110, y: 0, width: 50, height: 16 }, expression: '" " + $V{PAGE_NUMBER}', evaluationTime: 'Report' },
      ],
    }),
  },
  {
    grupo: 'paginação',
    rotulo: 'Data e hora atuais',
    criar: () => ({
      kind: 'textField',
      bounds: { x: 5, y: 2, width: 120, height: 16 },
      expression: 'new java.util.Date()',
      pattern: 'dd/MM/yyyy HH:mm',
    }),
  },
  {
    grupo: 'barcode',
    rotulo: 'Code128',
    criar: () => ({
      kind: 'barcode',
      bounds: { x: 5, y: 5, width: pt(60), height: pt(12) },
      barcodeType: 'Code128',
      expression: '"REPORTLENZ-0001"',
    }),
  },
  {
    grupo: 'barcode',
    rotulo: 'QR Code (NFC-e/Pix)',
    criar: () => ({
      kind: 'barcode',
      bounds: { x: 5, y: 5, width: pt(25), height: pt(25) },
      barcodeType: 'QRCode',
      expression: '"https://exemplo.com/pedido/123"',
    }),
  },
  {
    grupo: 'barcode',
    rotulo: 'Boleto bancário (ITF-25)',
    criar: () => ({
      kind: 'barcode',
      bounds: { x: 5, y: 5, width: pt(103), height: pt(13) },
      barcodeType: 'Interleaved2Of5',
      // 44 dígitos (comprimento PAR, exigência do ITF) — amostra FEBRABAN.
      expression: '"03399876543210987654321098765432109876543210"',
    }),
  },
  {
    grupo: 'barcode',
    rotulo: 'DANFE — chave NF-e (Code128)',
    criar: () => ({
      kind: 'barcode',
      bounds: { x: 5, y: 5, width: pt(80), height: pt(12) },
      barcodeType: 'Code128',
      // Chave de acesso de 44 dígitos (amostra).
      expression: '"35200114200166000187550010000000046550000000"',
    }),
  },
];

/**
 * Tabela para um campo-coleção do contrato (REP-16): uma coluna por campo do item, com cabeçalho e
 * `$F{...}` no detail. A paleta só a oferece para coleções com campos de item declarados.
 */
export function tabelaDaColecao(colecao: FieldDecl): TableElement {
  const columns = (colecao.itemFields ?? []).map(colunaDoCampo);
  const largura = columns.reduce((soma, c) => soma + c.width, 0);
  return { kind: 'table', bounds: { x: 0, y: 5, width: largura, height: 30 }, datasetField: colecao.name, columns };
}

const LARGURA_DO_CAMPO_NA_LISTA = 80;
const ALTURA_DA_REPETICAO = 16;

/** Campo do item dentro da lista (REP-18): `$F{campo}` na posição x da repetição. */
function campoDaLista(campo: FieldDecl, x: number, altura: number): TextField {
  const pattern = patternDoCampo(campo);
  return {
    kind: 'textField',
    bounds: { x, y: 0, width: LARGURA_DO_CAMPO_NA_LISTA, height: altura },
    expression: `$F{${campo.name}}`,
    ...(pattern ? { pattern } : {}),
  };
}

/**
 * Lista para um campo-coleção do contrato (REP-18): um campo por item, lado a lado, numa repetição
 * de 16 pt. A largura da repetição acompanha a do elemento, para o Horizontal já funcionar.
 */
export function listaDaColecao(colecao: FieldDecl): ListElement {
  const elements = (colecao.itemFields ?? []).map((c, i) => campoDaLista(c, i * LARGURA_DO_CAMPO_NA_LISTA, ALTURA_DA_REPETICAO));
  const largura = Math.max(LARGURA_DO_CAMPO_NA_LISTA, elements.length * LARGURA_DO_CAMPO_NA_LISTA);
  return {
    kind: 'list',
    bounds: { x: 0, y: 5, width: largura, height: ALTURA_DA_REPETICAO },
    datasetField: colecao.name,
    contentsHeight: ALTURA_DA_REPETICAO,
    contentsWidth: largura,
    elements,
  };
}

/** Acrescenta `$F{campo}` à direita do bloco repetido, alargando a repetição (e o elemento) se precisar. */
export function comCampoNaLista(lista: ListElement, campo: FieldDecl): ListElement {
  const x = lista.elements.reduce((fim, e) => Math.max(fim, e.bounds.x + e.bounds.width), 0);
  const fim = x + LARGURA_DO_CAMPO_NA_LISTA;
  const contentsWidth = Math.max(lista.contentsWidth ?? lista.bounds.width, fim);
  return {
    ...lista,
    contentsWidth,
    bounds: { ...lista.bounds, width: Math.max(lista.bounds.width, contentsWidth) },
    elements: [...lista.elements, campoDaLista(campo, x, lista.contentsHeight)],
  };
}

// ---------------------------------------------------------------------------
// Gráficos (REP-19, ADR-032)


/**
 * Gráfico pré-preenchido: com `colecao`, das linhas do campo-coleção (itemFields); sem ela, das linhas do
 * relatório (fields de topo). Devolve `undefined` quando faltam campo texto e campo numérico.
 */
export function graficoDosCampos(tipo: ChartType, campos: readonly FieldDecl[], colecao?: FieldDecl): ChartElement | undefined {
  const escolha = camposDoGrafico(colecao ? colecao.itemFields ?? [] : campos.filter((c) => c.type !== 'collection'));
  if (!escolha) return undefined;
  return {
    kind: 'chart',
    bounds: { x: 0, y: 5, width: tipo === 'pie' ? 250 : 360, height: 180 },
    chartType: tipo,
    ...(colecao ? { datasetField: colecao.name } : {}),
    series: [serieDoGrafico(tipo, escolha.categoria.name, escolha.valor.name)],
    ...(tipo === 'pie' ? { showLabels: true } : {}),
  };
}
