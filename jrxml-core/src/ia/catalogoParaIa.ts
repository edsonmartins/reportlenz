/**
 * Catálogo do modelo para a IA (ADR-029 D4, REP-25; change copiloto-no-editor/2.1).
 *
 * Descreve, para o modelo de linguagem, os elementos, as propriedades, os
 * tipos, os enums e as bandas do subconjunto do jrxml-core — só o que vale no
 * documento, sem nada de UI (como o CatalogoLLMService do Mentors IPaaS).
 * As ferramentas do copiloto usam o mesmo catálogo para recusar o que não
 * existe (REP-27), e o servidor recebe o resumo e o hash.
 *
 * O catálogo é AMARRADO aos tipos do modelo: os descritores usam mapped types
 * com `-?` sobre as interfaces e os enums usam `Record<União, true>`. Uma
 * propriedade, um `kind` ou um valor de enum novo no modelo quebra o `tsc`
 * até ser descrito aqui; o teste `catalogoParaIa.test.ts` confere o mesmo em
 * tempo de execução, sobre os templates de referência.
 */
import { sha256 } from '../hash/sha256.js';
import type { Band, BandSet, FooterPosition, Group } from '../model/bands.js';
import type { FieldDecl, ParamDecl, VariableCalculation, VariableDecl } from '../model/contract.js';
import type {
  BreakElement,
  Avaliacao,
  BarcodeElement,
  ChartElement,
  CorDeSerie,
  SerieDeGrafico,
  CelulaDaCrosstab,
  ConteudoDaCrosstab,
  GrupoDaCrosstab,
  MedidaDaCrosstab,
  Element,
  ElementBase,
  ElementKind,
  EvaluationTime,
  ImageElement,
  ListElement,
  LineSpacing,
  Link,
  Markup,
  HyperlinkTarget,
  HyperlinkType,
  Paragraph,
  TabStop,
  TextoRico,
  Line,
  PositionType,
  StretchType,
  SubreportParameter,
  SubreportReturnValue,
  TableCell,
  TableColumn,
  TableColumnGroup,
  TextField,
} from '../model/elements.js';
import type { Bounds, Box, PageFormat, Pen, WhenNoDataType } from '../model/primitives.js';
import type { ReportTemplate } from '../model/report.js';
import type { ConditionalStyle, Style, StyleProps } from '../model/styles.js';

// ---------------------------------------------------------------- tipos

/** Objetos aninhados que uma propriedade pode referenciar. */
export type NomeDeObjeto =
  | 'bounds'
  | 'style'
  | 'pen'
  | 'box'
  | 'conditionalStyle'
  | 'subreportParameter'
  | 'subreportReturnValue'
  | 'paragraph'
  | 'tabStop'
  | 'chartSeries'
  | 'seriesColor'
  | 'crosstabGroup'
  | 'crosstabMeasure'
  | 'crosstabCell'
  | 'crosstabContents'
  | 'tableColumn'
  | 'tableCell'
  | 'band'
  | 'group'
  | 'pageFormat'
  | 'styleDef'
  | 'field'
  | 'parameter'
  | 'variable';

export type TipoDePropriedade =
  | { tipo: 'texto' }
  /** Expressão JasperReports: `$F{}`/`$P{}`/`$V{}` do contrato, vocabulário do G7. */
  | { tipo: 'expressao' }
  | { tipo: 'numero'; minimo?: number }
  | { tipo: 'booleano' }
  /** Cor `#RRGGBB`. */
  | { tipo: 'cor' }
  | { tipo: 'enum'; valores: readonly string[] }
  | { tipo: 'objeto'; objeto: NomeDeObjeto }
  | { tipo: 'lista'; de: NomeDeObjeto | 'element' | 'coluna' | 'texto' };

export type DescricaoDePropriedade = TipoDePropriedade & {
  descricao: string;
  obrigatoria?: boolean;
};

/**
 * Chaves fora do alcance da IA: o que o JRXML trouxe e o modelo não conhece (REP-10) não é
 * editável, nem pelo usuário nem pelo copiloto, e por isso não entra no catálogo.
 */
type ForaDoCatalogo = 'preservado' | 'preservadoDoComponente' | 'preservadoDoConteudo' | 'preservadoDoDataset' | 'preservadoDoPlot' | 'preservadoDoBucket';

/** Descritor exaustivo de uma interface: toda chave (inclusive opcional) descrita, fora as de `ForaDoCatalogo`. */
export type Descritor<T> = { [P in Exclude<keyof T, ForaDoCatalogo>]-?: DescricaoDePropriedade };

/** Propriedades próprias de um kind (fora `kind` e a base comum). */
type Proprias<K extends ElementKind> = Omit<Extract<Element, { kind: K }>, 'kind' | keyof ElementBase>;

export interface DescricaoDeElemento<K extends ElementKind = ElementKind> {
  descricao: string;
  propriedades: Descritor<Proprias<K>>;
  /** Regras do subconjunto que o tipo sozinho não expressa. */
  regras?: readonly string[];
}

export interface CatalogoParaIa {
  versao: string;
  unidades: string;
  base: Descritor<ElementBase>;
  elementos: { [K in ElementKind]: DescricaoDeElemento<K> };
  objetos: Record<NomeDeObjeto, Record<string, DescricaoDePropriedade>>;
  bandas: { [B in keyof BandSet]-?: string };
  regras: readonly string[];
}

// ---------------------------------------------------------------- enums

/** Valores de um enum do modelo: o `Record` exige todos e recusa extras. */
function enumDe<T extends string>(todos: Record<T, true>): readonly T[] {
  return Object.keys(todos) as T[];
}

