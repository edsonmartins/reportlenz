/**
 * `validateContract` (tarefa phase-0/6.2, gate G3): integridade de expressões
 * contra o contrato de dados — toda `$F{x}`/`$P{x}`/`$V{x}` deve referenciar
 * declaração existente no escopo em que a expressão avalia.
 *
 * Escopos:
 * - master: fields/parameters/variables do contrato + built-ins do engine +
 *   variáveis de grupo (`{grupo}_COUNT`);
 * - célula de tabela: itemFields do campo-coleção + built-ins (o subdataset
 *   emitido não declara parâmetros/variáveis próprios).
 *
 * Anti-Pull (G2): no nível do MODELO a garantia é por construção — não existe
 * campo para query/conexão em `ReportTemplate`. A recusa de `<query>`/
 * `<queryString>`/`<connectionExpression>` em XML acontece no parse
 * (`CONTRACT_PULL_FORBIDDEN`), coberto por `validateSchema`.
 *
 * Caminhos das mensagens são em espaço de MODELO (`bands/detail[0]/elements[1]`)
 * — é o que o ReportChecker da UI navega.
 */
import type { ParseError, ValidationResult } from '../errors.js';
import type { Band } from '../model/bands.js';
import type { FieldDecl } from '../model/contract.js';
import type { Avaliacao, ChartElement, ColunaDeTabela, ConteudoDaCrosstab, CrosstabElement, Element, Link, TableCell } from '../model/elements.js';
import type { NoXml, Preservado } from '../model/primitives.js';
import { eGrupoDeColunas, GRAFICOS_COM_ROTULOS, MAXIMO_DE_GRUPOS_DA_CROSSTAB } from '../model/elements.js';
import { colecaoDoDatasource, datasourceCampo } from '../model/datasource.js';
import type { ReportTemplate } from '../model/report.js';
import { lerReferenciaDeSubreport } from './referenciaDeSubreport.js';

/** Parâmetros built-in do engine JasperReports (sempre disponíveis). */
export const BUILTIN_PARAMETERS: ReadonlySet<string> = new Set([
  'REPORT_PARAMETERS_MAP',
  'REPORT_CONTEXT',
  'REPORT_LOCALE',
  'REPORT_RESOURCE_BUNDLE',
  'REPORT_TIME_ZONE',
  'REPORT_FORMAT_FACTORY',
  'REPORT_CLASS_LOADER',
  'REPORT_DATA_SOURCE',
  'REPORT_SCRIPTLET',
  'REPORT_TEMPLATES',
  'SORT_FIELDS',
  'FILTER',
  'REPORT_VIRTUALIZER',
  'IS_IGNORE_PAGINATION',
]);

/** Variáveis built-in do engine. */
export const BUILTIN_VARIABLES: ReadonlySet<string> = new Set([
  'PAGE_NUMBER',
  'MASTER_CURRENT_PAGE',
  'MASTER_TOTAL_PAGES',
  'COLUMN_NUMBER',
  'REPORT_COUNT',
  'PAGE_COUNT',
  'COLUMN_COUNT',
]);

interface Scope {
  fields: ReadonlySet<string>;
  parameters: ReadonlySet<string>;
  variables: ReadonlySet<string>;
  /** Grupos que um `evaluationGroup` pode citar (REP-11): os do relatório no mestre; nenhum na tabela. */
  grupos: ReadonlySet<string>;
}

const REF_RE = /\$([FPV])\{([^}]+)\}/g;

interface Ctx {
  messages: ParseError[];
  styleNames: ReadonlySet<string>;
  master: Scope;
  /** Declarações completas dos fields (para checar tipo collection da tabela). */
  contractFields: readonly FieldDecl[];
  /** Grade multi-registro ativa (ADR-015): V1 proíbe table/subreport. */
  gradeAtiva: boolean;
}

function report(ctx: Ctx, code: ParseError['code'], message: string, path: string): void {
  ctx.messages.push({ code, message, path });
}

