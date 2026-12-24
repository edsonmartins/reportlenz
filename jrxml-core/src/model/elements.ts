/**
 * Elementos de banda (RFC-001 §3) — subconjunto para fatura, comprovante,
 * formulário e etiqueta A4. Expansões (charts 2D etc.) são incrementais;
 * charts 3D não existem no JR7 (RFC-001 §7) e ficam fora do modelo.
 *
 * Expressões (`expression`, `printWhenExpression`, ...) usam a sintaxe
 * JasperReports (`$F{...}`/`$P{...}`/`$V{...}`) e são validadas contra o
 * contrato de dados pelo `validateContract` (tarefa 6.2) — nunca contra banco.
 */
import type { Bounds, Pen, Preservado } from './primitives.js';
import type { ConditionalStyle, StyleProps } from './styles.js';
import type { VariableCalculation } from './contract.js';

/** Posição de um elemento quando o que está acima dele estica (`positionType` do JRXML 7). */
export type PositionType = 'FixRelativeToTop' | 'Float' | 'FixRelativeToBottom';

/** Esticamento de um elemento (`stretchType` do JRXML 7; os `RelativeTo*` antigos o loader da 7.x recusa). */
export type StretchType = 'NoStretch' | 'ContainerHeight' | 'ContainerBottom' | 'ElementGroupHeight' | 'ElementGroupBottom';

/** Propriedades comuns a todo elemento posicionado numa banda. */
export interface ElementBase {
  /** Atributo `key` do JRXML — identificação estável no design. */
  key?: string;
  bounds: Bounds;
  /** Referência a estilo nomeado do relatório. */
  styleRef?: string;
  /** Sobrescritas locais de estilo (vencem o `styleRef`). */
  style?: StyleProps;
  printWhenExpression?: string;
  /** Posição quando um elemento acima estica (REP-12). Ausente = `FixRelativeToTop`, não se move. */
  positionType?: PositionType;
  /** Como o elemento estica junto com a banda ou o grupo (REP-12). Ausente = `NoStretch`. */
  stretchType?: StretchType;
  /** Remove a faixa do elemento quando ele sai em branco e nada mais a ocupa (REP-12). */
  removeLineWhenBlank?: boolean;
  /** `false` imprime o valor só quando muda em relação à linha anterior (REP-12). Ausente = `true`. */
  printRepeatedValues?: boolean;
  /** O que o JRXML trouxe e o modelo não conhece (REP-10). */
  preservado?: Preservado;
}

/**
 * Quando a expressão é avaliada (`evaluationTime` do JRXML 7; REP-11). Ausente = `Now`, na hora em que
 * o elemento é impresso. `Report` espera o fim do relatório (o total de páginas do "Página X de Y"),
 * `Group` o fim do grupo de `evaluationGroup`, `Auto` cada variável no seu próprio reset.
 */
export type EvaluationTime = 'Now' | 'Report' | 'Page' | 'Column' | 'Group' | 'Band' | 'Auto' | 'Master';

/** Momento de avaliação, comum a textField e image. */
export interface Avaliacao {
  evaluationTime?: EvaluationTime;
  /** Grupo cujo fim dispara a avaliação; só com `evaluationTime === 'Group'`. */
  evaluationGroup?: string;
}

/** Interpretação do texto (REP-21): `styled` aceita `<style>`, `html` um subconjunto de HTML, `rtf` RTF. */
export type Markup = 'none' | 'styled' | 'html' | 'rtf';

/** Espaçamento entre linhas (`lineSpacing` do `<paragraph>`); `lineSpacingSize` vale em AtLeast/Fixed/Proportional. */
export type LineSpacing = 'Single' | '1_1_2' | 'Double' | 'AtLeast' | 'Fixed' | 'Proportional';

export interface TabStop {
  /** Posição em pt a partir da margem esquerda do texto. */
  position: number;
  /** Ausente = Left (padrão do engine). */
  alignment?: 'Left' | 'Center' | 'Right';
}

/** `<paragraph>` de staticText/textField (REP-21); medidas em pt. */
export interface Paragraph {
  lineSpacing?: LineSpacing;
  lineSpacingSize?: number;
  firstLineIndent?: number;
  leftIndent?: number;
  rightIndent?: number;
  spacingBefore?: number;
  spacingAfter?: number;
  tabStopWidth?: number;
  tabStops?: TabStop[];
  /** O que o `<paragraph>` trouxe e o modelo não conhece (ADR-031). */
  preservado?: Preservado;
}