type Valor<T> = NonNullable<T>;

const HORIZONTAL = enumDe<Valor<StyleProps['hAlign']>>({ Left: true, Center: true, Right: true, Justified: true });
const VERTICAL = enumDe<Valor<StyleProps['vAlign']>>({ Top: true, Middle: true, Bottom: true });
const ESTILO_DE_LINHA = enumDe<Valor<Pen['lineStyle']>>({ Solid: true, Dashed: true, Dotted: true, Double: true });
const BARCODE = enumDe<BarcodeElement['barcodeType']>({
  Code128: true,
  Code39: true,
  EAN13: true,
  EAN8: true,
  Interleaved2Of5: true,
  UPCA: true,
  UPCE: true,
  Codabar: true,
  EAN128: true,
  RoyalMailCustomer: true,
  USPSIntelligentMail: true,
  POSTNET: true,
  QRCode: true,
  DataMatrix: true,
  PDF417: true,
});

const enumProp = (valores: readonly string[], descricao: string): DescricaoDePropriedade => ({
  tipo: 'enum',
  valores,
  descricao,
});

// ---------------------------------------------------------------- objetos

const BOUNDS: Descritor<Bounds> = {
  x: { tipo: 'numero', minimo: 0, descricao: 'posição horizontal dentro da banda (ou da célula/frame)', obrigatoria: true },
  y: { tipo: 'numero', minimo: 0, descricao: 'posição vertical dentro da banda', obrigatoria: true },
  width: { tipo: 'numero', minimo: 1, descricao: 'largura; x + width ≤ columnWidth', obrigatoria: true },
  height: { tipo: 'numero', minimo: 1, descricao: 'altura; y + height ≤ altura da banda', obrigatoria: true },
};

const PEN: Descritor<Pen> = {
  lineWidth: { tipo: 'numero', minimo: 0, descricao: 'espessura em pontos (ex.: 0.5)' },
  lineStyle: enumProp(ESTILO_DE_LINHA, 'tipo de traço'),
  lineColor: { tipo: 'cor', descricao: 'cor do traço' },
};

const BOX: Descritor<Box> = {
  pen: { tipo: 'objeto', objeto: 'pen', descricao: 'borda dos quatro lados' },
  topPen: { tipo: 'objeto', objeto: 'pen', descricao: 'borda de cima' },
  leftPen: { tipo: 'objeto', objeto: 'pen', descricao: 'borda da esquerda' },
  bottomPen: { tipo: 'objeto', objeto: 'pen', descricao: 'borda de baixo' },
  rightPen: { tipo: 'objeto', objeto: 'pen', descricao: 'borda da direita' },
  padding: { tipo: 'numero', minimo: 0, descricao: 'espaçamento interno dos quatro lados' },
  topPadding: { tipo: 'numero', minimo: 0, descricao: 'espaçamento interno de cima' },
  leftPadding: { tipo: 'numero', minimo: 0, descricao: 'espaçamento interno da esquerda' },
  bottomPadding: { tipo: 'numero', minimo: 0, descricao: 'espaçamento interno de baixo' },
  rightPadding: { tipo: 'numero', minimo: 0, descricao: 'espaçamento interno da direita' },
};

const STYLE: Descritor<StyleProps> = {
  mode: enumProp(enumDe<Valor<StyleProps['mode']>>({ Opaque: true, Transparent: true }), 'Opaque pinta o backcolor'),
  forecolor: { tipo: 'cor', descricao: 'cor do texto/traço' },
  backcolor: { tipo: 'cor', descricao: 'cor de fundo (só com mode Opaque)' },
  fontName: { tipo: 'texto', descricao: 'fonte embarcada (padrão "DejaVu Sans")' },
  fontSize: { tipo: 'numero', minimo: 1, descricao: 'tamanho da fonte em pontos' },
  bold: { tipo: 'booleano', descricao: 'negrito' },
  italic: { tipo: 'booleano', descricao: 'itálico' },
  underline: { tipo: 'booleano', descricao: 'sublinhado' },
  strikeThrough: { tipo: 'booleano', descricao: 'tachado' },
  hAlign: enumProp(HORIZONTAL, 'alinhamento horizontal do texto'),
  vAlign: enumProp(VERTICAL, 'alinhamento vertical do texto'),
  rotation: enumProp(
    enumDe<Valor<StyleProps['rotation']>>({ None: true, Left: true, Right: true, UpsideDown: true }),
    'rotação do texto',
  ),
  pattern: { tipo: 'texto', descricao: 'formato de valor herdável pelo estilo' },
  lineStyle: enumProp(ESTILO_DE_LINHA, 'tipo de traço padrão'),
  box: { tipo: 'objeto', objeto: 'box', descricao: 'bordas e espaçamento interno' },
};

const CONDITIONAL_STYLE: Descritor<ConditionalStyle> = {
  conditionExpression: { tipo: 'expressao', descricao: 'condição booleana', obrigatoria: true },
  style: { tipo: 'objeto', objeto: 'style', descricao: 'propriedades aplicadas quando a condição vale', obrigatoria: true },
};

const STYLE_DEF: Descritor<Omit<Style, keyof StyleProps>> = {
  name: { tipo: 'texto', descricao: 'nome do estilo, referenciado por styleRef', obrigatoria: true },
  parentStyleRef: { tipo: 'texto', descricao: 'estilo do qual herda' },
  isDefault: { tipo: 'booleano', descricao: 'estilo padrão do relatório (um só)' },
  conditionalStyles: { tipo: 'lista', de: 'conditionalStyle', descricao: 'variações condicionais' },
};