/** Verifica toda referência `$F/$P/$V` de uma expressão contra o escopo. */
function checkExpr(ctx: Ctx, expression: string | undefined, scope: Scope, path: string): void {
  if (expression === undefined) return;
  for (const m of expression.matchAll(REF_RE)) {
    const kind = m[1] as 'F' | 'P' | 'V';
    const name = m[2] as string;
    const known = kind === 'F' ? scope.fields : kind === 'P' ? scope.parameters : scope.variables;
    if (!known.has(name)) {
      const tipo = kind === 'F' ? 'field' : kind === 'P' ? 'parameter' : 'variable';
      report(ctx, 'EXPR_UNKNOWN_REF', `expressão referencia $${kind}{${name}}, mas não há ${tipo} "${name}" declarado no contrato deste escopo`, path);
    }
  }
}

/**
 * Expressões dentro do que o modelo não conhece (REP-10): `<expression>` e `<...Expression>` guardados
 * (hyperlink, `patternExpression`, as de um `<lastPageFooter>`...) também só podem citar o contrato.
 * Não desce em `<component>` guardado, que avalia em outro escopo; o G7 do servidor vê tudo.
 */
function checkGuardados(ctx: Ctx, p: Preservado | undefined, scope: Scope, path: string): void {
  const visitar = (no: NoXml): void => {
    if (no.tag === 'component') return;
    if (no.tag === 'expression' || no.tag.endsWith('Expression')) checkExpr(ctx, no.texto, scope, `${path}/preservado/${no.tag}`);
    no.filhos?.forEach(visitar);
  };
  p?.filhos?.forEach(visitar);
}

/**
 * `evaluationTime="Group"` exige `evaluationGroup` de um grupo do escopo, e `evaluationGroup` só vale
 * com `Group` (REP-11). A Library recusa os dois casos só no compile; aqui o designer acusa antes.
 */
function checkAvaliacao(ctx: Ctx, el: Avaliacao, scope: Scope, path: string): void {
  if (el.evaluationTime === 'Group') {
    if (el.evaluationGroup === undefined) {
      report(ctx, 'INVALID_ATTRIBUTE', 'evaluationTime Group exige evaluationGroup (o grupo cujo fim dispara a avaliação)', path);
    } else if (!scope.grupos.has(el.evaluationGroup)) {
      report(ctx, 'INVALID_ATTRIBUTE', `evaluationGroup referencia grupo inexistente neste escopo: "${el.evaluationGroup}"`, path);
    }
  } else if (el.evaluationGroup !== undefined) {
    report(ctx, 'INVALID_ATTRIBUTE', 'evaluationGroup só vale com evaluationTime Group', path);
  }
}

/** Expressão que cada tipo de hyperlink usa (REP-21); sem ela o link sai morto no PDF. */
const EXIGIDA_PELO_LINK: Partial<Record<NonNullable<Link['linkType']>, readonly (keyof Link)[]>> = {
  Reference: ['hyperlinkReferenceExpression'],
  LocalAnchor: ['hyperlinkAnchorExpression'],
  LocalPage: ['hyperlinkPageExpression'],
  RemoteAnchor: ['hyperlinkReferenceExpression', 'hyperlinkAnchorExpression'],
  RemotePage: ['hyperlinkReferenceExpression', 'hyperlinkPageExpression'],
};

/** Hyperlink, âncora e marcador (REP-21): expressões no escopo e coerência entre tipo e expressões. */
function checkLink(ctx: Ctx, el: Link, scope: Scope, path: string): void {
  for (const nome of [
    'anchorNameExpression',
    'hyperlinkReferenceExpression',
    'hyperlinkAnchorExpression',
    'hyperlinkPageExpression',
    'hyperlinkTooltipExpression',
  ] as const) {
    checkExpr(ctx, el[nome], scope, path);
  }
  for (const nome of (el.linkType && EXIGIDA_PELO_LINK[el.linkType]) || []) {
    if (el[nome] === undefined) report(ctx, 'INVALID_ATTRIBUTE', `hyperlink ${el.linkType} exige ${nome}`, path);
  }
  if (el.bookmarkLevel !== undefined && el.anchorNameExpression === undefined) {
    report(ctx, 'INVALID_ATTRIBUTE', 'bookmarkLevel exige anchorNameExpression (o marcador aponta para a âncora)', path);
  }
}

function checkStyleRef(ctx: Ctx, styleRef: string | undefined, path: string): void {
  if (styleRef !== undefined && !ctx.styleNames.has(styleRef)) {
    report(ctx, 'INVALID_ATTRIBUTE', `referência a estilo inexistente: "${styleRef}"`, path);
  }
}

