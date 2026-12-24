/**
 * Modelo de domínio do jrxml-core (RFC-001 §3).
 */
export type { Bounds, Box, HorizontalAlign, LineStyle, NoXml, PageFormat, Pen, Preservado, VerticalAlign, WhenNoDataType } from './primitives.js';
export { PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA } from './primitives.js';
export type { ConditionalStyle, Style, StyleProps } from './styles.js';
export type {
  BarcodeElement,
  BarcodeType,
  ColunaDeTabela,
  Element,
  ElementBase,
  Avaliacao,
  ElementKind,
  EvaluationTime,
  PositionType,
  StretchType,
  BreakElement,
  Ellipse,
  FrameElement,
  ImageElement,
  Line,
  Rectangle,
  StaticText,
  SubreportElement,
  SubreportParameter,
  SubreportReturnValue,
  TableCell,
  TableColumn,
  TextPosition,
  TableColumnGroup,
  TableElement,
  ListElement,
  ChartElement,
  CalculoDaMedida,
  CelulaDaCrosstab,
  ConteudoDaCrosstab,
  CrosstabElement,
  GrupoDaCrosstab,
  MedidaDaCrosstab,
  ChartType,
  CorDeSerie,
  SerieDeGrafico,
  Link,
  HyperlinkType,
  HyperlinkTarget,
  LineSpacing,
  Markup,
  Paragraph,
  TabStop,
  TextoRico,
  TextField,
} from './elements.js';
export { contarColunasFolha, eGrupoDeColunas } from './elements.js';
export type { Band, BandSet, FooterPosition, Group } from './bands.js';
export type {
  DataContract,
  FieldDecl,
  FieldType,
  ParamDecl,
  ScalarType,
  VariableCalculation,
  VariableDecl,
  VariableResetType,
} from './contract.js';
export type { ReportTemplate } from './report.js';