/** Cálculos do JR 7: de variável e de retorno de sub-relatório (REP-15). */
const CALCULOS = enumDe<VariableCalculation>({
  Nothing: true,
  Count: true,
  DistinctCount: true,
  Sum: true,
  Average: true,
  Lowest: true,
  Highest: true,
  StandardDeviation: true,
  Variance: true,
  System: true,
  First: true,
});

const SUBREPORT_PARAMETER: Descritor<SubreportParameter> = {
  name: { tipo: 'texto', descricao: 'parâmetro do sub-relatório', obrigatoria: true },
  expression: { tipo: 'expressao', descricao: 'valor repassado', obrigatoria: true },
};

const SUBREPORT_RETURN_VALUE: Descritor<SubreportReturnValue> = {
  subreportVariable: { tipo: 'texto', descricao: 'variável do sub-relatório', obrigatoria: true },
  toVariable: { tipo: 'texto', descricao: 'variável deste relatório que recebe o valor', obrigatoria: true },
  calculation: enumProp(CALCULOS, 'como acumular a cada execução: Nothing (padrão) fica com o último; Sum soma'),
};

const TAB_STOP: Descritor<TabStop> = {
  position: { tipo: 'numero', minimo: 0, descricao: 'posição da tabulação em pt, a partir da margem do texto', obrigatoria: true },
  alignment: enumProp(enumDe<Valor<TabStop['alignment']>>({ Left: true, Center: true, Right: true }), 'alinhamento na tabulação (padrão Left)'),
};

const CHART_SERIES: Descritor<SerieDeGrafico> = {
  seriesExpression: { tipo: 'expressao', descricao: 'nome da série (ex.: "Vendas"); não na pizza' },
  categoryExpression: { tipo: 'expressao', descricao: 'categoria do eixo; não na pizza' },
  keyExpression: { tipo: 'expressao', descricao: 'fatia; só na pizza' },
  valueExpression: { tipo: 'expressao', descricao: 'valor numérico (ex.: $F{total})', obrigatoria: true },
  labelExpression: { tipo: 'expressao', descricao: 'rótulo do item (opcional)' },
};

const CROSSTAB_CONTENTS: Descritor<ConteudoDaCrosstab> = {
  elements: { tipo: 'lista', de: 'element', descricao: 'staticText, textField, line, rectangle ou frame', obrigatoria: true },
};

const CROSSTAB_GROUP: Descritor<GrupoDaCrosstab> = {
  name: { tipo: 'texto', descricao: 'nome; vira $V{nome} nas células', obrigatoria: true },
  bucketExpression: { tipo: 'expressao', descricao: 'valor do grupo (ex.: $F{categoria})', obrigatoria: true },
  bucketClass: { tipo: 'texto', descricao: 'classe Java do valor (ex.: java.lang.String)', obrigatoria: true },
  order: enumProp(enumDe<Valor<GrupoDaCrosstab['order']>>({ Ascending: true, Descending: true }), 'ordem (padrão Ascending)'),
  totalPosition: enumProp(enumDe<Valor<GrupoDaCrosstab['totalPosition']>>({ Start: true, End: true, None: true }), 'total (padrão None)'),
  size: { tipo: 'numero', minimo: 0, descricao: 'largura (linha) ou altura (coluna) do cabeçalho', obrigatoria: true },
  header: { tipo: 'objeto', objeto: 'crosstabContents', descricao: 'cabeçalho' },
  totalHeader: { tipo: 'objeto', objeto: 'crosstabContents', descricao: 'cabeçalho do total' },
};

const CROSSTAB_MEASURE: Descritor<MedidaDaCrosstab> = {
  name: { tipo: 'texto', descricao: 'nome; vira $V{nome} nas células', obrigatoria: true },
  calculation: enumProp(enumDe<Valor<MedidaDaCrosstab['calculation']>>({ Sum: true, Count: true, DistinctCount: true, Average: true, Lowest: true, Highest: true, First: true, Nothing: true }), 'cálculo'),
  valueExpression: { tipo: 'expressao', descricao: 'valor (ex.: $F{total})', obrigatoria: true },
  valueClass: { tipo: 'texto', descricao: 'classe Java do resultado (Count: java.lang.Long)', obrigatoria: true },
};

const CROSSTAB_CELL: Descritor<CelulaDaCrosstab> = {
  width: { tipo: 'numero', minimo: 0, descricao: 'largura' },
  height: { tipo: 'numero', minimo: 0, descricao: 'altura' },
  rowTotalGroup: { tipo: 'texto', descricao: 'grupo de linha deste total' },
  columnTotalGroup: { tipo: 'texto', descricao: 'grupo de coluna deste total' },
  contents: { tipo: 'objeto', objeto: 'crosstabContents', descricao: 'conteúdo', obrigatoria: true },
};

const SERIES_COLOR: Descritor<CorDeSerie> = {
  order: { tipo: 'numero', minimo: 0, descricao: 'índice da série (0 = primeira)', obrigatoria: true },
  color: { tipo: 'cor', descricao: 'cor #RRGGBB', obrigatoria: true },
};