function checkTableCell(ctx: Ctx, cell: TableCell, itemScope: Scope, path: string): void {
  checkStyleRef(ctx, cell.styleRef, path);
  cell.elements.forEach((el, i) => checkElement(ctx, el, itemScope, `${path}/elements[${i}]`));
  checkGuardados(ctx, cell.preservado, itemScope, path);
}

function checkElement(ctx: Ctx, el: Element, scope: Scope, path: string): void {
  checkStyleRef(ctx, el.styleRef, path);
  checkExpr(ctx, el.printWhenExpression, scope, path);
  checkGuardados(ctx, el.preservado, scope, path);
  if (el.kind === 'barcode') checkGuardados(ctx, el.preservadoDoComponente, scope, path);

  switch (el.kind) {
    case 'staticText':
    case 'line':
    case 'rectangle':
    case 'ellipse':
    case 'break':
      return;
    case 'textField':
      checkExpr(ctx, el.expression, scope, path);
      checkAvaliacao(ctx, el, scope, path);
      checkLink(ctx, el, scope, path);
      el.conditionalStyles?.forEach((cs, i) => checkExpr(ctx, cs.conditionExpression, scope, `${path}/conditionalStyles[${i}]`));
      return;
    case 'image':
      checkExpr(ctx, el.expression, scope, path);
      checkAvaliacao(ctx, el, scope, path);
      checkLink(ctx, el, scope, path);
      return;
    case 'barcode':
      checkExpr(ctx, el.expression, scope, path);
      return;
    case 'frame':
      el.elements.forEach((inner, i) => checkElement(ctx, inner, scope, `${path}/elements[${i}]`));
      return;
    case 'subreport':
      if (ctx.gradeAtiva) {
        report(ctx, 'INVALID_ATTRIBUTE', 'subreport não é suportado com reportlenz.datasource.campo ativo (ADR-015, restrição V1)', path);
      }
      if (!lerReferenciaDeSubreport(el.templateExpression)) {
        report(
          ctx,
          'SUBREPORT_REF_INVALID',
          'o template do subreport deve ser o literal "repo:<codename>" (ou "repo:<codename>@<versão>") de um template publicado (ADR-020)',
          path,
        );
      }
      checkExpr(ctx, el.dataSourceExpression, scope, path);
      el.parameters.forEach((p, i) => checkExpr(ctx, p.expression, scope, `${path}/parameters[${i}]`));
      // REP-15: o retorno só cai numa variável declarada deste relatório (as do engine não recebem).
      el.returnValues?.forEach((r, i) => {
        if (!scope.variables.has(r.toVariable) || BUILTIN_VARIABLES.has(r.toVariable)) {
          report(ctx, 'EXPR_UNKNOWN_REF', `returnValue para variável não declarada no relatório: "${r.toVariable}"`, `${path}/returnValues[${i}]`);
        }
      });
      return;
    case 'table': {
      if (ctx.gradeAtiva) {
        report(ctx, 'INVALID_ATTRIBUTE', 'table não é suportada com reportlenz.datasource.campo ativo (ADR-015, restrição V1)', path);
        return;
      }
      // Push (ADR-003): a tabela é alimentada por campo-coleção do contrato.
      const decl = ctx.contractFields.find((f) => f.name === el.datasetField);
      if (!decl) {
        report(ctx, 'EXPR_UNKNOWN_REF', `tabela referencia campo-coleção $F{${el.datasetField}} não declarado no contrato`, path);
      } else if (decl.type !== 'collection') {
        report(ctx, 'INVALID_ATTRIBUTE', `tabela exige campo do tipo collection; "${el.datasetField}" é "${decl.type}"`, path);
      }
      const itemScope: Scope = {
        fields: new Set((decl?.type === 'collection' ? decl.itemFields ?? [] : []).map((f) => f.name)),
        parameters: BUILTIN_PARAMETERS,
        variables: BUILTIN_VARIABLES,
        grupos: new Set(),
      };
      checkColunas(ctx, el.columns, itemScope, path);
      return;
    }
    case 'list': {
      // REP-18: mesmas regras da tabela (Push por campo-coleção; escopo do item por dentro).
      if (ctx.gradeAtiva) {
        report(ctx, 'INVALID_ATTRIBUTE', 'list não é suportada com reportlenz.datasource.campo ativo (ADR-015, restrição V1)', path);
        return;
      }
      const decl = ctx.contractFields.find((f) => f.name === el.datasetField);
      if (!decl) {
        report(ctx, 'EXPR_UNKNOWN_REF', `lista referencia campo-coleção $F{${el.datasetField}} não declarado no contrato`, path);
      } else if (decl.type !== 'collection') {
        report(ctx, 'INVALID_ATTRIBUTE', `lista exige campo do tipo collection; "${el.datasetField}" é "${decl.type}"`, path);
      }
      if (el.printOrder === 'Horizontal' && el.contentsWidth === undefined) {
        report(ctx, 'INVALID_ATTRIBUTE', 'lista horizontal exige a largura de cada repetição (contentsWidth)', path);
      }
      const itemScope: Scope = {
        fields: new Set((decl?.type === 'collection' ? decl.itemFields ?? [] : []).map((f) => f.name)),
        parameters: BUILTIN_PARAMETERS,
        variables: BUILTIN_VARIABLES,
        grupos: new Set(),
      };
      el.elements.forEach((inner, i) => checkElement(ctx, inner, itemScope, `${path}/elements[${i}]`));
      return;
    }
    case 'chart':
      checkGrafico(ctx, el, scope, path);
      return;
    case 'crosstab':
      checkCrosstab(ctx, el, scope, path);
      return;
  }
}