/** O que staticText e textField têm de texto rico (REP-21). */
export interface TextoRico {
  markup?: Markup;
  paragraph?: Paragraph;
}

/** Tipo do hyperlink no JR 7 (`linkType`); `Null` e `Custom` ficam fora do subconjunto. */
export type HyperlinkType = 'None' | 'Reference' | 'LocalAnchor' | 'LocalPage' | 'RemoteAnchor' | 'RemotePage';

/** Janela de destino do hyperlink (`linkTarget`); `Custom` fica fora do subconjunto. */
export type HyperlinkTarget = 'Self' | 'Blank' | 'Parent' | 'Top';

/**
 * Hyperlink, âncora e marcador do PDF (REP-21), em textField e image. No JRXML 7 os atributos são
 * `linkType`/`linkTarget`/`bookmarkLevel`; as expressões são filhos com o mesmo nome da propriedade.
 */
export interface Link {
  linkType?: HyperlinkType;
  linkTarget?: HyperlinkTarget;
  /** URL (Reference) ou documento remoto (RemoteAnchor/RemotePage). */
  hyperlinkReferenceExpression?: string;
  /** Âncora de destino (LocalAnchor/RemoteAnchor). */
  hyperlinkAnchorExpression?: string;
  /** Página de destino, inteiro (LocalPage/RemotePage). */
  hyperlinkPageExpression?: string;
  hyperlinkTooltipExpression?: string;
  /** Nome da âncora que este elemento define (destino de LocalAnchor). */
  anchorNameExpression?: string;
  /** Nível no sumário (bookmarks) do PDF; exige `anchorNameExpression`. */
  bookmarkLevel?: number;
}

/** Texto fixo (rótulos de formulário, títulos). */
export interface StaticText extends ElementBase, TextoRico {
  kind: 'staticText';
  text: string;
}

/** Campo de texto orientado a expressão — o elemento central do produto. */
export interface TextField extends ElementBase, Avaliacao, TextoRico, Link {
  kind: 'textField';
  /** Ex.: `$F{cliente_nome}`, `$V{total_pagina}`. */
  expression: string;
  /** Formatação de valor (ex.: `¤ #,##0.00` pt-BR, `dd/MM/yyyy`). */
  pattern?: string;
  blankWhenNull?: boolean;
  /** Estica verticalmente para caber o conteúdo (textos longos). */
  textAdjust?: 'CutText' | 'StretchHeight' | 'ScaleFont';
  conditionalStyles?: ConditionalStyle[];
}

/** Linha (separadores de fatura/formulário). */
export interface Line extends ElementBase {
  kind: 'line';
  direction?: 'TopDown' | 'BottomUp';
  pen?: Pen;
}

/** Retângulo (molduras, fundos de seção). */
export interface Rectangle extends ElementBase {
  kind: 'rectangle';
  /** Raio dos cantos arredondados. */
  radius?: number;
  pen?: Pen;
}

/** Elipse. */
export interface Ellipse extends ElementBase {
  kind: 'ellipse';
  pen?: Pen;
}

/** Quebra de página ou de coluna (REP-13). Sem conteúdo: só a posição vertical importa. */
export interface BreakElement extends ElementBase {
  kind: 'break';
  /** `type` no JRXML. Ausente = `Page`. */
  breakType?: 'Page' | 'Column';
}

/** Imagem (logotipo). A origem vem de expressão — nunca de banco. */
export interface ImageElement extends ElementBase, Avaliacao, Link {
  kind: 'image';
  /** Ex.: `$P{logo_url}` ou recurso embutido. */
  expression: string;
  scaleImage?: 'Clip' | 'FillFrame' | 'RetainShape' | 'RealHeight' | 'RealSize';
  onErrorType?: 'Error' | 'Blank' | 'Icon';
}

/**
 * Simbologias do barcode4j cobertas pelo subconjunto. O nome é o sufixo do kind no JRXML
 * (`barcode4j:<nome>`). UPC-A, UPC-E, Codabar, EAN-128 e as postais entraram no REP-22.
 */
export type BarcodeType =
  | 'Code128'
  | 'Code39'
  | 'EAN13'
  | 'EAN8'
  | 'Interleaved2Of5'
  | 'UPCA'
  | 'UPCE'
  | 'Codabar'
  | 'EAN128'
  | 'RoyalMailCustomer'
  | 'USPSIntelligentMail'
  | 'POSTNET'
  | 'QRCode'
  | 'DataMatrix'
  | 'PDF417';