const PARAGRAPH: Descritor<Paragraph> = {
  lineSpacing: enumProp(
    enumDe<LineSpacing>({ Single: true, '1_1_2': true, Double: true, AtLeast: true, Fixed: true, Proportional: true }),
    'entrelinha; AtLeast, Fixed e Proportional usam lineSpacingSize',
  ),
  lineSpacingSize: { tipo: 'numero', minimo: 0, descricao: 'pt em AtLeast/Fixed; fator em Proportional (1.5 = uma linha e meia)' },
  firstLineIndent: { tipo: 'numero', descricao: 'recuo da primeira linha (pt)' },
  leftIndent: { tipo: 'numero', minimo: 0, descricao: 'recuo à esquerda (pt)' },
  rightIndent: { tipo: 'numero', minimo: 0, descricao: 'recuo à direita (pt)' },
  spacingBefore: { tipo: 'numero', minimo: 0, descricao: 'espaço antes do parágrafo (pt)' },
  spacingAfter: { tipo: 'numero', minimo: 0, descricao: 'espaço depois do parágrafo (pt)' },
  tabStopWidth: { tipo: 'numero', minimo: 1, descricao: 'distância entre tabulações automáticas (pt)' },
  tabStops: { tipo: 'lista', de: 'tabStop', descricao: 'tabulações explícitas' },
};

const TEXTO_RICO: Descritor<TextoRico> = {
  markup: enumProp(
    enumDe<Markup>({ none: true, styled: true, html: true, rtf: true }),
    'none (padrão) literal; styled: <style isBold="true">; html: <b>, <i>, <br>',
  ),
  paragraph: { tipo: 'objeto', objeto: 'paragraph', descricao: 'entrelinha, recuos e tabulações' },
};

const LINK: Descritor<Link> = {
  linkType: enumProp(
    enumDe<HyperlinkType>({ None: true, Reference: true, LocalAnchor: true, LocalPage: true, RemoteAnchor: true, RemotePage: true }),
    'Reference = URL; Local* = deste relatório; Remote* = outro documento',
  ),
  linkTarget: enumProp(enumDe<HyperlinkTarget>({ Self: true, Blank: true, Parent: true, Top: true }), 'onde abrir o link (Blank = nova janela)'),
  hyperlinkReferenceExpression: { tipo: 'expressao', descricao: 'URL do link (Reference) ou do documento remoto' },
  hyperlinkAnchorExpression: { tipo: 'expressao', descricao: 'nome da âncora de destino (LocalAnchor/RemoteAnchor)' },
  hyperlinkPageExpression: { tipo: 'expressao', descricao: 'número da página de destino, inteiro (LocalPage/RemotePage)' },
  hyperlinkTooltipExpression: { tipo: 'expressao', descricao: 'dica mostrada sobre o link' },
  anchorNameExpression: { tipo: 'expressao', descricao: 'nome da âncora que este elemento define' },
  bookmarkLevel: { tipo: 'numero', minimo: 1, descricao: 'nível no sumário do PDF (1 = topo); exige anchorNameExpression' },
};

const TABLE_CELL: Descritor<TableCell> = {
  height: { tipo: 'numero', minimo: 1, descricao: 'altura da célula', obrigatoria: true },
  styleRef: { tipo: 'texto', descricao: 'estilo da célula' },
  elements: { tipo: 'lista', de: 'element', descricao: 'elementos da célula (usam os itemFields da coleção)', obrigatoria: true },
};

/** Coluna simples e grupo de colunas descritos juntos (o grupo tem `columns`). */
const TABLE_COLUMN: Descritor<TableColumn> & Descritor<Pick<TableColumnGroup, 'columns'>> = {
  width: { tipo: 'numero', minimo: 1, descricao: 'largura; no grupo, a soma das filhas', obrigatoria: true },
  header: { tipo: 'objeto', objeto: 'tableCell', descricao: 'cabeçalho (no grupo, a célula mesclada, obrigatória)' },
  detail: { tipo: 'objeto', objeto: 'tableCell', descricao: 'célula de cada item (só coluna simples; obrigatória)' },
  footer: { tipo: 'objeto', objeto: 'tableCell', descricao: 'rodapé da coluna' },
  columns: { tipo: 'lista', de: 'coluna', descricao: 'colunas filhas (só grupo de colunas)' },
};

const BAND: Descritor<Band> = {
  height: { tipo: 'numero', minimo: 0, descricao: 'altura da banda', obrigatoria: true },
  splitType: enumProp(enumDe<Band['splitType']>({ Stretch: true, Prevent: true, Immediate: true }), 'quebra de página'),
  elements: { tipo: 'lista', de: 'element', descricao: 'elementos da banda', obrigatoria: true },
  printWhenExpression: { tipo: 'expressao', descricao: 'imprime a banda só quando verdadeira' },
};

const GROUP: Descritor<Group> = {
  name: { tipo: 'texto', descricao: 'nome do grupo', obrigatoria: true },
  expression: { tipo: 'expressao', descricao: 'quebra quando o valor muda (ex.: $F{cliente})', obrigatoria: true },
  header: { tipo: 'objeto', objeto: 'band', descricao: 'cabeçalho do grupo' },
  footer: { tipo: 'objeto', objeto: 'band', descricao: 'rodapé do grupo (subtotais)' },
  startNewPage: { tipo: 'booleano', descricao: 'cada grupo começa em página nova' },
  startNewColumn: { tipo: 'booleano', descricao: 'cada grupo começa em coluna nova' },
  resetPageNumber: { tipo: 'booleano', descricao: 'reinicia a numeração de página a cada grupo' },
  reprintHeaderOnEachPage: { tipo: 'booleano', descricao: 'repete o cabeçalho do grupo em cada página que ele ocupa' },
  keepTogether: { tipo: 'booleano', descricao: 'tenta manter o grupo inteiro na mesma página' },
  minHeightToStartNewPage: { tipo: 'numero', minimo: 0, descricao: 'espaço mínimo (pt) que precisa sobrar para o grupo começar na página' },
  footerPosition: enumProp(
    enumDe<FooterPosition>({ Normal: true, StackAtBottom: true, ForceAtBottom: true, CollateAtBottom: true }),
    'onde sai o rodapé do grupo: Normal (padrão) logo após o grupo; StackAtBottom/ForceAtBottom no pé da página',
  ),
};

