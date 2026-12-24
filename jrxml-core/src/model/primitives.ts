/**
 * Primitivos do modelo de domínio (RFC-001 §3).
 * Todas as medidas são em pontos (pt, 72 dpi), como no JRXML.
 */

/** Posição e dimensão de um elemento dentro da banda. */
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Formato de página do relatório. `columnCount > 1` cobre etiquetas A4
 * multi-coluna (laser) — térmica está fora de escopo (ADR-011).
 */
export interface PageFormat {
  pageWidth: number;
  pageHeight: number;
  orientation: 'Portrait' | 'Landscape';
  leftMargin: number;
  rightMargin: number;
  topMargin: number;
  bottomMargin: number;
  columnCount: number;
  columnWidth: number;
  columnSpacing: number;
  /**
   * Ordem de preenchimento das colunas (grade de etiquetas A4, Fase 3):
   * `Vertical` (default do engine) desce a coluna; `Horizontal` atravessa.
   */
  printOrder?: 'Vertical' | 'Horizontal';
  /**
   * DPI do template (JR 7.1.0+, atributo `dpi` da raiz; ADR-030). Ausente = padrão do engine (72).
   * As medidas continuam em pt; o DPI vai para os metadados do documento gerado.
   */
  dpi?: number;
  /**
   * O que sai quando não há dados (REP-14). Ausente: `NoDataSection` se houver banda noData, senão o
   * padrão do engine (`NoPages`).
   */
  whenNoDataType?: WhenNoDataType;
  /** O title sai sozinho na primeira página (REP-14). */
  titleNewPage?: boolean;
  /** O summary sai numa página própria (REP-14). */
  summaryNewPage?: boolean;
  /** A página do summary leva pageHeader e pageFooter (REP-14). */
  summaryWithPageHeaderAndFooter?: boolean;
  /** O columnFooter sobe para logo abaixo do último detail, em vez de ficar no pé da página (REP-14). */
  floatColumnFooter?: boolean;
  /** Uma página só, sem quebras (útil em HTML e XLSX; REP-14). */
  ignorePagination?: boolean;
}

/** Comportamento sem dados (`whenNoDataType` do JRXML 7). */
export type WhenNoDataType = 'NoPages' | 'BlankPage' | 'AllSectionsNoDetail' | 'NoDataSection';

/**
 * Cor de fundo da página (JR 7.1.1+; ADR-030). É uma PROPRIEDADE do relatório, não um atributo:
 * `<property name="net.sf.jasperreports.page.backcolor" value="#RRGGBB"/>`.
 */
export const PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA = 'net.sf.jasperreports.page.backcolor';

/**
 * Nó XML guardado como veio (REP-10): tag, atributos na ordem do original, texto e filhos.
 * O texto já vem decodificado (CDATA e entidades); o serializer o reescreve em CDATA.
 */
export interface NoXml {
  tag: string;
  atributos?: Record<string, string>;
  texto?: string;
  filhos?: NoXml[];
}

/**
 * O que o JRXML trouxe e o modelo não conhece (REP-10): atributos e elementos filhos de um nó.
 * O parse guarda, o serializer devolve no mesmo nó, e o designer não edita: um JRXML do Studio
 * abre e salva sem perder o `<box>` dos elementos, as `<property>` do Studio, o `uuid` etc.
 * Um atributo guardado nunca vence o que o modelo emite com o mesmo nome.
 */
export interface Preservado {
  atributos?: Record<string, string>;
  filhos?: NoXml[];
}

/** Alinhamentos de texto (nomes do JRXML 7). */
export type HorizontalAlign = 'Left' | 'Center' | 'Right' | 'Justified';
export type VerticalAlign = 'Top' | 'Middle' | 'Bottom';

/** Traço de linhas e bordas. */
export type LineStyle = 'Solid' | 'Dashed' | 'Dotted' | 'Double';

/** Caneta (pen) de linhas, formas e bordas de box. */
export interface Pen {
  lineWidth?: number;
  lineStyle?: LineStyle;
  /** Cor em hex `#RRGGBB`. */
  lineColor?: string;
}

/** Bordas de um box (células, frames, campos com moldura). */
export interface Box {
  pen?: Pen;
  topPen?: Pen;
  leftPen?: Pen;
  bottomPen?: Pen;
  rightPen?: Pen;
  padding?: number;
  topPadding?: number;
  leftPadding?: number;
  bottomPadding?: number;
  rightPadding?: number;
}