/** Simbologias LINEARES — as únicas com texto legível (ADR-023). Inclui as postais de 4 estados. */
export const BARCODES_LINEARES: readonly BarcodeType[] = [
  'Code128',
  'Code39',
  'EAN13',
  'EAN8',
  'Interleaved2Of5',
  'UPCA',
  'UPCE',
  'Codabar',
  'EAN128',
  'RoyalMailCustomer',
  'USPSIntelligentMail',
  'POSTNET',
];

/** Todas as simbologias, lineares primeiro e 2D no fim (ordem das listas de escolha). */
export const BARCODES: readonly BarcodeType[] = [...BARCODES_LINEARES, 'QRCode', 'DataMatrix', 'PDF417'];

/** Posição do texto legível sob/sobre as barras (`textPosition` do barcode4j). */
export type TextPosition = 'none' | 'bottom' | 'top';

/** Código de barras/QR (etiquetas A4, comprovantes). */
export interface BarcodeElement extends ElementBase {
  kind: 'barcode';
  barcodeType: BarcodeType;
  /** Expressão que produz o conteúdo codificado. */
  expression: string;
  /**
   * Texto legível (ADR-023) — só em simbologias lineares. Ausente = default
   * do engine (embaixo). `none` some com o texto (ex.: chave do DANFE, que
   * já vem formatada em 11 blocos ao lado).
   */
  textPosition?: TextPosition;
  /** O que o `<component>` trouxe e o modelo não conhece (REP-10). */
  preservadoDoComponente?: Preservado;
}

/**
 * Sub-relatório em modo Push: recebe template e datasource por expressão.
 * Não existe variante com conexão JDBC (ADR-003).
 */
export interface SubreportElement extends ElementBase {
  kind: 'subreport';
  /** Expressão que resolve o template do sub-relatório. */
  templateExpression: string;
  /** Expressão do datasource (coleção vinda do payload). */
  dataSourceExpression?: string;
  /** Parâmetros repassados: nome → expressão. */
  parameters: SubreportParameter[];
  /** Variáveis do sub-relatório devolvidas ao relatório (REP-15). */
  returnValues?: SubreportReturnValue[];
}

/** Retorno de uma variável do sub-relatório para uma variável do relatório (`<returnValue>`). */
export interface SubreportReturnValue {
  /** Variável do sub-relatório (no template filho). */
  subreportVariable: string;
  /** Variável deste relatório que recebe o valor. */
  toVariable: string;
  /** Como acumular a cada execução do sub-relatório. Ausente = `Nothing` (o último valor). */
  calculation?: VariableCalculation;
}

export interface SubreportParameter {
  name: string;
  expression: string;
}

/** Frame: contêiner com box próprio que agrupa elementos filhos. */
export interface FrameElement extends ElementBase {
  kind: 'frame';
  elements: Element[];
}

/**
 * Tabela em modo Push: alimentada por um campo-coleção do contrato de dados
 * (`datasetField`), nunca por query.
 */
export interface TableElement extends ElementBase {
  kind: 'table';
  /** Nome do campo (coleção) do contrato que alimenta as linhas. */
  datasetField: string;
  columns: ColunaDeTabela[];
  /** O que o `<component>` trouxe e o modelo não conhece (REP-10). */
  preservadoDoComponente?: Preservado;
}

/**
 * Lista (`<component kind="list">`, REP-18) em modo Push, como a tabela (ADR-003): o bloco
 * `elements` se repete por item do campo-coleção `datasetField`, com layout livre. As expressões de
 * dentro enxergam os `itemFields` da coleção.
 */
export interface ListElement extends ElementBase {
  kind: 'list';
  /** Nome do campo (coleção) do contrato que alimenta as repetições. */
  datasetField: string;
  /** Altura de cada repetição (`<contents height>`). */
  contentsHeight: number;
  /** Largura de cada repetição (`<contents width>`); o engine exige no Horizontal. */
  contentsWidth?: number;
  /** Ausente = Vertical (padrão do engine). Horizontal preenche lado a lado. */
  printOrder?: 'Vertical' | 'Horizontal';
  /** No Horizontal, ignora a largura do elemento e usa a da página. */
  ignoreWidth?: boolean;
  /** Bloco repetido; posições relativas à repetição. */
  elements: Element[];
  /** O que o `<component>` trouxe e o modelo não conhece (REP-10). */
  preservadoDoComponente?: Preservado;
  /** O que o `<contents>` trouxe e o modelo não conhece (REP-10). */
  preservadoDoConteudo?: Preservado;
}