const PAGE_FORMAT: Descritor<PageFormat> = {
  pageWidth: { tipo: 'numero', minimo: 1, descricao: 'largura da página (A4 = 595)', obrigatoria: true },
  pageHeight: { tipo: 'numero', minimo: 1, descricao: 'altura da página (A4 = 842)', obrigatoria: true },
  orientation: enumProp(enumDe<PageFormat['orientation']>({ Portrait: true, Landscape: true }), 'orientação'),
  leftMargin: { tipo: 'numero', minimo: 0, descricao: 'margem esquerda', obrigatoria: true },
  rightMargin: { tipo: 'numero', minimo: 0, descricao: 'margem direita', obrigatoria: true },
  topMargin: { tipo: 'numero', minimo: 0, descricao: 'margem de cima', obrigatoria: true },
  bottomMargin: { tipo: 'numero', minimo: 0, descricao: 'margem de baixo', obrigatoria: true },
  columnCount: { tipo: 'numero', minimo: 1, descricao: 'colunas da página (etiquetas: 2-3)', obrigatoria: true },
  columnWidth: { tipo: 'numero', minimo: 1, descricao: '(pageWidth - margens laterais - espaçamentos) / columnCount', obrigatoria: true },
  columnSpacing: { tipo: 'numero', minimo: 0, descricao: 'espaço entre colunas', obrigatoria: true },
  printOrder: enumProp(enumDe<Valor<PageFormat['printOrder']>>({ Vertical: true, Horizontal: true }), 'ordem de preenchimento das colunas'),
  dpi: { tipo: 'numero', minimo: 1, descricao: 'DPI do documento gerado (vazio = 72); as medidas seguem em pt' },
  whenNoDataType: enumProp(
    enumDe<WhenNoDataType>({ NoPages: true, BlankPage: true, AllSectionsNoDetail: true, NoDataSection: true }),
    'sem dados: NoPages (padrão) não gera páginas; BlankPage página em branco; AllSectionsNoDetail tudo menos o detail; NoDataSection a banda noData',
  ),
  titleNewPage: { tipo: 'booleano', descricao: 'o title sai sozinho na primeira página' },
  summaryNewPage: { tipo: 'booleano', descricao: 'o summary sai numa página própria' },
  summaryWithPageHeaderAndFooter: { tipo: 'booleano', descricao: 'a página do summary leva pageHeader e pageFooter' },
  floatColumnFooter: { tipo: 'booleano', descricao: 'o columnFooter sobe para logo abaixo do último detail' },
  ignorePagination: { tipo: 'booleano', descricao: 'uma página só, sem quebras (HTML e XLSX)' },
};

const ESCALAR = enumDe<ParamDecl['type']>({ string: true, integer: true, decimal: true, boolean: true, date: true, datetime: true });

const FIELD: Descritor<FieldDecl> = {
  name: { tipo: 'texto', descricao: 'nome do campo; pontos agrupam (ex.: cliente.nome)', obrigatoria: true },
  type: enumProp(enumDe<FieldDecl['type']>({ string: true, integer: true, decimal: true, boolean: true, date: true, datetime: true, collection: true }), 'tipo'),
  description: { tipo: 'texto', descricao: 'descrição para quem envia os dados' },
  required: { tipo: 'booleano', descricao: 'o payload precisa trazer o campo' },
  itemFields: { tipo: 'lista', de: 'field', descricao: 'campos de cada item (só collection)' },
};

const PARAMETER: Descritor<ParamDecl> = {
  name: { tipo: 'texto', descricao: 'nome do parâmetro', obrigatoria: true },
  type: enumProp(ESCALAR, 'tipo'),
  description: { tipo: 'texto', descricao: 'descrição' },
  required: { tipo: 'booleano', descricao: 'obrigatório' },
  defaultValueExpression: { tipo: 'expressao', descricao: 'valor padrão' },
};

const VARIABLE: Descritor<VariableDecl> = {
  name: { tipo: 'texto', descricao: 'nome da variável', obrigatoria: true },
  type: enumProp(ESCALAR, 'tipo'),
  calculation: enumProp(
    CALCULOS,
    'cálculo',
  ),
  expression: { tipo: 'expressao', descricao: 'valor acumulado a cada registro' },
  resetType: enumProp(
    enumDe<Valor<VariableDecl['resetType']>>({ None: true, Report: true, Page: true, Column: true, Group: true }),
    'quando zera',
  ),
  resetGroup: { tipo: 'texto', descricao: 'grupo que zera (com resetType Group)' },
  initialValueExpression: { tipo: 'expressao', descricao: 'valor inicial' },
};

// ---------------------------------------------------------------- elementos

/** Momento de avaliação de textField e image (REP-11). */
const AVALIACAO: Descritor<Avaliacao> = {
  evaluationTime: enumProp(
    enumDe<EvaluationTime>({ Now: true, Report: true, Page: true, Column: true, Group: true, Band: true, Auto: true, Master: true }),
    'Now (padrão); Report no fim do relatório (total de páginas); Group no fim de evaluationGroup',
  ),
  evaluationGroup: { tipo: 'texto', descricao: 'nome do grupo; só com evaluationTime Group' },
};