/** Variáveis que valem dentro das células: grupos, medidas e os totais `_ALL` (ADR-033 §3). */
export function variaveisDaCrosstab(el: Pick<CrosstabElement, 'rowGroups' | 'columnGroups' | 'measures'>): string[] {
  const grupos = [...el.rowGroups, ...el.columnGroups].map((g) => g.name);
  const nomes = [...grupos, ...el.measures.map((m) => m.name)];
  for (const m of el.measures) {
    for (const g of grupos) nomes.push(`${m.name}_${g}_ALL`);
    for (const r of el.rowGroups) for (const c of el.columnGroups) nomes.push(`${m.name}_${r.name}_${c.name}_ALL`);
  }
  return nomes;
}

/**
 * Tabela cruzada (ADR-033 §3). Bucket e medida leem os `$F` da origem; células e cabeçalhos, só as
 * variáveis da crosstab (o compile da Library recusa `$F` ali com "Field not found").
 */
function checkCrosstab(ctx: Ctx, el: CrosstabElement, scope: Scope, path: string): void {
  let escopoDosDados = scope;
  if (el.datasetField !== undefined) {
    if (ctx.gradeAtiva) {
      report(ctx, 'INVALID_ATTRIBUTE', 'tabela cruzada de coleção não é suportada com reportlenz.datasource.campo ativo (ADR-015, restrição V1)', path);
      return;
    }
    const decl = ctx.contractFields.find((f) => f.name === el.datasetField);
    if (!decl) {
      report(ctx, 'EXPR_UNKNOWN_REF', `tabela cruzada referencia campo-coleção $F{${el.datasetField}} não declarado no contrato`, path);
    } else if (decl.type !== 'collection') {
      report(ctx, 'INVALID_ATTRIBUTE', `tabela cruzada exige campo do tipo collection; "${el.datasetField}" é "${decl.type}"`, path);
    }
    escopoDosDados = {
      fields: new Set((decl?.type === 'collection' ? decl.itemFields ?? [] : []).map((f) => f.name)),
      parameters: BUILTIN_PARAMETERS,
      variables: BUILTIN_VARIABLES,
      grupos: new Set(),
    };
  } else if (path.startsWith('bands/') && !path.startsWith('bands/summary') && !/^bands\/groups\[\d+\]\/footer/.test(path)) {
    report(
      ctx,
      'INVALID_ATTRIBUTE',
      'tabela cruzada das linhas do relatório só vale no summary ou no rodapé de grupo; para outra banda, alimente-a por um campo-coleção',
      path,
    );
  }

  if (el.rowGroups.length === 0) report(ctx, 'INVALID_ATTRIBUTE', 'tabela cruzada sem grupo de linha', path);
  if (el.columnGroups.length === 0) report(ctx, 'INVALID_ATTRIBUTE', 'tabela cruzada sem grupo de coluna', path);
  if (el.measures.length === 0) report(ctx, 'INVALID_ATTRIBUTE', 'tabela cruzada sem medida', path);
  if (el.rowGroups.length > MAXIMO_DE_GRUPOS_DA_CROSSTAB || el.columnGroups.length > MAXIMO_DE_GRUPOS_DA_CROSSTAB) {
    report(ctx, 'INVALID_ATTRIBUTE', `tabela cruzada aceita até ${MAXIMO_DE_GRUPOS_DA_CROSSTAB} grupos de linha e ${MAXIMO_DE_GRUPOS_DA_CROSSTAB} de coluna`, path);
  }
  const nomes = [...el.rowGroups, ...el.columnGroups, ...el.measures].map((x) => x.name);
  for (const nome of new Set(nomes.filter((n, i) => nomes.indexOf(n) !== i))) {
    report(ctx, 'INVALID_ATTRIBUTE', `nome repetido entre grupos e medidas da tabela cruzada: "${nome}"`, path);
  }

  const escopoDasCelulas: Scope = {
    fields: new Set(),
    parameters: new Set([
      ...BUILTIN_PARAMETERS,
      ...(el.preservado?.filhos ?? []).filter((f) => f.tag === 'parameter' && f.atributos?.name).map((f) => f.atributos?.name ?? ''),
    ]),
    variables: new Set(variaveisDaCrosstab(el)),
    grupos: new Set(),
  };
  const conteudo = (c: ConteudoDaCrosstab | undefined, p: string) => {
    if (!c) return;
    c.elements.forEach((inner, i) => checkElement(ctx, inner, escopoDasCelulas, `${p}/elements[${i}]`));
    checkGuardados(ctx, c.preservado, escopoDasCelulas, p);
  };
  // orderByExpression/comparatorExpression (guardados no bucket) podem citar medidas e campos.
  const escopoDoBucket: Scope = {
    ...escopoDosDados,
    variables: new Set([...escopoDosDados.variables, ...escopoDasCelulas.variables]),
  };

  conteudo(el.headerCell, `${path}/headerCell`);
  for (const [tipo, grupos] of [
    ['rowGroups', el.rowGroups],
    ['columnGroups', el.columnGroups],
  ] as const) {
    grupos.forEach((g, i) => {
      const p = `${path}/${tipo}[${i}]`;
      if (!g.bucketExpression.trim()) report(ctx, 'INVALID_ATTRIBUTE', `grupo "${g.name}" sem expressão do bucket`, p);
      checkExpr(ctx, g.bucketExpression, escopoDosDados, `${p}/bucketExpression`);
      checkGuardados(ctx, g.preservadoDoBucket, escopoDoBucket, `${p}/bucket`);
      checkGuardados(ctx, g.preservado, escopoDasCelulas, p);
      conteudo(g.header, `${p}/header`);
      conteudo(g.totalHeader, `${p}/totalHeader`);
    });
  }
  el.measures.forEach((m, i) => {
    const p = `${path}/measures[${i}]`;
    if (!m.valueExpression.trim()) report(ctx, 'INVALID_ATTRIBUTE', `medida "${m.name}" sem expressão`, p);
    checkExpr(ctx, m.valueExpression, escopoDosDados, `${p}/valueExpression`);
    // ADR-033 §1: o G7 recusa no servidor; o designer acusa antes.
    for (const atributo of ['incrementerFactoryClass', 'percentageCalculatorClass']) {
      if (m.preservado?.atributos?.[atributo] !== undefined) report(ctx, 'INVALID_ATTRIBUTE', `${atributo} não permitido (medida ${m.name})`, p);
    }
  });

  const linhas = new Set(el.rowGroups.map((g) => g.name));
  const colunas = new Set(el.columnGroups.map((g) => g.name));
  const combinacoes = new Set<string>();
  el.cells.forEach((c, i) => {
    const p = `${path}/cells[${i}]`;
    if (c.rowTotalGroup !== undefined && !linhas.has(c.rowTotalGroup)) {
      report(ctx, 'INVALID_ATTRIBUTE', `rowTotalGroup referencia grupo de linha inexistente: "${c.rowTotalGroup}"`, p);
    }
    if (c.columnTotalGroup !== undefined && !colunas.has(c.columnTotalGroup)) {
      report(ctx, 'INVALID_ATTRIBUTE', `columnTotalGroup referencia grupo de coluna inexistente: "${c.columnTotalGroup}"`, p);
    }
    const chave = `${c.rowTotalGroup ?? ''}|${c.columnTotalGroup ?? ''}`;
    if (combinacoes.has(chave)) report(ctx, 'INVALID_ATTRIBUTE', 'célula repetida na tabela cruzada (mesmos rowTotalGroup e columnTotalGroup)', p);
    combinacoes.add(chave);
    conteudo(c.contents, `${p}/contents`);
    checkGuardados(ctx, c.preservado, escopoDasCelulas, p);
  });
  checkGuardados(ctx, el.preservadoDoDataset, escopoDosDados, `${path}/dataset`);
}

