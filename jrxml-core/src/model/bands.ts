/**
 * Bandas e grupos (RFC-001 §3).
 */
import type { Element } from './elements.js';
import type { Preservado } from './primitives.js';

/** Banda: faixa horizontal do relatório contendo elementos posicionados. */
export interface Band {
  height: number;
  splitType: 'Stretch' | 'Prevent' | 'Immediate';
  elements: Element[];
  printWhenExpression?: string;
  /** O que o JRXML trouxe e o modelo não conhece (REP-10). */
  preservado?: Preservado;
}

/** Grupo com quebra por expressão (ex.: agrupar itens da fatura por seção). */
/** Posição do rodapé do grupo (`footerPosition` do JRXML 7). */
export type FooterPosition = 'Normal' | 'StackAtBottom' | 'ForceAtBottom' | 'CollateAtBottom';

export interface Group {
  name: string;
  /** Expressão de quebra do grupo (ex.: `$F{categoria}`). */
  expression: string;
  header?: Band;
  footer?: Band;
  /** Cada grupo começa numa página nova. */
  startNewPage?: boolean;
  /** Cada grupo começa numa coluna nova (REP-14). */
  startNewColumn?: boolean;
  /** Reinicia a numeração de página a cada quebra do grupo (REP-14). */
  resetPageNumber?: boolean;
  /** Repete o cabeçalho do grupo em cada página que ele ocupa (REP-14). */
  reprintHeaderOnEachPage?: boolean;
  /** Tenta manter o grupo inteiro na mesma página (REP-14). */
  keepTogether?: boolean;
  /** Espaço mínimo (pt) que precisa sobrar na página para o grupo começar nela (REP-14). */
  minHeightToStartNewPage?: number;
  /** Onde o rodapé do grupo sai na página (REP-14). Ausente = `Normal`. */
  footerPosition?: FooterPosition;
  /** O que o JRXML trouxe e o modelo não conhece (REP-10). */
  preservado?: Preservado;
}

/** Conjunto de bandas do relatório, na taxonomia do JRXML. */
export interface BandSet {
  title?: Band;
  background?: Band;
  pageHeader?: Band;
  columnHeader?: Band;
  /** Múltiplas detail bands são permitidas no JRXML. */
  detail: Band[];
  columnFooter?: Band;
  pageFooter?: Band;
  summary?: Band;
  /** Impressa quando o datasource está vazio. */
  noData?: Band;
  groups: Group[];
}
