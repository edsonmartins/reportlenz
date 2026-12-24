/**
 * Parser JRXML 7 → modelo de domínio (RFC-001 §4-§5, tarefa phase-0/4.1).
 *
 * Mira exclusivamente o dialeto 7 observado na Library 7.0.7 (nota de design
 * 002): raiz `<jasperReport>` sem namespace, elementos unificados
 * `<element kind="...">`, contrato declarado em `<field>/<parameter>/<variable>`.
 *
 * Erros são acumulados com caminho estruturado (ReportChecker) e o parse é
 * best-effort: retorna `ok` somente sem nenhum erro. Exceção: documentos de
 * dialeto 6.x (LEGACY_DIALECT) ou com binding Pull (CONTRACT_PULL_FORBIDDEN)
 * são recusados de imediato, sem produzir modelo (tarefas 4.2/4.3).
 */
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { ErrorCode, ParseError, Result } from '../errors.js';
import type { Band, BandSet, Group } from '../model/bands.js';
import type { DataContract, FieldDecl, ParamDecl, VariableCalculation, VariableDecl, VariableResetType } from '../model/contract.js';
import type {
  Avaliacao,
  BarcodeType,
  CelulaDaCrosstab,
  ConteudoDaCrosstab,
  CrosstabElement,
  GrupoDaCrosstab,
  MedidaDaCrosstab,
  ChartElement,
  CorDeSerie,
  SerieDeGrafico,
  ColunaDeTabela,
  Element,
  Link,
  Paragraph,
  StaticText,
  SubreportParameter,
  SubreportReturnValue,
  TableCell,
  TabStop,
  TextField,
  TextoRico,
  TextPosition,
} from '../model/elements.js';
import { BARCODES, BARCODES_LINEARES, CALCULOS_DA_MEDIDA, CLASSES_DA_CROSSTAB, GRAFICOS, KINDS_NA_CELULA_DA_CROSSTAB } from '../model/elements.js';
import type { Bounds, NoXml, PageFormat, Pen, Preservado, WhenNoDataType } from '../model/primitives.js';
import type { ReportTemplate } from '../model/report.js';
import type { ConditionalStyle, Style, StyleProps } from '../model/styles.js';
import { fieldTypeFromJavaClass, scalarTypeFromJavaClass } from './javaTypes.js';

// ---------------------------------------------------------------------------
// Infra XML

/** Tags que podem repetir e devem sempre virar array. */
const ARRAY_TAGS = new Set([
  'property',
  'tabStop',
  'style',
  'conditionalStyle',
  'parameter',
  'field',
  'variable',
  'group',
  'band',
  'element',
  'dataset',
  'column',
  'series',
  'seriesColor',
  'rowGroup',
  'columnGroup',
  'measure',
  'cell',
]);

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  alwaysCreateTextNode: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ARRAY_TAGS.has(name),
});

type XmlNode = Record<string, unknown>;

/** Contexto de parse: acumulador de erros + estado compartilhado do documento. */
interface Ctx {
  errors: ParseError[];
  /** Campos de cada `<dataset>` (subDataset) — viram `itemFields` da coleção. */
  datasets: Map<string, FieldDecl[]>;
  /** Fields do contrato, para ligar tabela → campo-coleção. */
  contractFields: FieldDecl[];
}

function err(ctx: Ctx, code: ParseError['code'], message: string, path: string): void {
  ctx.errors.push({ code, message, path });
}

// Acessores tolerantes (narrowing de `unknown`) -----------------------------

function child(node: XmlNode, tag: string): XmlNode | undefined {
  const v = node[tag];
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as XmlNode) : undefined;
}

function children(node: XmlNode, tag: string): XmlNode[] {
  const v = node[tag];
  if (Array.isArray(v)) return v as XmlNode[];
  return typeof v === 'object' && v !== null ? [v as XmlNode] : [];
}

/** Texto de um nó (`<tag>valor</tag>` ou CDATA). */
function text(node: XmlNode | undefined): string | undefined {
  if (!node) return undefined;
  const v = node['#text'];
  return typeof v === 'string' ? v : undefined;
}

function attr(node: XmlNode, name: string): string | undefined {
  const v = node[`@_${name}`];
  return typeof v === 'string' ? v : undefined;
}

function numAttr(ctx: Ctx, node: XmlNode, name: string, path: string): number | undefined {
  const raw = attr(node, name);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (Number.isNaN(n)) {
    err(ctx, 'INVALID_ATTRIBUTE', `atributo "${name}" deve ser numérico (recebido: "${raw}")`, path);
    return undefined;
  }
  return n;
}

function boolAttr(node: XmlNode, name: string): boolean | undefined {
  const raw = attr(node, name);
  if (raw === undefined) return undefined;
  return raw === 'true';
}

/** Valida valor contra uma união fechada; erro estruturado quando inválido. */
function oneOf<T extends string>(
  ctx: Ctx,
  value: string | undefined,
  allowed: readonly T[],
  attrName: string,
  path: string,
): T | undefined {
  if (value === undefined) return undefined;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  err(ctx, 'INVALID_ATTRIBUTE', `valor inválido para "${attrName}": "${value}" (esperado: ${allowed.join(' | ')})`, path);
  return undefined;
}

/** Espalha `{ [key]: value }` apenas quando definido (exactOptionalPropertyTypes). */
function opt<K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, V>);
}

// ---------------------------------------------------------------------------
// O que o modelo não conhece (REP-10): guardado no nó, devolvido pelo serializer

/** Atributos de `StyleProps` no XML (estilo, condicional e elemento). */
const ATRIBUTOS_DE_ESTILO = [
  'mode',
  'forecolor',
  'backcolor',
  'fontName',
  'fontSize',
  'bold',
  'italic',
  'underline',
  'strikeThrough',
  'hTextAlign',
  'vTextAlign',
  'rotation',
] as const;

function paraNos(tag: string, valor: unknown): NoXml[] {
  return (Array.isArray(valor) ? valor : [valor]).map((v) => paraNo(tag, v));
}

function paraNo(tag: string, valor: unknown): NoXml {
  if (typeof valor !== 'object' || valor === null) {
    // Com parseTagValue desligado o parser só entrega texto aqui; o resto vira nó vazio.
    return typeof valor === 'string' && valor !== '' ? { tag, texto: valor } : { tag };
  }
  const resto = preservar(valor as XmlNode, [], []);
  const texto = text(valor as XmlNode);
  return {
    tag,
    ...opt('atributos', resto?.atributos),
    ...(texto !== undefined && texto !== '' ? { texto } : {}),
    ...opt('filhos', resto?.filhos),
  };
}

/**
 * Atributos e filhos de `node` fora das listas do que o parse lê. As listas precisam bater com o
 * que o serializer emite para o nó: o que ficar fora delas volta duas vezes (o serializer ignora o
 * guardado quando emite o mesmo atributo, mas não um filho repetido).
 */
function preservar(
  node: XmlNode,
  atributosConhecidos: readonly string[],
  filhosConhecidos: readonly string[],
): Preservado | undefined {
  const atributos: Record<string, string> = {};
  const filhos: NoXml[] = [];
  for (const [chave, valor] of Object.entries(node)) {
    if (chave === '#text') continue;
    if (chave.startsWith('@_')) {
      const nome = chave.slice(2);
      if (!atributosConhecidos.includes(nome) && typeof valor === 'string') atributos[nome] = valor;
      continue;
    }
    if (!filhosConhecidos.includes(chave)) filhos.push(...paraNos(chave, valor));
  }
  const temAtributos = Object.keys(atributos).length > 0;
  if (!temAtributos && filhos.length === 0) return undefined;
  return { ...(temAtributos ? { atributos } : {}), ...(filhos.length > 0 ? { filhos } : {}) };
}

// ---------------------------------------------------------------------------
// Gates de dialeto e anti-Pull (tarefas 4.2 e 4.3)

/**
 * Tags proibidas em qualquer profundidade do documento.
 * Pull (ADR-003, I-3) tem precedência semântica sobre legado (nota 002).
 */