const BASE: Descritor<ElementBase> = {
  key: { tipo: 'texto', descricao: 'identificador estável do elemento no design' },
  bounds: { tipo: 'objeto', objeto: 'bounds', descricao: 'posição e tamanho em pontos', obrigatoria: true },
  styleRef: { tipo: 'texto', descricao: 'nome de um estilo do relatório' },
  style: { tipo: 'objeto', objeto: 'style', descricao: 'sobrescritas locais (vencem o styleRef)' },
  printWhenExpression: { tipo: 'expressao', descricao: 'imprime só quando verdadeira' },
  positionType: enumProp(
    enumDe<PositionType>({ FixRelativeToTop: true, Float: true, FixRelativeToBottom: true }),
    'se algo acima estica: FixRelativeToTop (padrão) fica; Float desce junto',
  ),
  stretchType: enumProp(
    enumDe<StretchType>({ NoStretch: true, ContainerHeight: true, ContainerBottom: true, ElementGroupHeight: true, ElementGroupBottom: true }),
    'NoStretch (padrão); ContainerHeight acompanha a banda (molduras)',
  ),
  removeLineWhenBlank: { tipo: 'booleano', descricao: 'some com a faixa do elemento quando ele sai em branco' },
  printRepeatedValues: { tipo: 'booleano', descricao: 'false: imprime o valor só quando muda (padrão true)' },
};