/** Tipos de gráfico do subconjunto (ADR-032); os demais `chartType` são recusados no parse. */
export type ChartType = 'pie' | 'bar' | 'stackedBar' | 'line' | 'area';
export const GRAFICOS: readonly ChartType[] = ['pie', 'bar', 'stackedBar', 'line', 'area'];
/** Tipos com `showLabels` no plot (pizza e barras). */
export const GRAFICOS_COM_ROTULOS: readonly ChartType[] = ['pie', 'bar', 'stackedBar'];

/**
 * Série de um gráfico. Na pizza valem `keyExpression`, `valueExpression` e `labelExpression`; nos de
 * categoria, `seriesExpression`, `categoryExpression`, `valueExpression` e `labelExpression`.
 */
export interface SerieDeGrafico {
  seriesExpression?: string;
  categoryExpression?: string;
  keyExpression?: string;
  valueExpression: string;
  labelExpression?: string;
  preservado?: Preservado;
}

/** Cor de uma série (`<seriesColor order color>`), na ordem das séries. */
export interface CorDeSerie {
  order: number;
  color: string;
}

/**
 * Gráfico 2D (`kind="chart"`, ADR-032, REP-19). Com `datasetField`, os dados vêm de um campo-coleção
 * do contrato (datasetRun, como a lista); sem ele, acumulam as linhas do relatório, zeradas a cada
 * `resetType` (padrão `Report`).
 */
export interface ChartElement extends ElementBase, Avaliacao {
  kind: 'chart';
  chartType: ChartType;
  datasetField?: string;
  /** Só sem `datasetField`. */
  resetType?: 'Report' | 'Group';
  resetGroup?: string;
  series: SerieDeGrafico[];
  titleExpression?: string;
  subtitleExpression?: string;
  /** Ausente = o padrão do engine (legenda visível). */
  showLegend?: boolean;
  /** Só nos de categoria. */
  orientation?: 'Vertical' | 'Horizontal';
  seriesColors?: CorDeSerie[];
  /** Só em `GRAFICOS_COM_ROTULOS`. */
  showLabels?: boolean;
  /** O que o `<dataset>` trouxe e o modelo não conhece (REP-10). */
  preservadoDoDataset?: Preservado;
  /** O que o `<plot>` trouxe e o modelo não conhece (REP-10), como `<itemLabel>`. */
  preservadoDoPlot?: Preservado;
}

/** Coluna simples ou grupo (merge de cabeçalho — `column kind="group"` no JR7). */
export type ColunaDeTabela = TableColumn | TableColumnGroup;

export interface TableColumn {
  width: number;
  header?: TableCell;
  detail: TableCell;
  footer?: TableCell;
  /** O que o JRXML trouxe e o modelo não conhece (REP-10). */
  preservado?: Preservado;
}

/**
 * Grupo de colunas (Fase 3): o `header` é a célula MESCLADA que cobre as
 * colunas filhas; a largura é a soma das filhas. Aninhável.
 */
export interface TableColumnGroup {
  /** Largura total (soma das filhas — o JR exige o atributo). */
  width: number;
  header: TableCell;
  columns: ColunaDeTabela[];
  /** O que o JRXML trouxe e o modelo não conhece (REP-10). */
  preservado?: Preservado;
}

/** Distingue grupo de coluna simples. */
export function eGrupoDeColunas(coluna: ColunaDeTabela): coluna is TableColumnGroup {
  return 'columns' in coluna;
}

/** Contagem de colunas FOLHA (o que o leitor vê como colunas). */
export function contarColunasFolha(colunas: ColunaDeTabela[]): number {
  return colunas.reduce((n, c) => n + (eGrupoDeColunas(c) ? contarColunasFolha(c.columns) : 1), 0);
}

export interface TableCell {
  height: number;
  styleRef?: string;
  elements: Element[];
  /** O que o JRXML trouxe e o modelo não conhece (REP-10). */
  preservado?: Preservado;
}