const FORBIDDEN_TAGS: Record<string, { code: ErrorCode; message: string }> = {
  // Anti-Pull (4.3): as três formas de embutir fonte de dados no template.
  query: {
    code: 'CONTRACT_PULL_FORBIDDEN',
    message: '<query> embute SQL no template — ReportLenz é contract-first/Push (ADR-003): declare o contrato em <field>/<parameter>',
  },
  queryString: {
    code: 'CONTRACT_PULL_FORBIDDEN',
    message: '<queryString> embute query no template (forma 6.x) — Pull é proibido (ADR-003)',
  },
  connectionExpression: {
    code: 'CONTRACT_PULL_FORBIDDEN',
    message: '<connectionExpression> passa conexão JDBC a subreport — Pull é proibido (ADR-003); use <dataSourceExpression> sobre campo-coleção',
  },
  // Dialeto 6.x (4.2): construções que não existem no JRXML 7 (nota 002).
  reportElement: {
    code: 'LEGACY_DIALECT',
    message: '<reportElement> é o formato aninhado do JRXML 6.x — o dialeto 7 usa <element kind="..."> (ADR-002)',
  },
  reportFont: {
    code: 'LEGACY_DIALECT',
    message: '<reportFont> não existe no JRXML 7 (ADR-002)',
  },
  variableExpression: {
    code: 'LEGACY_DIALECT',
    message: '<variableExpression> é 6.x — no dialeto 7 a variável usa <expression> (ADR-002)',
  },
  groupExpression: {
    code: 'LEGACY_DIALECT',
    message: '<groupExpression> é 6.x — no dialeto 7 o grupo usa <expression> (ADR-002)',
  },
};

/** Varre o documento por marcadores 6.x e Pull; erros aqui são recusa total. */
function scanDialect(ctx: Ctx, root: XmlNode): void {
  // O dialeto 7 não usa namespace nem schemaLocation na raiz (nota 002).
  for (const key of Object.keys(root)) {
    if (key === '@_xmlns' || key.startsWith('@_xmlns:') || key === '@_xsi:schemaLocation') {
      err(
        ctx,
        'LEGACY_DIALECT',
        `raiz <jasperReport> com "${key.slice(2)}" — o dialeto JRXML 7 não usa namespace/schemaLocation (ADR-002)`,
        'jasperReport',
      );
    }
  }
  scanNode(ctx, root, 'jasperReport');
}