const ELEMENTOS: CatalogoParaIa['elementos'] = {
  staticText: {
    descricao: 'texto fixo (rótulos, títulos)',
    propriedades: { text: { tipo: 'texto', descricao: 'o texto', obrigatoria: true }, ...TEXTO_RICO },
  },
  textField: {
    descricao: 'campo calculado por expressão (o elemento central)',
    propriedades: {
      expression: { tipo: 'expressao', descricao: 'ex.: $F{cliente.nome}, $V{PAGE_NUMBER}', obrigatoria: true },
      ...TEXTO_RICO,
      ...LINK,
      pattern: { tipo: 'texto', descricao: 'formato: moeda "¤ #,##0.00", data "dd/MM/yyyy"' },
      blankWhenNull: { tipo: 'booleano', descricao: 'mostra vazio quando o valor é nulo' },
      textAdjust: enumProp(
        enumDe<Valor<TextField['textAdjust']>>({ CutText: true, StretchHeight: true, ScaleFont: true }),
        'texto maior que a caixa: corta, estica a altura ou reduz a fonte',
      ),
      conditionalStyles: { tipo: 'lista', de: 'conditionalStyle', descricao: 'estilos condicionais do campo' },
      ...AVALIACAO,
    },
    regras: [
      'Dentro de $F{}/$P{}/$V{} vai só o nome declarado; formatação é sempre o pattern.',
      '"Página X de Y": dois campos; o do total ($V{PAGE_NUMBER}) com evaluationTime Report.',
    ],
  },
  line: {
    descricao: 'linha (separadores)',
    propriedades: {
      direction: enumProp(enumDe<Valor<Line['direction']>>({ TopDown: true, BottomUp: true }), 'direção da diagonal'),
      pen: { tipo: 'objeto', objeto: 'pen', descricao: 'traço' },
    },
  },
  rectangle: {
    descricao: 'retângulo (molduras, fundos)',
    propriedades: {
      radius: { tipo: 'numero', minimo: 0, descricao: 'raio dos cantos arredondados' },
      pen: { tipo: 'objeto', objeto: 'pen', descricao: 'borda' },
    },
  },
  ellipse: {
    descricao: 'elipse',
    propriedades: { pen: { tipo: 'objeto', objeto: 'pen', descricao: 'borda' } },
  },
  break: {
    descricao: 'quebra: o que vem depois dela na banda começa na próxima página (ou coluna)',
    propriedades: {
      breakType: enumProp(enumDe<Valor<BreakElement['breakType']>>({ Page: true, Column: true }), 'Page (padrão) ou Column'),
    },
    regras: ['Ocupa só a posição vertical: use altura 1 e a largura da banda.'],
  },
  image: {
    descricao: 'imagem (logotipo); a origem vem de expressão',
    propriedades: {
      expression: { tipo: 'expressao', descricao: 'ex.: $P{logo}', obrigatoria: true },
      ...LINK,
      scaleImage: enumProp(
        enumDe<Valor<ImageElement['scaleImage']>>({ Clip: true, FillFrame: true, RetainShape: true, RealHeight: true, RealSize: true }),
        'como a imagem cabe na caixa',
      ),
      onErrorType: enumProp(enumDe<Valor<ImageElement['onErrorType']>>({ Error: true, Blank: true, Icon: true }), 'imagem que falha ao carregar'),
      ...AVALIACAO,
    },
  },
  barcode: {
    descricao: 'código de barras ou QR',
    propriedades: {
      barcodeType: enumProp(BARCODE, 'simbologia'),
      expression: { tipo: 'expressao', descricao: 'conteúdo codificado', obrigatoria: true },
      textPosition: enumProp(enumDe<Valor<BarcodeElement['textPosition']>>({ none: true, bottom: true, top: true }), 'texto legível'),
    },
    regras: ['textPosition só vale para as simbologias lineares; não use em QRCode, DataMatrix e PDF417 (ADR-023).'],
  },
  subreport: {
    descricao: 'sub-relatório de um template já publicado',
    propriedades: {
      templateExpression: { tipo: 'expressao', descricao: 'literal "repo:<codename>" ou "repo:<codename>@n"', obrigatoria: true },
      dataSourceExpression: { tipo: 'expressao', descricao: 'coleção do payload que alimenta o sub-relatório' },
      parameters: { tipo: 'lista', de: 'subreportParameter', descricao: 'parâmetros repassados', obrigatoria: true },
      returnValues: {
        tipo: 'lista',
        de: 'subreportReturnValue',
        descricao: 'variáveis do sub-relatório devolvidas a variáveis deste relatório (ex.: um total)',
      },
    },
    regras: [
      'templateExpression é sempre o literal "repo:<codename>" de um template publicado, nunca $P/$F (ADR-020).',
      'returnValues: toVariable é uma variável declarada deste relatório, com calculation System; use-a depois do subreport (evaluationTime Report ou Band).',
    ],
  },
  frame: {
    descricao: 'contêiner com borda própria que agrupa elementos',
    propriedades: { elements: { tipo: 'lista', de: 'element', descricao: 'filhos, com posição relativa ao frame', obrigatoria: true } },
  },
  table: {
    descricao: 'tabela de itens, alimentada por um campo collection do contrato',
    propriedades: {
      datasetField: { tipo: 'texto', descricao: 'nome do field collection que alimenta as linhas', obrigatoria: true },
      columns: { tipo: 'lista', de: 'coluna', descricao: 'colunas simples ou grupos de colunas', obrigatoria: true },
    },
    regras: [
      'As células usam os itemFields da coleção pelo nome (ex.: $F{descricao}).',
      'Fora da tabela, nunca referencie item de coleção.',
    ],
  },
  list: {
    descricao: 'bloco livre que se repete por item de um campo collection do contrato (jr:list)',
    propriedades: {
      datasetField: { tipo: 'texto', descricao: 'nome do field collection que alimenta as repetições', obrigatoria: true },
      contentsHeight: { tipo: 'numero', descricao: 'altura de cada repetição (pt)', obrigatoria: true },
      contentsWidth: { tipo: 'numero', descricao: 'largura de cada repetição (pt); obrigatória no Horizontal' },
      printOrder: enumProp(enumDe<Valor<ListElement['printOrder']>>({ Vertical: true, Horizontal: true }), 'Vertical (padrão) empilha; Horizontal põe lado a lado'),
      ignoreWidth: { tipo: 'booleano', descricao: 'no Horizontal, usa a largura da página em vez da do elemento' },
      elements: { tipo: 'lista', de: 'element', descricao: 'bloco repetido, com posição relativa à repetição', obrigatoria: true },
    },
    regras: [
      'Os elementos de dentro usam os itemFields da coleção pelo nome (ex.: $F{descricao}), como na tabela.',
      'contentsHeight cabe na altura do elemento; no Horizontal, informe contentsWidth.',
    ],
  },
  chart: {
    descricao: 'gráfico 2D (pizza, barras, barras empilhadas, linhas, área)',
    propriedades: {
      chartType: { ...enumProp(enumDe<ChartElement['chartType']>({ pie: true, bar: true, stackedBar: true, line: true, area: true }), 'tipo'), obrigatoria: true },
      datasetField: { tipo: 'texto', descricao: 'field collection dos dados; ausente = linhas do relatório' },
      resetType: enumProp(enumDe<Valor<ChartElement['resetType']>>({ Report: true, Group: true }), 'sem datasetField: quando zerar (padrão Report)'),
      resetGroup: { tipo: 'texto', descricao: 'grupo; só com resetType Group' },
      series: { tipo: 'lista', de: 'chartSeries', descricao: 'ao menos uma', obrigatoria: true },
      titleExpression: { tipo: 'expressao', descricao: 'título' },
      subtitleExpression: { tipo: 'expressao', descricao: 'subtítulo' },
      showLegend: { tipo: 'booleano', descricao: 'legenda (padrão true)' },
      ...AVALIACAO,
      orientation: enumProp(enumDe<Valor<ChartElement['orientation']>>({ Vertical: true, Horizontal: true }), 'não vale na pizza'),
      seriesColors: { tipo: 'lista', de: 'seriesColor', descricao: 'cor por série' },
      showLabels: { tipo: 'booleano', descricao: 'valor em cada fatia/barra; só pie, bar, stackedBar' },
    },
    regras: [
      'Sem datasetField: summary, rodapé de grupo (resetType Group) ou title/pageHeader com evaluationTime Report.',
      'Na pizza, a série tem keyExpression e valueExpression; nos demais, seriesExpression, categoryExpression e valueExpression.',
    ],
  },
  crosstab: {
    descricao: 'tabela cruzada: grupos de linha × coluna com medidas e totais',
    propriedades: {
      datasetField: { tipo: 'texto', descricao: 'field collection dos dados; ausente = linhas do relatório' },
      headerCell: { tipo: 'objeto', objeto: 'crosstabContents', descricao: 'canto superior esquerdo' },
      rowGroups: { tipo: 'lista', de: 'crosstabGroup', descricao: '1 a 3', obrigatoria: true },
      columnGroups: { tipo: 'lista', de: 'crosstabGroup', descricao: '1 a 3', obrigatoria: true },
      measures: { tipo: 'lista', de: 'crosstabMeasure', descricao: 'ao menos uma', obrigatoria: true },
      cells: { tipo: 'lista', de: 'crosstabCell', descricao: 'dados (sem *TotalGroup) e totais', obrigatoria: true },
    },
    regras: [
      'Nas células e cabeçalhos $F não existe: use $V{grupo}, $V{medida}, $V{medida_grupo_ALL} e $V{medida_linha_coluna_ALL}.',
      'Sem datasetField, só no summary ou no rodapé de grupo.',
    ],
  },
};

// ---------------------------------------------------------------- catálogo