/** União discriminada de todos os elementos do subconjunto (RFC-001 §3). */
export type Element =
  | StaticText
  | TextField
  | Line
  | Rectangle
  | Ellipse
  | BreakElement
  | ImageElement
  | BarcodeElement
  | SubreportElement
  | FrameElement
  | TableElement
  | ListElement
  | ChartElement
  | CrosstabElement;

// ---------------------------------------------------------------------------
// Tabela cruzada (ADR-033, REP-20)

/** Cálculos de medida do subconjunto. */
export type CalculoDaMedida = 'Sum' | 'Count' | 'DistinctCount' | 'Average' | 'Lowest' | 'Highest' | 'First' | 'Nothing';
export const CALCULOS_DA_MEDIDA: readonly CalculoDaMedida[] = ['Sum', 'Count', 'DistinctCount', 'Average', 'Lowest', 'Highest', 'First', 'Nothing'];
/** Classes Java aceitas no bucket e na medida; ficam como estão no JRXML (round-trip fiel ao Studio). */
export const CLASSES_DA_CROSSTAB: readonly string[] = [
  'java.lang.String',
  'java.lang.Integer',
  'java.lang.Long',
  'java.lang.Short',
  'java.lang.Double',
  'java.lang.Float',
  'java.math.BigDecimal',
  'java.math.BigInteger',
  'java.lang.Boolean',
  'java.util.Date',
  'java.sql.Date',
  'java.sql.Timestamp',
  'java.time.LocalDate',
  'java.time.LocalDateTime',
];
/** Kinds aceitos dentro de uma célula da crosstab (ADR-033 §2). */
export const KINDS_NA_CELULA_DA_CROSSTAB: readonly ElementKind[] = ['staticText', 'textField', 'line', 'rectangle', 'frame'];
/** Limite do V1 de grupos de linha e de coluna. */
export const MAXIMO_DE_GRUPOS_DA_CROSSTAB = 3;

/** Conteúdo de uma célula (`<header>`, `<totalHeader>`, `<contents>`, `<headerCell>`). */
export interface ConteudoDaCrosstab {
  elements: Element[];
  /** Atributos e filhos que o modelo não lê (style, mode, backcolor, `<box>`), REP-10. */
  preservado?: Preservado;
}

/** Grupo de linha (`size` = width) ou de coluna (`size` = height). */
export interface GrupoDaCrosstab {
  name: string;
  /** `$F` da origem (item da coleção ou relatório). */
  bucketExpression: string;
  bucketClass: string;
  /** Ausente = Ascending. */
  order?: 'Ascending' | 'Descending';
  /** Ausente = None (sem total). */
  totalPosition?: 'Start' | 'End' | 'None';
  size: number;
  header?: ConteudoDaCrosstab;
  totalHeader?: ConteudoDaCrosstab;
  preservado?: Preservado;
  /** O que o `<bucket>` trouxe e o modelo não lê (orderByExpression, comparatorExpression). */
  preservadoDoBucket?: Preservado;
}

export interface MedidaDaCrosstab {
  name: string;
  /** Ausente = Nothing. */
  calculation?: CalculoDaMedida;
  valueExpression: string;
  valueClass: string;
  preservado?: Preservado;
}

/** Célula de dados; com `rowTotalGroup`/`columnTotalGroup`, a de total daquele grupo. */
export interface CelulaDaCrosstab {
  width?: number;
  height?: number;
  rowTotalGroup?: string;
  columnTotalGroup?: string;
  contents: ConteudoDaCrosstab;
  preservado?: Preservado;
}

/**
 * Tabela cruzada (`kind="crosstab"`, ADR-033). Com `datasetField`, os dados vêm de um campo-coleção
 * (datasetRun, como a lista); sem ele, das linhas do relatório. Dentro das células só valem as
 * variáveis da crosstab: `$V{grupo}`, `$V{medida}` e os totais `$V{medida_grupo_ALL}`.
 */
export interface CrosstabElement extends ElementBase {
  kind: 'crosstab';
  datasetField?: string;
  headerCell?: ConteudoDaCrosstab;
  rowGroups: GrupoDaCrosstab[];
  columnGroups: GrupoDaCrosstab[];
  measures: MedidaDaCrosstab[];
  cells: CelulaDaCrosstab[];
  /** O que o `<dataset>` trouxe e o modelo não lê (REP-10). */
  preservadoDoDataset?: Preservado;
}

/** Discriminante de `Element` (`element.kind`). */
export type ElementKind = Element['kind'];