function scanNode(ctx: Ctx, node: XmlNode, path: string): void {
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith('@_') || key === '#text') continue;
    const forbidden = FORBIDDEN_TAGS[key];
    if (forbidden) {
      err(ctx, forbidden.code, forbidden.message, `${path}/${key}`);
      continue;
    }
    const nodes = Array.isArray(value) ? (value as XmlNode[]) : typeof value === 'object' && value !== null ? [value as XmlNode] : [];
    for (const [i, childNode] of nodes.entries()) {
      scanNode(ctx, childNode, nodes.length > 1 ? `${path}/${key}[${i}]` : `${path}/${key}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Estilo

const H_ALIGN = ['Left', 'Center', 'Right', 'Justified'] as const;
const V_ALIGN = ['Top', 'Middle', 'Bottom'] as const;
const ROTATION = ['None', 'Left', 'Right', 'UpsideDown'] as const;
const MODE = ['Opaque', 'Transparent'] as const;
const LINE_STYLE = ['Solid', 'Dashed', 'Dotted', 'Double'] as const;

/** Extrai StyleProps dos atributos de um nó (`<style>`, `<element>`, `<conditionalStyle>`). */
function parseStyleProps(ctx: Ctx, node: XmlNode, path: string): StyleProps {
  return {
    ...opt('mode', oneOf(ctx, attr(node, 'mode'), MODE, 'mode', path)),
    ...opt('forecolor', attr(node, 'forecolor')),
    ...opt('backcolor', attr(node, 'backcolor')),
    ...opt('fontName', attr(node, 'fontName')),
    ...opt('fontSize', numAttr(ctx, node, 'fontSize', path)),
    ...opt('bold', boolAttr(node, 'bold')),
    ...opt('italic', boolAttr(node, 'italic')),
    ...opt('underline', boolAttr(node, 'underline')),
    ...opt('strikeThrough', boolAttr(node, 'strikeThrough')),
    ...opt('hAlign', oneOf(ctx, attr(node, 'hTextAlign'), H_ALIGN, 'hTextAlign', path)),
    ...opt('vAlign', oneOf(ctx, attr(node, 'vTextAlign'), V_ALIGN, 'vTextAlign', path)),
    ...opt('rotation', oneOf(ctx, attr(node, 'rotation'), ROTATION, 'rotation', path)),
  };
}

function parseStyle(ctx: Ctx, node: XmlNode, path: string): Style | undefined {
  const name = attr(node, 'name');
  if (!name) {
    err(ctx, 'INVALID_ATTRIBUTE', 'estilo sem atributo "name"', path);
    return undefined;
  }
  const conditionalStyles = children(node, 'conditionalStyle').map((cs, i) =>
    parseConditionalStyle(ctx, cs, `${path}/conditionalStyle[${i}]`),
  );
  return {
    name,
    ...parseStyleProps(ctx, node, path),
    ...opt('parentStyleRef', attr(node, 'style')),
    ...opt('isDefault', boolAttr(node, 'default')),
    ...(conditionalStyles.length > 0 ? { conditionalStyles } : {}),
    ...opt('preservado', preservar(node, ['name', 'style', 'default', ...ATRIBUTOS_DE_ESTILO], ['conditionalStyle'])),
  };
}

function parseConditionalStyle(ctx: Ctx, node: XmlNode, path: string): ConditionalStyle {
  const conditionExpression = text(child(node, 'conditionExpression'));
  if (conditionExpression === undefined) {
    err(ctx, 'INVALID_ATTRIBUTE', 'conditionalStyle sem <conditionExpression>', path);
  }
  return {
    conditionExpression: conditionExpression ?? '',
    style: parseStyleProps(ctx, node, path),
    ...opt('preservado', preservar(node, ATRIBUTOS_DE_ESTILO, ['conditionExpression'])),
  };
}

// ---------------------------------------------------------------------------
// Contrato (field/parameter/variable)

const CALCULATIONS = ['Nothing', 'Count', 'DistinctCount', 'Sum', 'Average', 'Lowest', 'Highest', 'StandardDeviation', 'Variance', 'System', 'First'] as const;
const RESET_TYPES = ['None', 'Report', 'Page', 'Column', 'Group'] as const;

function parseFieldDecl(ctx: Ctx, node: XmlNode, path: string): FieldDecl | undefined {
  const name = attr(node, 'name');
  const javaClass = attr(node, 'class');
  if (!name || !javaClass) {
    err(ctx, 'INVALID_ATTRIBUTE', 'field exige atributos "name" e "class"', path);
    return undefined;
  }
  const type = fieldTypeFromJavaClass(javaClass);
  if (!type) {
    err(ctx, 'UNSUPPORTED_TYPE', `classe Java sem mapeamento no contrato: "${javaClass}"`, path);
    return undefined;
  }
  return {
    name,
    type,
    ...opt('description', text(child(node, 'description'))),
    ...opt('preservado', preservar(node, ['name', 'class'], ['description'])),
  };
}

/** `<dataset name>`: no ReportLenz declara os campos dos ITENS de uma coleção. */
function parseDatasets(ctx: Ctx, root: XmlNode): void {
  for (const [i, node] of children(root, 'dataset').entries()) {
    const path = `jasperReport/dataset[${i}]`;
    const name = attr(node, 'name');
    if (!name) {
      err(ctx, 'INVALID_ATTRIBUTE', 'dataset sem atributo "name"', path);
      continue;
    }
    const fields: FieldDecl[] = [];
    for (const [j, f] of children(node, 'field').entries()) {
      const decl = parseFieldDecl(ctx, f, `${path}/field[${j}]`);
      if (decl) fields.push(decl);
    }
    ctx.datasets.set(name, fields);
  }
}

function parseContract(ctx: Ctx, root: XmlNode): DataContract {
  const fields: FieldDecl[] = [];
  for (const [i, node] of children(root, 'field').entries()) {
    const decl = parseFieldDecl(ctx, node, `jasperReport/field[${i}]`);
    if (decl) fields.push(decl);
  }
  ctx.contractFields = fields;

  const parameters: ParamDecl[] = [];
  for (const [i, node] of children(root, 'parameter').entries()) {
    const path = `jasperReport/parameter[${i}]`;
    const name = attr(node, 'name');
    const javaClass = attr(node, 'class');
    if (!name || !javaClass) {
      err(ctx, 'INVALID_ATTRIBUTE', 'parameter exige atributos "name" e "class"', path);
      continue;
    }
    const type = scalarTypeFromJavaClass(javaClass);
    if (!type) {
      err(ctx, 'UNSUPPORTED_TYPE', `classe Java sem mapeamento no contrato: "${javaClass}"`, path);
      continue;
    }
    parameters.push({
      name,
      type,
      ...opt('description', text(child(node, 'description'))),
      ...opt('defaultValueExpression', text(child(node, 'defaultValueExpression'))),
      ...opt('preservado', preservar(node, ['name', 'class'], ['description', 'defaultValueExpression'])),
    });
  }

  const variables: VariableDecl[] = [];
  for (const [i, node] of children(root, 'variable').entries()) {
    const path = `jasperReport/variable[${i}]`;
    const name = attr(node, 'name');
    const javaClass = attr(node, 'class');
    if (!name || !javaClass) {
      err(ctx, 'INVALID_ATTRIBUTE', 'variable exige atributos "name" e "class"', path);
      continue;
    }
    const type = scalarTypeFromJavaClass(javaClass);
    if (!type) {
      err(ctx, 'UNSUPPORTED_TYPE', `classe Java sem mapeamento no contrato: "${javaClass}"`, path);
      continue;
    }
    const calculation: VariableCalculation =
      oneOf(ctx, attr(node, 'calculation'), CALCULATIONS, 'calculation', path) ?? 'Nothing';
    const resetType: VariableResetType | undefined = oneOf(ctx, attr(node, 'resetType'), RESET_TYPES, 'resetType', path);
    variables.push({
      name,
      type,
      calculation,
      ...opt('expression', text(child(node, 'expression'))),
      ...opt('resetType', resetType),
      ...opt('resetGroup', attr(node, 'resetGroup')),
      ...opt('initialValueExpression', text(child(node, 'initialValueExpression'))),
      ...opt(
        'preservado',
        preservar(node, ['name', 'class', 'calculation', 'resetType', 'resetGroup'], ['expression', 'initialValueExpression']),
      ),
    });
  }

  return { fields, parameters, variables };
}

// ---------------------------------------------------------------------------
// Elementos

function parseBounds(ctx: Ctx, node: XmlNode, path: string): Bounds {
  const bounds: Bounds = { x: 0, y: 0, width: 0, height: 0 };
  for (const dim of ['x', 'y', 'width', 'height'] as const) {
    const v = numAttr(ctx, node, dim, path);
    if (v === undefined) {
      err(ctx, 'INVALID_ATTRIBUTE', `elemento sem atributo obrigatório "${dim}"`, path);
    } else {
      bounds[dim] = v;
    }
  }
  return bounds;
}

function parsePen(ctx: Ctx, node: XmlNode | undefined, path: string): Pen | undefined {
  if (!node) return undefined;
  const pen: Pen = {
    ...opt('lineWidth', numAttr(ctx, node, 'lineWidth', path)),
    ...opt('lineStyle', oneOf(ctx, attr(node, 'lineStyle'), LINE_STYLE, 'lineStyle', path)),
    ...opt('lineColor', attr(node, 'lineColor')),
  };
  return Object.keys(pen).length > 0 ? pen : undefined;
}

/** Base comum: bounds + styleRef + sobrescritas locais + printWhen. */
function parseElementBase(ctx: Ctx, node: XmlNode, path: string) {
  const style = parseStyleProps(ctx, node, path);
  return {
    ...opt('key', attr(node, 'key')),
    bounds: parseBounds(ctx, node, path),
    ...opt('styleRef', attr(node, 'style')),
    ...(Object.keys(style).length > 0 ? { style } : {}),
    ...opt('printWhenExpression', text(child(node, 'printWhenExpression'))),
    ...opt('positionType', oneOf(ctx, attr(node, 'positionType'), POSITION_TYPES, 'positionType', path)),
    ...opt('stretchType', oneOf(ctx, attr(node, 'stretchType'), STRETCH_TYPES, 'stretchType', path)),
    ...opt('removeLineWhenBlank', boolAttr(node, 'removeLineWhenBlank')),
    ...opt('printRepeatedValues', boolAttr(node, 'printRepeatedValues')),
  };
}

/** `positionType` e `stretchType` do JRXML 7 (REP-12); os `RelativeTo*` antigos o loader da 7.x recusa. */
const POSITION_TYPES = ['FixRelativeToTop', 'Float', 'FixRelativeToBottom'] as const;
const STRETCH_TYPES = ['NoStretch', 'ContainerHeight', 'ContainerBottom', 'ElementGroupHeight', 'ElementGroupBottom'] as const;

const EVALUATION_TIMES = ['Now', 'Report', 'Page', 'Column', 'Group', 'Band', 'Auto', 'Master'] as const;
const ATRIBUTOS_DE_AVALIACAO = ['evaluationTime', 'evaluationGroup'] as const;

/** `evaluationTime` e `evaluationGroup` de textField e image (REP-11). */
function parseAvaliacao(ctx: Ctx, node: XmlNode, path: string): Avaliacao {
  return {
    ...opt('evaluationTime', oneOf(ctx, attr(node, 'evaluationTime'), EVALUATION_TIMES, 'evaluationTime', path)),
    ...opt('evaluationGroup', attr(node, 'evaluationGroup')),
  };
}

// REP-21: texto rico (staticText/textField) e hyperlink/âncora (textField/image).
const ATRIBUTOS_DE_TEXTO_RICO = ['markup'] as const;
const FILHOS_DE_TEXTO_RICO = ['paragraph'] as const;
const ATRIBUTOS_DE_LINK = ['linkType', 'linkTarget', 'bookmarkLevel'] as const;
const EXPRESSOES_DE_LINK = [
  'anchorNameExpression',
  'hyperlinkReferenceExpression',
  'hyperlinkAnchorExpression',
  'hyperlinkPageExpression',
  'hyperlinkTooltipExpression',
] as const;
const ATRIBUTOS_DO_PARAGRAFO = [
  'lineSpacing',
  'lineSpacingSize',
  'firstLineIndent',
  'leftIndent',
  'rightIndent',
  'spacingBefore',
  'spacingAfter',
  'tabStopWidth',
] as const;

function parseParagrafo(ctx: Ctx, node: XmlNode | undefined, path: string): Paragraph | undefined {
  if (!node) return undefined;
  const num = (nome: string) => numAttr(ctx, node, nome, path);
  const tabStops: TabStop[] = [];
  for (const [i, ts] of children(node, 'tabStop').entries()) {
    const tsPath = `${path}/tabStop[${i}]`;
    const position = numAttr(ctx, ts, 'position', tsPath);
    if (position === undefined) {
      err(ctx, 'INVALID_ATTRIBUTE', 'tabStop sem atributo "position"', tsPath);
      continue;
    }
    tabStops.push({ position, ...opt('alignment', oneOf(ctx, attr(ts, 'alignment'), ['Left', 'Center', 'Right'] as const, 'alignment', tsPath)) });
  }
  return {
    ...opt('lineSpacing', oneOf(ctx, attr(node, 'lineSpacing'), ['Single', '1_1_2', 'Double', 'AtLeast', 'Fixed', 'Proportional'] as const, 'lineSpacing', path)),
    ...opt('lineSpacingSize', num('lineSpacingSize')),
    ...opt('firstLineIndent', num('firstLineIndent')),
    ...opt('leftIndent', num('leftIndent')),
    ...opt('rightIndent', num('rightIndent')),
    ...opt('spacingBefore', num('spacingBefore')),
    ...opt('spacingAfter', num('spacingAfter')),
    ...opt('tabStopWidth', num('tabStopWidth')),
    ...(tabStops.length > 0 ? { tabStops } : {}),
    ...opt('preservado', preservar(node, ATRIBUTOS_DO_PARAGRAFO, ['tabStop'])),
  };
}

function parseTextoRico(ctx: Ctx, node: XmlNode, path: string): TextoRico {
  return {
    ...opt('markup', oneOf(ctx, attr(node, 'markup'), ['none', 'styled', 'html', 'rtf'] as const, 'markup', path)),
    ...opt('paragraph', parseParagrafo(ctx, child(node, 'paragraph'), `${path}/paragraph`)),
  };
}

function parseLink(ctx: Ctx, node: XmlNode, path: string): Link {
  const link: Link = {
    ...opt(
      'linkType',
      oneOf(ctx, attr(node, 'linkType'), ['None', 'Reference', 'LocalAnchor', 'LocalPage', 'RemoteAnchor', 'RemotePage'] as const, 'linkType', path),
    ),
    ...opt('linkTarget', oneOf(ctx, attr(node, 'linkTarget'), ['Self', 'Blank', 'Parent', 'Top'] as const, 'linkTarget', path)),
    ...opt('bookmarkLevel', numAttr(ctx, node, 'bookmarkLevel', path)),
  };
  for (const nome of EXPRESSOES_DE_LINK) {
    const expressao = text(child(node, nome));
    if (expressao !== undefined) link[nome] = expressao;
  }
  return link;
}

/** Atributos que `parseElementBase` lê, comuns a todo `<element>`. */
const ATRIBUTOS_DA_BASE = [
  'kind',
  'key',
  'x',
  'y',
  'width',
  'height',
  'style',
  ...ATRIBUTOS_DE_ESTILO,
  'positionType',
  'stretchType',
  'removeLineWhenBlank',
  'printRepeatedValues',
] as const;

/** O que cada kind lê além da base (e do `<printWhenExpression>`); o resto é guardado (REP-10). */
const CONHECIDOS_POR_KIND: Record<string, { atributos: readonly string[]; filhos: readonly string[] }> = {
  staticText: { atributos: [...ATRIBUTOS_DE_TEXTO_RICO], filhos: ['text', ...FILHOS_DE_TEXTO_RICO] },
  textField: {
    atributos: ['pattern', 'blankWhenNull', 'textAdjust', ...ATRIBUTOS_DE_AVALIACAO, ...ATRIBUTOS_DE_TEXTO_RICO, ...ATRIBUTOS_DE_LINK],
    filhos: ['expression', ...FILHOS_DE_TEXTO_RICO, ...EXPRESSOES_DE_LINK],
  },
  line: { atributos: ['direction'], filhos: ['pen'] },
  rectangle: { atributos: ['radius'], filhos: ['pen'] },
  ellipse: { atributos: [], filhos: ['pen'] },
  break: { atributos: ['type'], filhos: [] },
  image: { atributos: ['scaleImage', 'onErrorType', ...ATRIBUTOS_DE_AVALIACAO, ...ATRIBUTOS_DE_LINK], filhos: ['expression', ...EXPRESSOES_DE_LINK] },
  frame: { atributos: [], filhos: ['element'] },
  component: { atributos: [], filhos: ['component'] },
  subreport: { atributos: [], filhos: ['expression', 'dataSourceExpression', 'parameter', 'returnValue'] },
  chart: { atributos: ['chartType', 'showLegend', ...ATRIBUTOS_DE_AVALIACAO], filhos: ['titleExpression', 'subtitleExpression', 'dataset', 'plot'] },
  crosstab: { atributos: [], filhos: ['dataset', 'headerCell', 'rowGroup', 'columnGroup', 'measure', 'cell'] },
};

function parseElement(ctx: Ctx, node: XmlNode, path: string): Element | undefined {
  const el = parseElementDoKind(ctx, node, path);
  const conhecidos = CONHECIDOS_POR_KIND[attr(node, 'kind') ?? ''];
  if (!el || !conhecidos) return el;
  const preservado = preservar(
    node,
    [...ATRIBUTOS_DA_BASE, ...conhecidos.atributos],
    ['printWhenExpression', ...conhecidos.filhos],
  );
  return preservado ? { ...el, preservado } : el;
}

function parseElementDoKind(ctx: Ctx, node: XmlNode, path: string): Element | undefined {
  const kind = attr(node, 'kind');
  switch (kind) {
    case 'staticText': {
      const st: StaticText = { kind: 'staticText', ...parseElementBase(ctx, node, path), text: text(child(node, 'text')) ?? '', ...parseTextoRico(ctx, node, path) };
      return st;
    }
    case 'textField': {
      const expression = text(child(node, 'expression'));
      if (expression === undefined) {
        err(ctx, 'INVALID_ATTRIBUTE', 'textField sem <expression>', path);
      }
      const tf: TextField = {
        kind: 'textField',
        ...parseElementBase(ctx, node, path),
        expression: expression ?? '',
        ...opt('pattern', attr(node, 'pattern')),
        ...opt('blankWhenNull', boolAttr(node, 'blankWhenNull')),
        ...opt('textAdjust', oneOf(ctx, attr(node, 'textAdjust'), ['CutText', 'StretchHeight', 'ScaleFont'] as const, 'textAdjust', path)),
        ...parseAvaliacao(ctx, node, path),
        ...parseTextoRico(ctx, node, path),
        ...parseLink(ctx, node, path),
      };
      return tf;
    }
    case 'line':
      return {
        kind: 'line',
        ...parseElementBase(ctx, node, path),
        ...opt('direction', oneOf(ctx, attr(node, 'direction'), ['TopDown', 'BottomUp'] as const, 'direction', path)),
        ...opt('pen', parsePen(ctx, child(node, 'pen'), `${path}/pen`)),
      };
    case 'rectangle':
      return {
        kind: 'rectangle',
        ...parseElementBase(ctx, node, path),
        ...opt('radius', numAttr(ctx, node, 'radius', path)),
        ...opt('pen', parsePen(ctx, child(node, 'pen'), `${path}/pen`)),
      };
    case 'ellipse':
      return {
        kind: 'ellipse',
        ...parseElementBase(ctx, node, path),
        ...opt('pen', parsePen(ctx, child(node, 'pen'), `${path}/pen`)),
      };
    case 'break':
      return {
        kind: 'break',
        ...parseElementBase(ctx, node, path),
        ...opt('breakType', oneOf(ctx, attr(node, 'type'), ['Page', 'Column'] as const, 'type', path)),
      };
    case 'image': {
      const expression = text(child(node, 'expression'));
      if (expression === undefined) {
        err(ctx, 'INVALID_ATTRIBUTE', 'image sem <expression>', path);
      }
      return {
        kind: 'image',
        ...parseElementBase(ctx, node, path),
        expression: expression ?? '',
        ...opt('scaleImage', oneOf(ctx, attr(node, 'scaleImage'), ['Clip', 'FillFrame', 'RetainShape', 'RealHeight', 'RealSize'] as const, 'scaleImage', path)),
        ...opt('onErrorType', oneOf(ctx, attr(node, 'onErrorType'), ['Error', 'Blank', 'Icon'] as const, 'onErrorType', path)),
        ...parseAvaliacao(ctx, node, path),
        ...parseLink(ctx, node, path),
      };
    }
    case 'frame':
      return {
        kind: 'frame',
        ...parseElementBase(ctx, node, path),
        elements: parseElements(ctx, node, path),
      };
    case 'component':
      return parseComponent(ctx, node, path);
    case 'subreport':
      return parseSubreport(ctx, node, path);
    case 'chart':
      return parseGrafico(ctx, node, path);
    case 'crosstab':
      return parseCrosstab(ctx, node, path);
    case undefined:
      err(ctx, 'INVALID_ATTRIBUTE', 'elemento sem atributo "kind"', path);
      return undefined;
    default:
      err(ctx, 'UNSUPPORTED_ELEMENT', `kind de elemento fora do subconjunto suportado: "${kind}"`, path);
      return undefined;
  }
}

// ---------------------------------------------------------------------------
// Componentes (table, barcode) e subreport — tarefa 4.1c

/** Kinds barcode4j do dialeto 7 → subconjunto BarcodeType do modelo. */
const BARCODE_KINDS: Record<string, BarcodeType> = Object.fromEntries(BARCODES.map((b) => [`barcode4j:${b}`, b]));

function parseComponent(ctx: Ctx, node: XmlNode, path: string): Element | undefined {
  const component = child(node, 'component');
  const componentKind = component ? attr(component, 'kind') : undefined;
  if (!component || !componentKind) {
    err(ctx, 'INVALID_ATTRIBUTE', 'element kind="component" sem <component kind="...">', path);
    return undefined;
  }

  const barcodeType = BARCODE_KINDS[componentKind];
  if (barcodeType) {
    const expression = text(child(component, 'codeExpression'));
    if (expression === undefined) {
      err(ctx, 'INVALID_ATTRIBUTE', `barcode sem <codeExpression>`, `${path}/component`);
    }
    const posicao = attr(component, 'textPosition');
    let textPosition: TextPosition | undefined;
    if (posicao !== undefined) {
      if (posicao !== 'none' && posicao !== 'bottom' && posicao !== 'top') {
        err(ctx, 'INVALID_ATTRIBUTE', `textPosition inválido: "${posicao}" (use none, bottom ou top)`, `${path}/component`);
      } else if (!BARCODES_LINEARES.includes(barcodeType)) {
        // ADR-023: 2D não tem texto legível (o QRCode do engine nem aceita o atributo).
        err(ctx, 'INVALID_ATTRIBUTE', `textPosition só vale para códigos lineares, não para ${barcodeType}`, `${path}/component`);
      } else {
        textPosition = posicao;
      }
    }
    return {
      kind: 'barcode',
      ...parseElementBase(ctx, node, path),
      barcodeType,
      expression: expression ?? '',
      ...(textPosition !== undefined ? { textPosition } : {}),
      ...opt('preservadoDoComponente', preservar(component, ['kind', 'textPosition'], ['codeExpression'])),
    };
  }

  if (componentKind === 'table') return parseTable(ctx, node, component, path);
  if (componentKind === 'list') return parseList(ctx, node, component, path);

  err(ctx, 'UNSUPPORTED_ELEMENT', `component fora do subconjunto suportado: "${componentKind}"`, `${path}/component`);
  return undefined;
}

/**
 * Tabela em modo Push (ADR-003): o `<dataSourceExpression>` do datasetRun
 * DEVE referenciar um campo-coleção do contrato (`$F{...}`); os campos do
 * `<dataset>` referenciado viram `itemFields` desse campo.
 */
function parseTable(ctx: Ctx, node: XmlNode, component: XmlNode, path: string): Element | undefined {
  const componentPath = `${path}/component`;
  const datasetField = lerCampoDaColecao(ctx, component, componentPath, 'tabela');
  if (datasetField === undefined) return undefined;

  const columns = parseColunas(ctx, component, componentPath);

  return {
    kind: 'table',
    ...parseElementBase(ctx, node, path),
    datasetField,
    columns,
    ...opt('preservadoDoComponente', preservar(component, ['kind'], ['datasetRun', 'column'])),
  };
}

/**
 * Push (ADR-003) da tabela e da lista: o `<dataSourceExpression>` do datasetRun DEVE referenciar um
 * campo-coleção do contrato (`$F{...}`), e os campos do `<dataset>` referenciado viram `itemFields`
 * desse campo. Devolve o nome do campo, ou `undefined` (com erro) quando não há como ligar.
 */
function lerCampoDaColecao(ctx: Ctx, component: XmlNode, componentPath: string, rotulo: 'tabela' | 'lista' | 'gráfico' | 'tabela cruzada'): string | undefined {
  const datasetRun = child(component, 'datasetRun');
  if (!datasetRun) {
    err(ctx, 'INVALID_ATTRIBUTE', `${rotulo} sem <datasetRun>`, componentPath);
    return undefined;
  }

  const dataSourceExpression = text(child(datasetRun, 'dataSourceExpression'));
  const fieldRef = dataSourceExpression ? /\$F\{([^}]+)\}/.exec(dataSourceExpression) : null;
  if (!fieldRef?.[1]) {
    err(
      ctx,
      'INVALID_ATTRIBUTE',
      `${rotulo} deve ser alimentada por campo-coleção do contrato via $F{...} no <dataSourceExpression> (Push, ADR-003)`,
      `${componentPath}/datasetRun`,
    );
    return undefined;
  }
  const datasetField = fieldRef[1];

  const subDataset = attr(datasetRun, 'subDataset');
  const contractField = ctx.contractFields.find((f) => f.name === datasetField);
  if (subDataset !== undefined) {
    const datasetFields = ctx.datasets.get(subDataset);
    if (!datasetFields) {
      err(ctx, 'INVALID_ATTRIBUTE', `datasetRun referencia dataset inexistente: "${subDataset}"`, `${componentPath}/datasetRun`);
    } else if (contractField && contractField.type === 'collection' && datasetFields.length > 0) {
      contractField.itemFields = datasetFields;
    }
  }
  return datasetField;
}

/**
 * Lista (`jr:list`, REP-18): bloco livre repetido por item. O `ignoreWidth` vem como filho
 * (`<ignoreWidth>true</ignoreWidth>`), a forma que o `JRXmlWriter` da 7.1.1 emite.
 */
function parseList(ctx: Ctx, node: XmlNode, component: XmlNode, path: string): Element | undefined {
  const componentPath = `${path}/component`;
  const datasetField = lerCampoDaColecao(ctx, component, componentPath, 'lista');
  if (datasetField === undefined) return undefined;

  const contents = child(component, 'contents');
  if (!contents) {
    err(ctx, 'INVALID_ATTRIBUTE', 'lista sem <contents>', componentPath);
    return undefined;
  }
  const contentsPath = `${componentPath}/contents`;
  const contentsHeight = numAttr(ctx, contents, 'height', contentsPath);
  if (contentsHeight === undefined) {
    err(ctx, 'INVALID_ATTRIBUTE', 'lista sem altura em <contents height>', contentsPath);
  }
  const ignoreWidth = text(child(component, 'ignoreWidth'));

  return {
    kind: 'list',
    ...parseElementBase(ctx, node, path),
    datasetField,
    contentsHeight: contentsHeight ?? 0,
    ...opt('contentsWidth', numAttr(ctx, contents, 'width', contentsPath)),
    ...opt('printOrder', oneOf(ctx, attr(component, 'printOrder'), ['Vertical', 'Horizontal'] as const, 'printOrder', componentPath)),
    ...opt('ignoreWidth', ignoreWidth === undefined ? undefined : ignoreWidth.trim() === 'true'),
    elements: parseElements(ctx, contents, contentsPath),
    ...opt('preservadoDoComponente', preservar(component, ['kind', 'printOrder'], ['datasetRun', 'contents', 'ignoreWidth'])),
    ...opt('preservadoDoConteudo', preservar(contents, ['width', 'height'], ['element'])),
  };
}

/** Expressões que uma série de gráfico lê; as demais ficam guardadas. */
const EXPRESSOES_DA_SERIE = ['seriesExpression', 'categoryExpression', 'keyExpression', 'valueExpression', 'labelExpression'] as const;

/**
 * Gráfico 2D (ADR-032, REP-19). O dataset é `pie` na pizza e `category` nos demais. Com `<datasetRun>`,
 * ele deve vir de um campo-coleção (Push, como a lista); sem ele, acumula as linhas do relatório.
 */
function parseGrafico(ctx: Ctx, node: XmlNode, path: string): Element | undefined {
  const tipo = attr(node, 'chartType');
  const chartType = GRAFICOS.find((g) => g === tipo);
  if (!chartType) {
    err(ctx, 'UNSUPPORTED_ELEMENT', `gráfico fora do subconjunto suportado: chartType "${tipo ?? '(ausente)'}" (use ${GRAFICOS.join(', ')})`, path);
    return undefined;
  }
  const dataset = children(node, 'dataset')[0];
  const datasetPath = `${path}/dataset`;
  if (!dataset) {
    err(ctx, 'INVALID_ATTRIBUTE', 'gráfico sem <dataset>', path);
    return undefined;
  }
  const kindEsperado = chartType === 'pie' ? 'pie' : 'category';
  if (attr(dataset, 'kind') !== kindEsperado) {
    err(ctx, 'INVALID_ATTRIBUTE', `gráfico ${chartType} exige <dataset kind="${kindEsperado}">`, datasetPath);
    return undefined;
  }
  let datasetField: string | undefined;
  if (child(dataset, 'datasetRun')) {
    datasetField = lerCampoDaColecao(ctx, dataset, datasetPath, 'gráfico');
    if (datasetField === undefined) return undefined;
  }

  const series: SerieDeGrafico[] = [];
  for (const [i, s] of children(dataset, 'series').entries()) {
    const seriePath = `${datasetPath}/series[${i}]`;
    const serie: SerieDeGrafico = { valueExpression: '' };
    for (const nome of EXPRESSOES_DA_SERIE) {
      const expressao = text(child(s, nome));
      if (expressao !== undefined) serie[nome] = expressao;
    }
    if (serie.valueExpression === '') err(ctx, 'INVALID_ATTRIBUTE', 'série de gráfico sem <valueExpression>', seriePath);
    const preservado = preservar(s, [], EXPRESSOES_DA_SERIE);
    series.push(preservado ? { ...serie, preservado } : serie);
  }

  const plot = child(node, 'plot');
  const seriesColors: CorDeSerie[] = [];
  for (const [i, c] of (plot ? children(plot, 'seriesColor') : []).entries()) {
    const order = numAttr(ctx, c, 'order', `${path}/plot/seriesColor[${i}]`);
    const color = attr(c, 'color');
    if (order === undefined || color === undefined) {
      err(ctx, 'INVALID_ATTRIBUTE', 'seriesColor exige order e color', `${path}/plot/seriesColor[${i}]`);
      continue;
    }
    seriesColors.push({ order, color });
  }

  const grafico: ChartElement = {
    kind: 'chart',
    ...parseElementBase(ctx, node, path),
    chartType,
    ...opt('datasetField', datasetField),
    ...opt('resetType', oneOf(ctx, attr(dataset, 'resetType'), ['Report', 'Group'] as const, 'resetType', datasetPath)),
    ...opt('resetGroup', attr(dataset, 'resetGroup')),
    series,
    ...opt('titleExpression', text(child(node, 'titleExpression'))),
    ...opt('subtitleExpression', text(child(node, 'subtitleExpression'))),
    ...opt('showLegend', boolAttr(node, 'showLegend')),
    ...parseAvaliacao(ctx, node, path),
    ...opt('orientation', plot ? oneOf(ctx, attr(plot, 'orientation'), ['Vertical', 'Horizontal'] as const, 'orientation', `${path}/plot`) : undefined),
    ...opt('seriesColors', seriesColors.length > 0 ? seriesColors.sort((a, b) => a.order - b.order) : undefined),
    ...opt('showLabels', plot ? boolAttr(plot, 'showLabels') : undefined),
    ...opt('preservadoDoDataset', preservar(dataset, ['kind', 'resetType', 'resetGroup'], ['datasetRun', 'series'])),
    ...opt('preservadoDoPlot', plot ? preservar(plot, ['orientation', 'showLabels'], ['seriesColor']) : undefined),
  };
  return grafico;
}

/**
 * Tabela cruzada (ADR-033, REP-20). Com `<datasetRun>` no `<dataset>`, os dados vêm de um campo-coleção
 * (Push, como a lista); sem ele, das linhas do relatório.
 */
function parseCrosstab(ctx: Ctx, node: XmlNode, path: string): Element | undefined {
  const dataset = children(node, 'dataset')[0];
  const datasetPath = `${path}/dataset`;
  let datasetField: string | undefined;
  if (dataset && child(dataset, 'datasetRun')) {
    datasetField = lerCampoDaColecao(ctx, dataset, datasetPath, 'tabela cruzada');
    if (datasetField === undefined) return undefined;
  }
  const headerCell = child(node, 'headerCell');
  const crosstab: CrosstabElement = {
    kind: 'crosstab',
    ...parseElementBase(ctx, node, path),
    ...opt('datasetField', datasetField),
    ...opt('headerCell', headerCell ? parseConteudoDaCrosstab(ctx, headerCell, `${path}/headerCell`) : undefined),
    rowGroups: children(node, 'rowGroup').map((g, i) => parseGrupoDaCrosstab(ctx, g, `${path}/rowGroup[${i}]`, 'width')),
    columnGroups: children(node, 'columnGroup').map((g, i) => parseGrupoDaCrosstab(ctx, g, `${path}/columnGroup[${i}]`, 'height')),
    measures: children(node, 'measure').map((m, i) => parseMedidaDaCrosstab(ctx, m, `${path}/measure[${i}]`)),
    cells: children(node, 'cell').map((c, i) => parseCelulaDaCrosstab(ctx, c, `${path}/cell[${i}]`)),
    ...opt('preservadoDoDataset', dataset ? preservar(dataset, [], ['datasetRun']) : undefined),
  };
  return crosstab;
}

/** Elementos de uma célula, só com os kinds do subconjunto (ADR-033 §2). */
function parseConteudoDaCrosstab(ctx: Ctx, node: XmlNode, path: string): ConteudoDaCrosstab {
  const elements = parseElements(ctx, node, path);
  elements.forEach((el, i) => {
    if (!KINDS_NA_CELULA_DA_CROSSTAB.includes(el.kind)) {
      err(ctx, 'UNSUPPORTED_ELEMENT', `${el.kind} não é suportado dentro de célula de tabela cruzada (use ${KINDS_NA_CELULA_DA_CROSSTAB.join(', ')})`, `${path}/elements[${i}]`);
    }
  });
  return { elements, ...opt('preservado', preservar(node, [], ['element'])) };
}

function classeDaCrosstab(ctx: Ctx, classe: string | undefined, path: string): string {
  if (classe === undefined) {
    err(ctx, 'INVALID_ATTRIBUTE', 'tabela cruzada exige o atributo class', path);
    return 'java.lang.String';
  }
  if (!CLASSES_DA_CROSSTAB.includes(classe)) {
    err(ctx, 'UNSUPPORTED_ELEMENT', `classe fora do subconjunto da tabela cruzada: "${classe}"`, path);
  }
  return classe;
}

function parseGrupoDaCrosstab(ctx: Ctx, node: XmlNode, path: string, medida: 'width' | 'height'): GrupoDaCrosstab {
  const name = attr(node, 'name') ?? '';
  if (!name) err(ctx, 'INVALID_ATTRIBUTE', 'grupo de tabela cruzada sem name', path);
  const bucket = child(node, 'bucket');
  const bucketPath = `${path}/bucket`;
  const bucketExpression = bucket ? text(child(bucket, 'expression')) : undefined;
  if (bucketExpression === undefined) err(ctx, 'INVALID_ATTRIBUTE', 'grupo de tabela cruzada sem <bucket><expression>', bucketPath);
  const header = child(node, 'header');
  const totalHeader = child(node, 'totalHeader');
  return {
    name,
    bucketExpression: bucketExpression ?? '',
    bucketClass: classeDaCrosstab(ctx, bucket ? attr(bucket, 'class') : undefined, bucketPath),
    ...opt('order', bucket ? oneOf(ctx, attr(bucket, 'order'), ['Ascending', 'Descending'] as const, 'order', bucketPath) : undefined),
    ...opt('totalPosition', oneOf(ctx, attr(node, 'totalPosition'), ['Start', 'End', 'None'] as const, 'totalPosition', path)),
    size: numAttr(ctx, node, medida, path) ?? 0,
    ...opt('header', header ? parseConteudoDaCrosstab(ctx, header, `${path}/header`) : undefined),
    ...opt('totalHeader', totalHeader ? parseConteudoDaCrosstab(ctx, totalHeader, `${path}/totalHeader`) : undefined),
    ...opt('preservado', preservar(node, ['name', 'totalPosition', medida], ['bucket', 'header', 'totalHeader'])),
    ...opt('preservadoDoBucket', bucket ? preservar(bucket, ['order', 'class'], ['expression']) : undefined),
  };
}

function parseMedidaDaCrosstab(ctx: Ctx, node: XmlNode, path: string): MedidaDaCrosstab {
  const name = attr(node, 'name') ?? '';
  if (!name) err(ctx, 'INVALID_ATTRIBUTE', 'medida de tabela cruzada sem name', path);
  const valueExpression = text(child(node, 'expression'));
  if (valueExpression === undefined) err(ctx, 'INVALID_ATTRIBUTE', 'medida de tabela cruzada sem <expression>', path);
  return {
    name,
    ...opt('calculation', oneOf(ctx, attr(node, 'calculation'), CALCULOS_DA_MEDIDA, 'calculation', path)),
    valueExpression: valueExpression ?? '',
    valueClass: classeDaCrosstab(ctx, attr(node, 'class'), path),
    ...opt('preservado', preservar(node, ['name', 'calculation', 'class'], ['expression'])),
  };
}

function parseCelulaDaCrosstab(ctx: Ctx, node: XmlNode, path: string): CelulaDaCrosstab {
  const contents = child(node, 'contents');
  return {
    ...opt('width', numAttr(ctx, node, 'width', path)),
    ...opt('height', numAttr(ctx, node, 'height', path)),
    ...opt('rowTotalGroup', attr(node, 'rowTotalGroup')),
    ...opt('columnTotalGroup', attr(node, 'columnTotalGroup')),
    contents: contents ? parseConteudoDaCrosstab(ctx, contents, `${path}/contents`) : { elements: [] },
    ...opt('preservado', preservar(node, ['width', 'height', 'rowTotalGroup', 'columnTotalGroup'], ['contents'])),
  };
}

/** Colunas de tabela: `single` ou `group` (merge de cabeçalho), recursivo. */
function parseColunas(ctx: Ctx, pai: XmlNode, paiPath: string): ColunaDeTabela[] {
  const columns: ColunaDeTabela[] = [];
  for (const [i, col] of children(pai, 'column').entries()) {
    const colPath = `${paiPath}/column[${i}]`;
    const colKind = attr(col, 'kind');
    const width = numAttr(ctx, col, 'width', colPath);
    if (width === undefined) {
      err(ctx, 'INVALID_ATTRIBUTE', 'coluna de tabela sem atributo "width"', colPath);
      continue;
    }

    if (colKind === 'group') {
      const headerCell = child(col, 'columnHeader');
      if (!headerCell) {
        err(ctx, 'INVALID_ATTRIBUTE', 'grupo de colunas sem <columnHeader> (a célula mesclada)', colPath);
        continue;
      }
      columns.push({
        width,
        header: parseTableCell(ctx, headerCell, `${colPath}/columnHeader`),
        columns: parseColunas(ctx, col, colPath),
        ...opt('preservado', preservar(col, ['kind', 'width'], ['columnHeader', 'column'])),
      });
      continue;
    }

    if (colKind !== 'single') {
      err(ctx, 'UNSUPPORTED_ELEMENT', `coluna de tabela com kind "${colKind ?? '(ausente)'}" não suportada (apenas "single" e "group")`, colPath);
      continue;
    }
    const detailCell = child(col, 'detailCell');
    if (!detailCell) {
      err(ctx, 'INVALID_ATTRIBUTE', 'coluna de tabela sem <detailCell>', colPath);
      continue;
    }
    const headerCell = child(col, 'columnHeader');
    const footerCell = child(col, 'columnFooter');
    columns.push({
      width,
      ...opt('header', headerCell ? parseTableCell(ctx, headerCell, `${colPath}/columnHeader`) : undefined),
      detail: parseTableCell(ctx, detailCell, `${colPath}/detailCell`),
      ...opt('footer', footerCell ? parseTableCell(ctx, footerCell, `${colPath}/columnFooter`) : undefined),
      ...opt('preservado', preservar(col, ['kind', 'width'], ['columnHeader', 'detailCell', 'columnFooter'])),
    });
  }
  return columns;
}

function parseTableCell(ctx: Ctx, node: XmlNode, path: string): TableCell {
  const height = numAttr(ctx, node, 'height', path);
  if (height === undefined) {
    err(ctx, 'INVALID_ATTRIBUTE', 'célula de tabela sem atributo "height"', path);
  }
  return {
    height: height ?? 0,
    ...opt('styleRef', attr(node, 'style')),
    elements: parseElements(ctx, node, path),
    ...opt('preservado', preservar(node, ['height', 'style'], ['element'])),
  };
}

/**
 * Subreport em modo Push: template + datasource por expressão. O
 * `<connectionExpression>` (JDBC) é Pull e já foi recusado pelo scanDialect.
 */
function parseSubreport(ctx: Ctx, node: XmlNode, path: string): Element | undefined {
  const templateExpression = text(child(node, 'expression'));
  if (templateExpression === undefined) {
    err(ctx, 'INVALID_ATTRIBUTE', 'subreport sem <expression> (template)', path);
  }
  const parameters: SubreportParameter[] = [];
  for (const [i, p] of children(node, 'parameter').entries()) {
    const pPath = `${path}/parameter[${i}]`;
    const name = attr(p, 'name');
    const expression = text(child(p, 'expression'));
    if (!name || expression === undefined) {
      err(ctx, 'INVALID_ATTRIBUTE', 'parameter de subreport exige "name" e <expression>', pPath);
      continue;
    }
    parameters.push({ name, expression });
  }
  // REP-15: variáveis do filho devolvidas a variáveis deste relatório.
  const returnValues: SubreportReturnValue[] = [];
  for (const [i, r] of children(node, 'returnValue').entries()) {
    const rPath = `${path}/returnValue[${i}]`;
    const subreportVariable = attr(r, 'subreportVariable');
    const toVariable = attr(r, 'toVariable');
    if (!subreportVariable || !toVariable) {
      err(ctx, 'INVALID_ATTRIBUTE', 'returnValue exige "subreportVariable" e "toVariable"', rPath);
      continue;
    }
    const calculation = oneOf(ctx, attr(r, 'calculation'), CALCULATIONS, 'calculation', rPath);
    returnValues.push({ subreportVariable, toVariable, ...opt('calculation', calculation) });
  }
  return {
    kind: 'subreport',
    ...parseElementBase(ctx, node, path),
    templateExpression: templateExpression ?? '',
    ...opt('dataSourceExpression', text(child(node, 'dataSourceExpression'))),
    parameters,
    ...(returnValues.length > 0 ? { returnValues } : {}),
  };
}

function parseElements(ctx: Ctx, parent: XmlNode, parentPath: string): Element[] {
  const out: Element[] = [];
  for (const [i, node] of children(parent, 'element').entries()) {
    const el = parseElement(ctx, node, `${parentPath}/element[${i}]`);
    if (el) out.push(el);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Bandas, seções e grupos

const SPLIT_TYPES = ['Stretch', 'Prevent', 'Immediate'] as const;

function parseBand(ctx: Ctx, node: XmlNode, path: string): Band {
  const height = numAttr(ctx, node, 'height', path);
  if (height === undefined) {
    err(ctx, 'INVALID_ATTRIBUTE', 'band sem atributo obrigatório "height"', path);
  }
  return {
    height: height ?? 0,
    splitType: oneOf(ctx, attr(node, 'splitType'), SPLIT_TYPES, 'splitType', path) ?? 'Stretch',
    elements: parseElements(ctx, node, path),
    ...opt('printWhenExpression', text(child(node, 'printWhenExpression'))),
    ...opt('preservado', preservar(node, ['height', 'splitType'], ['element', 'printWhenExpression'])),
  };
}

/**
 * Seção de banda única (`<title>`, `<pageHeader>`, ...). No dialeto 7 a seção
 * É a banda: height/splitType ficam direto na tag (`<title height="60">`);
 * `<band>` aninhado aqui é rejeitado pela Library (verificado pelo harness).
 */
function parseSingleBandSection(ctx: Ctx, root: XmlNode, tag: string): Band | undefined {
  const section = child(root, tag);
  if (!section) return undefined;
  const path = `jasperReport/${tag}`;
  if (children(section, 'band').length > 0) {
    err(ctx, 'INVALID_ATTRIBUTE', `<${tag}> não aceita <band> aninhado no dialeto 7 — os atributos da banda vão direto na seção`, path);
    return undefined;
  }
  return parseBand(ctx, section, path);
}

/** Opções do grupo que o modelo lê (REP-14); o resto é guardado. */
const ATRIBUTOS_DO_GRUPO = [
  'name',
  'startNewPage',
  'startNewColumn',
  'resetPageNumber',
  'reprintHeaderOnEachPage',
  'keepTogether',
  'minHeightToStartNewPage',
  'footerPosition',
] as const;
const FOOTER_POSITIONS = ['Normal', 'StackAtBottom', 'ForceAtBottom', 'CollateAtBottom'] as const;

function parseGroups(ctx: Ctx, root: XmlNode): Group[] {
  const out: Group[] = [];
  for (const [i, node] of children(root, 'group').entries()) {
    const path = `jasperReport/group[${i}]`;
    const name = attr(node, 'name');
    if (!name) {
      err(ctx, 'INVALID_ATTRIBUTE', 'group sem atributo "name"', path);
      continue;
    }
    const expression = text(child(node, 'expression'));
    if (expression === undefined) {
      err(ctx, 'INVALID_ATTRIBUTE', 'group sem <expression>', path);
    }
    const headerSection = child(node, 'groupHeader');
    const footerSection = child(node, 'groupFooter');
    const headerBand = headerSection ? children(headerSection, 'band')[0] : undefined;
    const footerBand = footerSection ? children(footerSection, 'band')[0] : undefined;
    out.push({
      name,
      expression: expression ?? '',
      ...opt('header', headerBand ? parseBand(ctx, headerBand, `${path}/groupHeader/band[0]`) : undefined),
      ...opt('footer', footerBand ? parseBand(ctx, footerBand, `${path}/groupFooter/band[0]`) : undefined),
      ...opt('startNewPage', boolAttr(node, 'startNewPage')),
      ...opt('startNewColumn', boolAttr(node, 'startNewColumn')),
      ...opt('resetPageNumber', boolAttr(node, 'resetPageNumber')),
      ...opt('reprintHeaderOnEachPage', boolAttr(node, 'reprintHeaderOnEachPage')),
      ...opt('keepTogether', boolAttr(node, 'keepTogether')),
      ...opt('minHeightToStartNewPage', numAttr(ctx, node, 'minHeightToStartNewPage', path)),
      ...opt('footerPosition', oneOf(ctx, attr(node, 'footerPosition'), FOOTER_POSITIONS, 'footerPosition', path)),
      ...opt('preservado', preservar(node, ATRIBUTOS_DO_GRUPO, ['expression', 'groupHeader', 'groupFooter'])),
    });
  }
  return out;
}

function parseBandSet(ctx: Ctx, root: XmlNode): BandSet {
  const detailSection = child(root, 'detail');
  const detail = detailSection
    ? children(detailSection, 'band').map((b, i) => parseBand(ctx, b, `jasperReport/detail/band[${i}]`))
    : [];
  return {
    ...opt('title', parseSingleBandSection(ctx, root, 'title')),
    ...opt('background', parseSingleBandSection(ctx, root, 'background')),
    ...opt('pageHeader', parseSingleBandSection(ctx, root, 'pageHeader')),
    ...opt('columnHeader', parseSingleBandSection(ctx, root, 'columnHeader')),
    detail,
    ...opt('columnFooter', parseSingleBandSection(ctx, root, 'columnFooter')),
    ...opt('pageFooter', parseSingleBandSection(ctx, root, 'pageFooter')),
    ...opt('summary', parseSingleBandSection(ctx, root, 'summary')),
    ...opt('noData', parseSingleBandSection(ctx, root, 'noData')),
    groups: parseGroups(ctx, root),
  };
}

// ---------------------------------------------------------------------------
// Raiz

/** Defaults do engine JasperReports para a página. */
function parsePageFormat(ctx: Ctx, root: XmlNode): PageFormat {
  const path = 'jasperReport';
  return {
    pageWidth: numAttr(ctx, root, 'pageWidth', path) ?? 595,
    pageHeight: numAttr(ctx, root, 'pageHeight', path) ?? 842,
    orientation: oneOf(ctx, attr(root, 'orientation'), ['Portrait', 'Landscape'] as const, 'orientation', path) ?? 'Portrait',
    leftMargin: numAttr(ctx, root, 'leftMargin', path) ?? 20,
    rightMargin: numAttr(ctx, root, 'rightMargin', path) ?? 20,
    topMargin: numAttr(ctx, root, 'topMargin', path) ?? 30,
    bottomMargin: numAttr(ctx, root, 'bottomMargin', path) ?? 30,
    columnCount: numAttr(ctx, root, 'columnCount', path) ?? 1,
    columnWidth: numAttr(ctx, root, 'columnWidth', path) ?? 555,
    columnSpacing: numAttr(ctx, root, 'columnSpacing', path) ?? 0,
    ...opt('printOrder', oneOf(ctx, attr(root, 'printOrder'), ['Vertical', 'Horizontal'] as const, 'printOrder', path)),
    ...opt('dpi', numAttr(ctx, root, 'dpi', path)),
    ...opt('whenNoDataType', lerWhenNoDataType(ctx, root, path)),
    ...opt('titleNewPage', boolAttr(root, 'titleNewPage')),
    ...opt('summaryNewPage', boolAttr(root, 'summaryNewPage')),
    ...opt('summaryWithPageHeaderAndFooter', boolAttr(root, 'summaryWithPageHeaderAndFooter')),
    ...opt('floatColumnFooter', boolAttr(root, 'floatColumnFooter')),
    ...opt('ignorePagination', boolAttr(root, 'ignorePagination')),
  };
}

const WHEN_NO_DATA_TYPES = ['NoPages', 'BlankPage', 'AllSectionsNoDetail', 'NoDataSection'] as const;

/** Com banda noData, `NoDataSection` é o que o serializer deriva: fica ausente no modelo. */
function lerWhenNoDataType(ctx: Ctx, root: XmlNode, path: string): WhenNoDataType | undefined {
  const valor = oneOf(ctx, attr(root, 'whenNoDataType'), WHEN_NO_DATA_TYPES, 'whenNoDataType', path);
  return valor === 'NoDataSection' && child(root, 'noData') !== undefined ? undefined : valor;
}

/** Atributos da raiz que o modelo lê; o resto é guardado. */
const ATRIBUTOS_DA_RAIZ = [
  'name',
  'dpi',
  'whenNoDataType',
  'titleNewPage',
  'summaryNewPage',
  'summaryWithPageHeaderAndFooter',
  'floatColumnFooter',
  'ignorePagination',
  'columnCount',
  'pageWidth',
  'pageHeight',
  'orientation',
  'columnWidth',
  'columnSpacing',
  'printOrder',
  'leftMargin',
  'rightMargin',
  'topMargin',
  'bottomMargin',
] as const;


const FILHOS_DA_RAIZ = [
  'property',
  'style',
  'dataset',
  'parameter',
  'field',
  'variable',
  'group',
  'background',
  'title',
  'pageHeader',
  'columnHeader',
  'detail',
  'columnFooter',
  'pageFooter',
  'summary',
  'noData',
] as const;

function parseProperties(root: XmlNode): Record<string, string> {
  const out: Record<string, string> = {};
  for (const node of children(root, 'property')) {
    const name = attr(node, 'name');
    const value = attr(node, 'value');
    if (name !== undefined && value !== undefined) out[name] = value;
  }
  return out;
}

/**
 * Converte um documento JRXML 7 em `ReportTemplate` (RFC-001 §4).
 * Falha com a lista completa de erros estruturados encontrados.
 */
export function parseJrxml(xml: string): Result<ReportTemplate, ParseError[]> {
  const ctx: Ctx = { errors: [], datasets: new Map(), contractFields: [] };

  const wellFormed = XMLValidator.validate(xml);
  if (wellFormed !== true) {
    return {
      ok: false,
      errors: [
        {
          code: 'XML_MALFORMED',
          message: `XML mal-formado: ${wellFormed.err.msg}`,
          path: '',
          line: wellFormed.err.line,
          column: wellFormed.err.col,
        },
      ],
    };
  }

  const doc = xmlParser.parse(xml) as XmlNode;
  const root = child(doc, 'jasperReport');
  if (!root) {
    return {
      ok: false,
      errors: [{ code: 'XML_MALFORMED', message: 'documento não é um JRXML: raiz <jasperReport> ausente', path: '' }],
    };
  }

  // Gates decisivos (4.2/4.3): dialeto 6.x ou Pull → recusa sem produzir modelo.
  scanDialect(ctx, root);
  if (ctx.errors.length > 0) return { ok: false, errors: ctx.errors };

  const name = attr(root, 'name');
  if (!name) {
    err(ctx, 'INVALID_ATTRIBUTE', 'jasperReport sem atributo obrigatório "name"', 'jasperReport');
  }

  const styles: Style[] = [];
  for (const [i, node] of children(root, 'style').entries()) {
    const style = parseStyle(ctx, node, `jasperReport/style[${i}]`);
    if (style) styles.push(style);
  }

  // Datasets antes do contrato/bandas: tabelas ligam itemFields via datasetRun.
  parseDatasets(ctx, root);

  const properties = parseProperties(root);
  let dataContract = parseContract(ctx, root);

  // ADR-015 (grade multi-registro): com a property ativa, os `<field>` mestre
  // são os ITENS da coleção — reconstrói o contrato (coleção + itemFields).
  const campoDatasource = properties['reportlenz.datasource.campo'];
  if (campoDatasource !== undefined && campoDatasource !== '') {
    dataContract = {
      ...dataContract,
      fields: [{ name: campoDatasource, type: 'collection', itemFields: dataContract.fields }],
    };
    ctx.contractFields = dataContract.fields;
  }

  const template: ReportTemplate = {
    name: name ?? '',
    pageFormat: parsePageFormat(ctx, root),
    properties,
    styles,
    dataContract,
    bands: parseBandSet(ctx, root),
    ...opt('preservado', preservar(root, ATRIBUTOS_DA_RAIZ, FILHOS_DA_RAIZ)),
  };

  if (ctx.errors.length > 0) return { ok: false, errors: ctx.errors };
  return { ok: true, value: template };
}