const SEM_VERSAO: Omit<CatalogoParaIa, 'versao'> = {
  unidades: 'pontos (72 pt = 1 polegada; A4 = 595 × 842)',
  base: BASE,
  elementos: ELEMENTOS,
  objetos: {
    bounds: BOUNDS,
    style: STYLE,
    pen: PEN,
    box: BOX,
    conditionalStyle: CONDITIONAL_STYLE,
    subreportParameter: SUBREPORT_PARAMETER,
    subreportReturnValue: SUBREPORT_RETURN_VALUE,
    paragraph: PARAGRAPH,
    tabStop: TAB_STOP,
    chartSeries: CHART_SERIES,
    seriesColor: SERIES_COLOR,
    crosstabGroup: CROSSTAB_GROUP,
    crosstabMeasure: CROSSTAB_MEASURE,
    crosstabCell: CROSSTAB_CELL,
    crosstabContents: CROSSTAB_CONTENTS,
    tableColumn: TABLE_COLUMN,
    tableCell: TABLE_CELL,
    band: BAND,
    group: GROUP,
    pageFormat: PAGE_FORMAT,
    styleDef: STYLE_DEF,
    field: FIELD,
    parameter: PARAMETER,
    variable: VARIABLE,
  },
  bandas: {
    title: 'título, uma vez no início',
    background: 'fundo de todas as páginas',
    pageHeader: 'cabeçalho de cada página',
    columnHeader: 'cabeçalho de cada coluna',
    detail: 'repetida por registro (lista de bandas)',
    columnFooter: 'rodapé de cada coluna',
    pageFooter: 'rodapé de cada página',
    summary: 'resumo, uma vez no fim',
    noData: 'impressa quando não há registros',
    groups: 'grupos de quebra, com cabeçalho e rodapé',
  },
  regras: [
    'Sem fonte de dados embutida: nada de query, SQL ou conexão. Os dados chegam pelo contrato (ADR-003).',
    'Toda $F/$P/$V referencia um field, parameter ou variable do contrato (ou PAGE_NUMBER e afins).',
    'Elementos não vazam da banda: y + height ≤ altura da banda; x + width ≤ columnWidth.',
    'Cores no formato #RRGGBB. Datas "dd/MM/yyyy", moeda "¤ #,##0.00".',
  ],
};

/** Hash curto do conteúdo: muda quando qualquer descrição muda. */
export const VERSAO_DO_CATALOGO = sha256(JSON.stringify(SEM_VERSAO)).slice(0, 16);

export const CATALOGO_PARA_IA: CatalogoParaIa = { versao: VERSAO_DO_CATALOGO, ...SEM_VERSAO };

/** Descrição de uma propriedade de um kind (própria ou da base); `undefined` se não existe. */
export function propriedadeDoElemento(kind: string, nome: string): DescricaoDePropriedade | undefined {
  const elemento = (CATALOGO_PARA_IA.elementos as Record<string, DescricaoDeElemento | undefined>)[kind];
  if (!elemento) return undefined;
  return (
    (elemento.propriedades as Record<string, DescricaoDePropriedade>)[nome] ??
    (CATALOGO_PARA_IA.base as Record<string, DescricaoDePropriedade>)[nome]
  );
}

/** O `kind` existe no subconjunto? */
export function eKindDoCatalogo(kind: string): kind is ElementKind {
  return Object.prototype.hasOwnProperty.call(CATALOGO_PARA_IA.elementos, kind);
}

function tipoCurto(p: DescricaoDePropriedade): string {
  switch (p.tipo) {
    case 'enum':
      return p.valores.join('|');
    case 'objeto':
      return `{${p.objeto}}`;
    case 'lista':
      return `[${p.de}]`;
    case 'numero':
      return 'numero';
    default:
      return p.tipo;
  }
}

function linhas(props: Record<string, DescricaoDePropriedade>): string {
  return Object.entries(props)
    .map(([nome, p]) => `  ${nome}${p.obrigatoria ? '' : '?'}: ${tipoCurto(p)} — ${p.descricao}`)
    .join('\n');
}

/**
 * Resumo em texto para o prompt (o JSON completo é mais caro em tokens).
 * Determinístico: mesma versão do catálogo, mesmo texto.
 */
export function resumoDoCatalogo(catalogo: CatalogoParaIa = CATALOGO_PARA_IA): string {
  const partes: string[] = [
    `CATÁLOGO ReportLenz v${catalogo.versao} — medidas em ${catalogo.unidades}`,
    'REGRAS:',
    ...catalogo.regras.map((r) => `- ${r}`),
    'BANDAS:',
    ...Object.entries(catalogo.bandas).map(([nome, d]) => `- ${nome}: ${d}`),
    'TODO ELEMENTO tem:',
    linhas(catalogo.base),
    'ELEMENTOS (kind):',
  ];
  for (const [kind, e] of Object.entries(catalogo.elementos) as [string, DescricaoDeElemento][]) {
    partes.push(`- ${kind}: ${e.descricao}`);
    partes.push(linhas(e.propriedades));
    for (const r of e.regras ?? []) partes.push(`  regra: ${r}`);
  }
  partes.push('OBJETOS:');
  for (const [nome, props] of Object.entries(catalogo.objetos)) {
    partes.push(`- ${nome}:`);
    partes.push(linhas(props));
  }
  return partes.join('\n');
}

/** Para testes e ferramentas: as chaves do relatório que o catálogo descreve no topo. */
export const CHAVES_DO_RELATORIO: readonly Exclude<keyof ReportTemplate, ForaDoCatalogo>[] = enumDe<
  Exclude<keyof ReportTemplate, ForaDoCatalogo>
>({
  name: true,
  pageFormat: true,
  properties: true,
  styles: true,
  dataContract: true,
  bands: true,
});