/**
 * Gráfico (ADR-032 §3). Com `datasetField`, as séries ficam no escopo do item da coleção. Sem ele,
 * acumulam as linhas do relatório: só faz sentido onde as linhas já passaram (summary, rodapé de
 * grupo) ou, no title/pageHeader, com a avaliação adiada para o fim do relatório.
 */
function checkGrafico(ctx: Ctx, el: ChartElement, scope: Scope, path: string): void {
  checkExpr(ctx, el.titleExpression, scope, `${path}/titleExpression`);
  checkExpr(ctx, el.subtitleExpression, scope, `${path}/subtitleExpression`);
  checkAvaliacao(ctx, el, scope, path);

  let escopoDasSeries = scope;
  if (el.datasetField !== undefined) {
    if (ctx.gradeAtiva) {
      report(ctx, 'INVALID_ATTRIBUTE', 'gráfico de coleção não é suportado com reportlenz.datasource.campo ativo (ADR-015, restrição V1)', path);
      return;
    }
    const decl = ctx.contractFields.find((f) => f.name === el.datasetField);
    if (!decl) {
      report(ctx, 'EXPR_UNKNOWN_REF', `gráfico referencia campo-coleção $F{${el.datasetField}} não declarado no contrato`, path);
    } else if (decl.type !== 'collection') {
      report(ctx, 'INVALID_ATTRIBUTE', `gráfico exige campo do tipo collection; "${el.datasetField}" é "${decl.type}"`, path);
    }
    if (el.resetType !== undefined || el.resetGroup !== undefined) {
      report(ctx, 'INVALID_ATTRIBUTE', 'resetType/resetGroup só valem no gráfico das linhas do relatório (sem campo-coleção)', path);
    }
    escopoDasSeries = {
      fields: new Set((decl?.type === 'collection' ? decl.itemFields ?? [] : []).map((f) => f.name)),
      parameters: BUILTIN_PARAMETERS,
      variables: BUILTIN_VARIABLES,
      grupos: new Set(),
    };
  } else {
    const noResumo = path.startsWith('bands/summary') || /^bands\/groups\[\d+\]\/footer/.test(path);
    const noTopo = path.startsWith('bands/title') || path.startsWith('bands/pageHeader');
    if (noTopo && el.evaluationTime !== 'Report') {
      report(ctx, 'INVALID_ATTRIBUTE', 'gráfico das linhas do relatório no title ou pageHeader exige evaluationTime Report (senão sai vazio)', path);
    } else if (!noResumo && !noTopo && path.startsWith('bands/')) {
      report(
        ctx,
        'INVALID_ATTRIBUTE',
        'gráfico das linhas do relatório só vale no summary, no rodapé de grupo, ou no title/pageHeader com evaluationTime Report; para outra banda, alimente-o por um campo-coleção',
        path,
      );
    }
    if (el.resetType === 'Group') {
      if (el.resetGroup === undefined) report(ctx, 'INVALID_ATTRIBUTE', 'resetType Group exige resetGroup', path);
      else if (!scope.grupos.has(el.resetGroup)) report(ctx, 'INVALID_ATTRIBUTE', `resetGroup referencia grupo inexistente: "${el.resetGroup}"`, path);
    } else if (el.resetGroup !== undefined) {
      report(ctx, 'INVALID_ATTRIBUTE', 'resetGroup só vale com resetType Group', path);
    }
  }

  if (el.series.length === 0) report(ctx, 'INVALID_ATTRIBUTE', 'gráfico sem série', path);
  const pizza = el.chartType === 'pie';
  el.series.forEach((serie, i) => {
    const seriePath = `${path}/series[${i}]`;
    const exigidas = pizza ? (['keyExpression', 'valueExpression'] as const) : (['seriesExpression', 'categoryExpression', 'valueExpression'] as const);
    const proibidas = pizza ? (['seriesExpression', 'categoryExpression'] as const) : (['keyExpression'] as const);
    for (const nome of exigidas) {
      if (!serie[nome]?.trim()) report(ctx, 'INVALID_ATTRIBUTE', `série do gráfico ${el.chartType} exige ${nome}`, seriePath);
    }
    for (const nome of proibidas) {
      if (serie[nome] !== undefined) report(ctx, 'INVALID_ATTRIBUTE', `${nome} não vale no gráfico ${el.chartType}`, seriePath);
    }
    for (const nome of ['seriesExpression', 'categoryExpression', 'keyExpression', 'valueExpression', 'labelExpression'] as const) {
      checkExpr(ctx, serie[nome], escopoDasSeries, `${seriePath}/${nome}`);
    }
    checkGuardados(ctx, serie.preservado, escopoDasSeries, seriePath);
  });

  if (pizza && el.orientation !== undefined) report(ctx, 'INVALID_ATTRIBUTE', 'orientation não vale no gráfico de pizza', path);
  if (el.showLabels !== undefined && !GRAFICOS_COM_ROTULOS.includes(el.chartType)) {
    report(ctx, 'INVALID_ATTRIBUTE', `showLabels só vale em ${GRAFICOS_COM_ROTULOS.join(', ')}`, path);
  }
  for (const cor of el.seriesColors ?? []) {
    if (!/^#[0-9A-Fa-f]{6}$/.test(cor.color)) report(ctx, 'INVALID_ATTRIBUTE', `cor de série inválida: "${cor.color}" (use #RRGGBB)`, path);
  }
  checkGuardados(ctx, el.preservadoDoDataset, escopoDasSeries, `${path}/dataset`);
  checkGuardados(ctx, el.preservadoDoPlot, scope, `${path}/plot`);
}

/** Varre colunas simples e grupos (merge de cabeçalho), recursivamente. */
function checkColunas(ctx: Ctx, colunas: ColunaDeTabela[], itemScope: Scope, path: string): void {
  colunas.forEach((col, i) => {
    const colPath = `${path}/columns[${i}]`;
    if (eGrupoDeColunas(col)) {
      checkTableCell(ctx, col.header, itemScope, `${colPath}/header`);
      checkColunas(ctx, col.columns, itemScope, colPath);
      return;
    }
    if (col.header) checkTableCell(ctx, col.header, itemScope, `${colPath}/header`);
    checkTableCell(ctx, col.detail, itemScope, `${colPath}/detail`);
    if (col.footer) checkTableCell(ctx, col.footer, itemScope, `${colPath}/footer`);
  });
}

function checkBand(ctx: Ctx, band: Band | undefined, path: string): void {
  if (!band) return;
  checkExpr(ctx, band.printWhenExpression, ctx.master, path);
  band.elements.forEach((el, i) => checkElement(ctx, el, ctx.master, `${path}/elements[${i}]`));
  checkGuardados(ctx, band.preservado, ctx.master, path);
}

/**
 * Valida a integridade contrato × expressões de um template (RFC-001 §6.3).
 */
export function validateContract(t: ReportTemplate): ValidationResult {
  const groupNames = new Set(t.bands.groups.map((g) => g.name));

  // ADR-015 (grade multi-registro): com a property ativa, as bandas avaliam
  // POR ITEM da coleção-datasource — $F{} resolve pelos itemFields.
  const campoDatasource = datasourceCampo(t);
  const colecao = colecaoDoDatasource(t);
  const mensagensDaGrade: ParseError[] = [];
  if (campoDatasource !== undefined) {
    if (!colecao) {
      mensagensDaGrade.push({
        code: 'INVALID_ATTRIBUTE',
        message: `reportlenz.datasource.campo aponta "${campoDatasource}", mas não há field collection com esse nome no contrato`,
        path: 'dataContract',
      });
    }
    for (const f of t.dataContract.fields) {
      if (f.name !== campoDatasource) {
        mensagensDaGrade.push({
          code: 'INVALID_ATTRIBUTE',
          message: `com reportlenz.datasource.campo ativo, "${f.name}" não pode ser field de topo — mova para parameter (ADR-015)`,
          path: 'dataContract',
        });
      }
    }
  }

  const masterFields =
    campoDatasource !== undefined
      ? new Set((colecao?.itemFields ?? []).map((f) => f.name))
      : new Set(t.dataContract.fields.map((f) => f.name));

  const ctx: Ctx = {
    messages: mensagensDaGrade,
    styleNames: new Set(t.styles.map((s) => s.name)),
    contractFields: t.dataContract.fields,
    gradeAtiva: campoDatasource !== undefined,
    master: {
      fields: masterFields,
      parameters: new Set([...t.dataContract.parameters.map((p) => p.name), ...BUILTIN_PARAMETERS]),
      variables: new Set([
        ...t.dataContract.variables.map((v) => v.name),
        ...BUILTIN_VARIABLES,
        ...t.bands.groups.map((g) => `${g.name}_COUNT`),
      ]),
      grupos: groupNames,
    },
  };

  // Contrato: expressões de variáveis e defaults de parâmetros (escopo master).
  t.dataContract.variables.forEach((v, i) => {
    const path = `dataContract/variables[${i}]`;
    checkExpr(ctx, v.expression, ctx.master, path);
    checkExpr(ctx, v.initialValueExpression, ctx.master, path);
    if (v.resetType === 'Group') {
      if (v.resetGroup === undefined) {
        report(ctx, 'INVALID_ATTRIBUTE', `variável "${v.name}" com resetType Group exige resetGroup`, path);
      } else if (!groupNames.has(v.resetGroup)) {
        report(ctx, 'INVALID_ATTRIBUTE', `variável "${v.name}" referencia grupo inexistente: "${v.resetGroup}"`, path);
      }
    }
  });
  t.dataContract.parameters.forEach((p, i) => {
    checkExpr(ctx, p.defaultValueExpression, ctx.master, `dataContract/parameters[${i}]`);
  });

  // Estilos: herança e expressões condicionais.
  t.styles.forEach((s, i) => {
    const path = `styles[${i}]`;
    if (s.parentStyleRef !== undefined && !ctx.styleNames.has(s.parentStyleRef)) {
      report(ctx, 'INVALID_ATTRIBUTE', `estilo "${s.name}" herda de estilo inexistente: "${s.parentStyleRef}"`, path);
    }
    s.conditionalStyles?.forEach((cs, j) => checkExpr(ctx, cs.conditionExpression, ctx.master, `${path}/conditionalStyles[${j}]`));
  });

  // Bandas e grupos.
  const b = t.bands;
  checkBand(ctx, b.background, 'bands/background');
  checkBand(ctx, b.title, 'bands/title');
  checkBand(ctx, b.pageHeader, 'bands/pageHeader');
  checkBand(ctx, b.columnHeader, 'bands/columnHeader');
  b.detail.forEach((band, i) => checkBand(ctx, band, `bands/detail[${i}]`));
  checkBand(ctx, b.columnFooter, 'bands/columnFooter');
  checkBand(ctx, b.pageFooter, 'bands/pageFooter');
  checkBand(ctx, b.summary, 'bands/summary');
  checkBand(ctx, b.noData, 'bands/noData');
  // REP-10: seções que o modelo não conhece (ex.: `<lastPageFooter>`) avaliam no escopo mestre.
  checkGuardados(ctx, t.preservado, ctx.master, 'jasperReport');
  b.groups.forEach((g, i) => {
    const path = `bands/groups[${i}]`;
    checkExpr(ctx, g.expression, ctx.master, path);
    checkBand(ctx, g.header, `${path}/header`);
    checkBand(ctx, g.footer, `${path}/footer`);
  });

  return { valid: ctx.messages.length === 0, messages: ctx.messages };
}
