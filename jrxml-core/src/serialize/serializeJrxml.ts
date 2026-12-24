/**
 * Serializer modelo → JRXML 7 (RFC-001 §4-§5, tarefa phase-0/5.1).
 *
 * Emite o dialeto 7 observado na Library 7.0.7 (nota de design 002): raiz sem
 * namespace, `<element kind="...">` unificado, expressões em CDATA. A ordem de
 * elementos segue os samples oficiais; a autoridade final de aceitação é o
 * harness Java com o load da Library (ADR-013, tarefa 5.2).
 *
 * Por construção não existe caminho que emita `<query>`/`<queryString>`
 * (ADR-003): o modelo não tem onde guardar query.
 */
import type { Band, Group } from '../model/bands.js';
import type { DataContract, FieldDecl } from '../model/contract.js';
import type { BarcodeElement, ChartElement, ConteudoDaCrosstab, CrosstabElement, GrupoDaCrosstab, ColunaDeTabela, Element, FrameElement, ImageElement, Link, ListElement, Paragraph, SubreportElement, TableCell, TableElement, TextField } from '../model/elements.js';
import { eGrupoDeColunas } from '../model/elements.js';
import { PROPRIEDADE_DATASOURCE } from '../model/datasource.js';
import type { NoXml, Pen, Preservado } from '../model/primitives.js';
import type { ReportTemplate } from '../model/report.js';
import type { Style, StyleProps } from '../model/styles.js';
import { javaClassFromScalarType } from '../parse/javaTypes.js';

// ---------------------------------------------------------------------------
// Infra de escrita

const INDENT = '\t';

class Writer {
  private lines: string[] = [];
  private depth = 0;

  line(s: string): void {
    this.lines.push(INDENT.repeat(this.depth) + s);
  }

  /** Abre elemento, executa o corpo indentado e fecha. */
  block(open: string, close: string, body: () => void): void {
    this.line(open);
    this.depth += 1;
    body();
    this.depth -= 1;
    this.line(close);
  }

  toString(): string {
    return this.lines.join('\n') + '\n';
  }
}

/** Escapa valor de atributo XML. */
function esc(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Corpo em CDATA (expressões e textos), com split de `]]>` embutido. */
function cdata(s: string): string {
  return `<![CDATA[${s.replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;
}

/** Formata pares atributo=valor, omitindo undefined. */
function attrs(pairs: Array<[string, string | number | boolean | undefined]>): string {
  const parts: string[] = [];
  for (const [k, v] of pairs) {
    if (v === undefined) continue;
    parts.push(`${k}="${typeof v === 'string' ? esc(v) : String(v)}"`);
  }
  return parts.length > 0 ? ' ' + parts.join(' ') : '';
}

// ---------------------------------------------------------------------------
// O que o modelo não conhece (REP-10)

type Pares = Array<[string, string | number | boolean | undefined]>;

/**
 * Pares do modelo seguidos dos atributos guardados. Quando o modelo emite um atributo com o mesmo
 * nome, o dele vence e o guardado sai.
 */
function comGuardados(pares: Pares, p: Preservado | undefined): Pares {
  const guardados = Object.entries(p?.atributos ?? {});
  if (guardados.length === 0) return pares;
  const doModelo = new Set(pares.filter(([, v]) => v !== undefined).map(([k]) => k));
  return [...pares, ...guardados.filter(([k]) => !doModelo.has(k))];
}

function temFilhosGuardados(p: Preservado | undefined): boolean {
  return (p?.filhos?.length ?? 0) > 0;
}

function writeNo(w: Writer, no: NoXml): void {
  const open = `<${no.tag}${attrs(Object.entries(no.atributos ?? {}))}`;
  const filhos = no.filhos ?? [];
  if (filhos.length === 0) {
    w.line(no.texto === undefined ? `${open}/>` : `${open}>${cdata(no.texto)}</${no.tag}>`);
    return;
  }
  w.block(`${open}>`, `</${no.tag}>`, () => {
    if (no.texto !== undefined) w.line(cdata(no.texto));
    for (const filho of filhos) writeNo(w, filho);
  });
}

function writeGuardados(w: Writer, p: Preservado | undefined): void {
  for (const no of p?.filhos ?? []) writeNo(w, no);
}

// ---------------------------------------------------------------------------
// Estilo

/** Atributos de StyleProps na ordem de emissão dos samples 7. */
function styleAttrs(s: StyleProps | undefined): Array<[string, string | number | boolean | undefined]> {
  if (!s) return [];
  return [
    ['mode', s.mode],
    ['forecolor', s.forecolor],
    ['backcolor', s.backcolor],
    ['fontName', s.fontName],
    ['fontSize', s.fontSize],
    ['bold', s.bold],
    ['italic', s.italic],
    ['underline', s.underline],
    ['strikeThrough', s.strikeThrough],
    ['hTextAlign', s.hAlign],
    ['vTextAlign', s.vAlign],
    ['rotation', s.rotation],
  ];
}

function writeStyle(w: Writer, style: Style): void {
  const open = `<style${attrs(
    comGuardados(
      [
        ['name', style.name],
        ['default', style.isDefault],
        ['style', style.parentStyleRef],
        ...styleAttrs(style),
      ],
      style.preservado,
    ),
  )}`;
  const conditionals = style.conditionalStyles ?? [];
  if (conditionals.length === 0 && !temFilhosGuardados(style.preservado)) {
    w.line(`${open}/>`);
    return;
  }
  w.block(`${open}>`, '</style>', () => {
    for (const cs of conditionals) {
      w.block(`<conditionalStyle${attrs(comGuardados(styleAttrs(cs.style), cs.preservado))}>`, '</conditionalStyle>', () => {
        w.line(`<conditionExpression>${cdata(cs.conditionExpression)}</conditionExpression>`);
        writeGuardados(w, cs.preservado);
      });
    }
    writeGuardados(w, style.preservado);
  });
}

// ---------------------------------------------------------------------------
// Contrato

/** Classe Java de um field (coleções viram java.util.List). */
function fieldJavaClass(f: FieldDecl): string {
  return f.type === 'collection' ? 'java.util.List' : javaClassFromScalarType(f.type);
}

/** Nome do `<dataset>` emitido para um campo-coleção com itemFields. */
function datasetNameFor(fieldName: string): string {
  return `${fieldName}_ds`;
}

function writeContract(w: Writer, contract: DataContract, campoDatasource?: string): void {
  // Datasets primeiro (itens de coleções), como nos samples (dataset antes de parameter/field).
  // A coleção-DATASOURCE (ADR-015) não vira dataset: os itens dela são o MESTRE.
  for (const f of contract.fields) {
    if (f.type !== 'collection' || !f.itemFields?.length || f.name === campoDatasource) continue;
    w.block(`<dataset${attrs([['name', datasetNameFor(f.name)]])}>`, '</dataset>', () => {
      for (const item of f.itemFields ?? []) {
        writeFieldDecl(w, item);
      }
    });
  }

  for (const p of contract.parameters) {
    const open = `<parameter${attrs(
      comGuardados(
        [
          ['name', p.name],
          ['class', javaClassFromScalarType(p.type)],
        ],
        p.preservado,
      ),
    )}`;
    if (p.description === undefined && p.defaultValueExpression === undefined && !temFilhosGuardados(p.preservado)) {
      w.line(`${open}/>`);
      continue;
    }
    w.block(`${open}>`, '</parameter>', () => {
      if (p.description !== undefined) w.line(`<description>${cdata(p.description)}</description>`);
      if (p.defaultValueExpression !== undefined) {
        w.line(`<defaultValueExpression>${cdata(p.defaultValueExpression)}</defaultValueExpression>`);
      }
      writeGuardados(w, p.preservado);
    });
  }

  for (const f of contract.fields) {
    if (f.name === campoDatasource && f.type === 'collection') {
      // ADR-015: os `<field>` mestre são os itemFields (linha = item da coleção).
      for (const item of f.itemFields ?? []) {
        writeFieldDecl(w, item);
      }
      continue;
    }
    writeFieldDecl(w, f);
  }

  for (const v of contract.variables) {
    const open = `<variable${attrs(
      comGuardados(
        [
          ['name', v.name],
          ['resetType', v.resetType],
          ['resetGroup', v.resetGroup],
          ['calculation', v.calculation === 'Nothing' ? undefined : v.calculation],
          ['class', javaClassFromScalarType(v.type)],
        ],
        v.preservado,
      ),
    )}`;
    if (v.expression === undefined && v.initialValueExpression === undefined && !temFilhosGuardados(v.preservado)) {
      w.line(`${open}/>`);
      continue;
    }
    w.block(`${open}>`, '</variable>', () => {
      if (v.expression !== undefined) w.line(`<expression>${cdata(v.expression)}</expression>`);
      if (v.initialValueExpression !== undefined) {
        w.line(`<initialValueExpression>${cdata(v.initialValueExpression)}</initialValueExpression>`);
      }
      writeGuardados(w, v.preservado);
    });
  }
}

function writeFieldDecl(w: Writer, f: FieldDecl): void {
  const open = `<field${attrs(
    comGuardados(
      [
        ['name', f.name],
        ['class', fieldJavaClass(f)],
      ],
      f.preservado,
    ),
  )}`;
  if (f.description === undefined && !temFilhosGuardados(f.preservado)) {
    w.line(`${open}/>`);
    return;
  }
  w.block(`${open}>`, '</field>', () => {
    if (f.description !== undefined) w.line(`<description>${cdata(f.description)}</description>`);
    writeGuardados(w, f.preservado);
  });
}

// ---------------------------------------------------------------------------
// Elementos

/** Atributos de `<element>`: kind, posição, estilo, referência, os do kind (`extra`) e os guardados. */
function elementOpenAttrs(el: Element, kind: string, extra: Pares = []): string {
  return attrs(
    comGuardados(
      [
    ['kind', kind],
    ['key', el.key],
    ['x', el.bounds.x],
    ['y', el.bounds.y],
    ['width', el.bounds.width],
    ['height', el.bounds.height],
    ...styleAttrs(el.style),
    ['style', el.styleRef],
    ['positionType', el.positionType],
    ['stretchType', el.stretchType],
    ['removeLineWhenBlank', el.removeLineWhenBlank],
    ['printRepeatedValues', el.printRepeatedValues],
    ...extra,
      ],
      el.preservado,
    ),
  );
}

function writePen(w: Writer, pen: Pen | undefined): void {
  if (!pen) return;
  w.line(`<pen${attrs([
    ['lineWidth', pen.lineWidth],
    ['lineStyle', pen.lineStyle],
    ['lineColor', pen.lineColor],
  ])}/>`);
}

/** Fecho comum do corpo de `<element>`: printWhen e os filhos guardados (REP-10). */
function writeFimDoElemento(w: Writer, el: Element): void {
  if (el.printWhenExpression !== undefined) {
    w.line(`<printWhenExpression>${cdata(el.printWhenExpression)}</printWhenExpression>`);
  }
  writeGuardados(w, el.preservado);
}

/** Atributos de hyperlink/marcador (REP-21), com os nomes do JRXML 7. */
function linkAttrs(el: Link): Pares {
  return [
    ['linkType', el.linkType],
    ['linkTarget', el.linkTarget],
    ['bookmarkLevel', el.bookmarkLevel],
  ];
}

const EXPRESSOES_DE_LINK = [
  'anchorNameExpression',
  'hyperlinkReferenceExpression',
  'hyperlinkAnchorExpression',
  'hyperlinkPageExpression',
  'hyperlinkTooltipExpression',
] as const;

/** Expressões de âncora e hyperlink, na ordem do `JRXmlWriter` 7.1.1. */
function writeLink(w: Writer, el: Link): void {
  for (const nome of EXPRESSOES_DE_LINK) {
    const expressao = el[nome];
    if (expressao !== undefined) w.line(`<${nome}>${cdata(expressao)}</${nome}>`);
  }
}

/** `<paragraph>` com as tabulações (REP-21); nada quando ausente. */
function writeParagrafo(w: Writer, p: Paragraph | undefined): void {
  if (!p) return;
  const abertura = `<paragraph${attrs(
    comGuardados(
      [
        ['lineSpacing', p.lineSpacing],
        ['lineSpacingSize', p.lineSpacingSize],
        ['firstLineIndent', p.firstLineIndent],
        ['leftIndent', p.leftIndent],
        ['rightIndent', p.rightIndent],
        ['spacingBefore', p.spacingBefore],
        ['spacingAfter', p.spacingAfter],
        ['tabStopWidth', p.tabStopWidth],
      ],
      p.preservado,
    ),
  )}`;
  if (!p.tabStops?.length && !p.preservado?.filhos?.length) {
    w.line(`${abertura}/>`);
    return;
  }
  w.block(`${abertura}>`, '</paragraph>', () => {
    for (const ts of p.tabStops ?? []) {
      w.line(`<tabStop${attrs([
        ['position', ts.position],
        ['alignment', ts.alignment],
      ])}/>`);
    }
    writeGuardados(w, p.preservado);
  });
}

function writeTextField(w: Writer, el: TextField): void {
  const open = `<element${elementOpenAttrs(el, 'textField', [
    ['markup', el.markup],
    ...linkAttrs(el),
    ['pattern', el.pattern],
    ['blankWhenNull', el.blankWhenNull],
    ['textAdjust', el.textAdjust],
    ['evaluationTime', el.evaluationTime],
    ['evaluationGroup', el.evaluationGroup],
  ])}>`;
  w.block(open, '</element>', () => {
    writeParagrafo(w, el.paragraph);
    w.line(`<expression>${cdata(el.expression)}</expression>`);
    writeLink(w, el);
    writeFimDoElemento(w, el);
  });
}

function writeImage(w: Writer, el: ImageElement): void {
  const open = `<element${elementOpenAttrs(el, 'image', [
    ...linkAttrs(el),
    ['scaleImage', el.scaleImage],
    ['onErrorType', el.onErrorType],
    ['evaluationTime', el.evaluationTime],
    ['evaluationGroup', el.evaluationGroup],
  ])}>`;
  w.block(open, '</element>', () => {
    w.line(`<expression>${cdata(el.expression)}</expression>`);
    writeLink(w, el);
    writeFimDoElemento(w, el);
  });
}

function writeBarcode(w: Writer, el: BarcodeElement): void {
  w.block(`<element${elementOpenAttrs(el, 'component')}>`, '</element>', () => {
    const componente = comGuardados(
      [
        ['kind', `barcode4j:${el.barcodeType}`],
        ['textPosition', el.textPosition],
      ],
      el.preservadoDoComponente,
    );
    w.block(`<component${attrs(componente)}>`, '</component>', () => {
      w.line(`<codeExpression>${cdata(el.expression)}</codeExpression>`);
      writeGuardados(w, el.preservadoDoComponente);
    });
    writeFimDoElemento(w, el);
  });
}

function writeTableCell(w: Writer, tag: string, cell: TableCell): void {
  const open = `<${tag}${attrs(
    comGuardados(
      [
        ['height', cell.height],
        ['style', cell.styleRef],
      ],
      cell.preservado,
    ),
  )}>`;
  w.block(open, `</${tag}>`, () => {
    for (const el of cell.elements) writeElement(w, el);
    writeGuardados(w, cell.preservado);
  });
}

function writeTable(w: Writer, el: TableElement): void {
  w.block(`<element${elementOpenAttrs(el, 'component')}>`, '</element>', () => {
    w.block(`<component${attrs(comGuardados([['kind', 'table']], el.preservadoDoComponente))}>`, '</component>', () => {
      w.block(`<datasetRun${attrs([['subDataset', datasetNameFor(el.datasetField)]])}>`, '</datasetRun>', () => {
        w.line(
          `<dataSourceExpression>${cdata(
            `new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{${el.datasetField}})`,
          )}</dataSourceExpression>`,
        );
      });
      writeColunas(w, el.columns);
      writeGuardados(w, el.preservadoDoComponente);
    });
    writeFimDoElemento(w, el);
  });
}

/** Lista (REP-18), na ordem do `JRXmlWriter` da 7.1.1: `ignoreWidth` é filho, e `contents` traz width antes de height. */
function writeList(w: Writer, el: ListElement): void {
  w.block(`<element${elementOpenAttrs(el, 'component')}>`, '</element>', () => {
    const componente = comGuardados(
      [
        ['kind', 'list'],
        ['printOrder', el.printOrder],
      ],
      el.preservadoDoComponente,
    );
    w.block(`<component${attrs(componente)}>`, '</component>', () => {
      if (el.ignoreWidth !== undefined) w.line(`<ignoreWidth>${el.ignoreWidth}</ignoreWidth>`);
      w.block(`<datasetRun${attrs([['subDataset', datasetNameFor(el.datasetField)]])}>`, '</datasetRun>', () => {
        w.line(
          `<dataSourceExpression>${cdata(
            `new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{${el.datasetField}})`,
          )}</dataSourceExpression>`,
        );
      });
      const conteudo = comGuardados(
        [
          ['width', el.contentsWidth],
          ['height', el.contentsHeight],
        ],
        el.preservadoDoConteudo,
      );
      w.block(`<contents${attrs(conteudo)}>`, '</contents>', () => {
        for (const inner of el.elements) writeElement(w, inner);
        writeGuardados(w, el.preservadoDoConteudo);
      });
      writeGuardados(w, el.preservadoDoComponente);
    });
    writeFimDoElemento(w, el);
  });
}

/** Conteúdo de célula da crosstab: `<tag/>` quando vazio, como o `JRXmlWriter`. */
function writeConteudoDaCrosstab(w: Writer, tag: string, c: ConteudoDaCrosstab | undefined): void {
  if (!c) return;
  const open = `<${tag}${attrs(comGuardados([], c.preservado))}`;
  if (c.elements.length === 0 && !temFilhosGuardados(c.preservado)) {
    w.line(`${open}/>`);
    return;
  }
  w.block(`${open}>`, `</${tag}>`, () => {
    for (const el of c.elements) writeElement(w, el);
    writeGuardados(w, c.preservado);
  });
}

function writeGrupoDaCrosstab(w: Writer, tag: 'rowGroup' | 'columnGroup', g: GrupoDaCrosstab): void {
  const grupo = comGuardados(
    [
      ['name', g.name],
      ['totalPosition', g.totalPosition],
      [tag === 'rowGroup' ? 'width' : 'height', g.size],
    ],
    g.preservado,
  );
  w.block(`<${tag}${attrs(grupo)}>`, `</${tag}>`, () => {
    const bucket = comGuardados(
      [
        ['order', g.order],
        ['class', g.bucketClass],
      ],
      g.preservadoDoBucket,
    );
    w.block(`<bucket${attrs(bucket)}>`, '</bucket>', () => {
      w.line(`<expression>${cdata(g.bucketExpression)}</expression>`);
      writeGuardados(w, g.preservadoDoBucket);
    });
    writeConteudoDaCrosstab(w, 'header', g.header);
    writeConteudoDaCrosstab(w, 'totalHeader', g.totalHeader);
    writeGuardados(w, g.preservado);
  });
}

/** Tabela cruzada (ADR-033), na ordem do `JRXmlWriter` da 7.1.1. */
function writeCrosstab(w: Writer, el: CrosstabElement): void {
  w.block(`<element${elementOpenAttrs(el, 'crosstab')}>`, '</element>', () => {
    const dataset = comGuardados([], el.preservadoDoDataset);
    if (el.datasetField === undefined && !temFilhosGuardados(el.preservadoDoDataset)) {
      w.line(`<dataset${attrs(dataset)}/>`);
    } else {
      w.block(`<dataset${attrs(dataset)}>`, '</dataset>', () => {
        if (el.datasetField !== undefined) {
          w.block(`<datasetRun${attrs([['subDataset', datasetNameFor(el.datasetField)]])}>`, '</datasetRun>', () => {
            w.line(
              `<dataSourceExpression>${cdata(
                `new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{${el.datasetField ?? ''}})`,
              )}</dataSourceExpression>`,
            );
          });
        }
        writeGuardados(w, el.preservadoDoDataset);
      });
    }
    writeConteudoDaCrosstab(w, 'headerCell', el.headerCell);
    for (const g of el.rowGroups) writeGrupoDaCrosstab(w, 'rowGroup', g);
    for (const g of el.columnGroups) writeGrupoDaCrosstab(w, 'columnGroup', g);
    for (const m of el.measures) {
      const medida = comGuardados(
        [
          ['name', m.name],
          ['calculation', m.calculation],
          ['class', m.valueClass],
        ],
        m.preservado,
      );
      w.block(`<measure${attrs(medida)}>`, '</measure>', () => {
        w.line(`<expression>${cdata(m.valueExpression)}</expression>`);
        writeGuardados(w, m.preservado);
      });
    }
    for (const c of el.cells) {
      const celula = comGuardados(
        [
          ['width', c.width],
          ['height', c.height],
          ['rowTotalGroup', c.rowTotalGroup],
          ['columnTotalGroup', c.columnTotalGroup],
        ],
        c.preservado,
      );
      w.block(`<cell${attrs(celula)}>`, '</cell>', () => {
        writeConteudoDaCrosstab(w, 'contents', c.contents);
        writeGuardados(w, c.preservado);
      });
    }
    writeFimDoElemento(w, el);
  });
}

/** Gráfico 2D (ADR-032), na forma que o `JRXmlWriter` da 7.1.1 emite. */
function writeGrafico(w: Writer, el: ChartElement): void {
  const open = `<element${elementOpenAttrs(el, 'chart', [
    ['evaluationTime', el.evaluationTime],
    ['evaluationGroup', el.evaluationGroup],
    ['showLegend', el.showLegend],
    ['chartType', el.chartType],
  ])}>`;
  w.block(open, '</element>', () => {
    if (el.titleExpression !== undefined) w.line(`<titleExpression>${cdata(el.titleExpression)}</titleExpression>`);
    if (el.subtitleExpression !== undefined) w.line(`<subtitleExpression>${cdata(el.subtitleExpression)}</subtitleExpression>`);
    const dataset = comGuardados(
      [
        ['kind', el.chartType === 'pie' ? 'pie' : 'category'],
        ['resetType', el.resetType],
        ['resetGroup', el.resetGroup],
      ],
      el.preservadoDoDataset,
    );
    w.block(`<dataset${attrs(dataset)}>`, '</dataset>', () => {
      if (el.datasetField !== undefined) {
        w.block(`<datasetRun${attrs([['subDataset', datasetNameFor(el.datasetField)]])}>`, '</datasetRun>', () => {
          w.line(
            `<dataSourceExpression>${cdata(
              `new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{${el.datasetField ?? ''}})`,
            )}</dataSourceExpression>`,
          );
        });
      }
      for (const serie of el.series) {
        w.block('<series>', '</series>', () => {
          // Ordem do JRXmlWriter: série, categoria (ou chave), valor, rótulo.
          for (const nome of ['seriesExpression', 'categoryExpression', 'keyExpression', 'valueExpression', 'labelExpression'] as const) {
            const expressao = serie[nome];
            if (expressao !== undefined) w.line(`<${nome}>${cdata(expressao)}</${nome}>`);
          }
          writeGuardados(w, serie.preservado);
        });
      }
      writeGuardados(w, el.preservadoDoDataset);
    });
    const plot = comGuardados(
      [
        ['orientation', el.orientation],
        ['showLabels', el.showLabels],
      ],
      el.preservadoDoPlot,
    );
    if (!el.seriesColors?.length && !temFilhosGuardados(el.preservadoDoPlot)) {
      w.line(`<plot${attrs(plot)}/>`);
    } else {
      w.block(`<plot${attrs(plot)}>`, '</plot>', () => {
        for (const cor of el.seriesColors ?? []) w.line(`<seriesColor${attrs([['order', cor.order], ['color', cor.color]])}/>`);
        writeGuardados(w, el.preservadoDoPlot);
      });
    }
    writeFimDoElemento(w, el);
  });
}

/** Colunas simples e grupos (merge de cabeçalho), recursivo — dialeto 7. */
function writeColunas(w: Writer, colunas: ColunaDeTabela[]): void {
  for (const col of colunas) {
    if (eGrupoDeColunas(col)) {
      const grupo = comGuardados([['kind', 'group'], ['width', col.width]], col.preservado);
      w.block(`<column${attrs(grupo)}>`, '</column>', () => {
        writeTableCell(w, 'columnHeader', col.header);
        writeColunas(w, col.columns);
        writeGuardados(w, col.preservado);
      });
      continue;
    }
    const simples = comGuardados([['kind', 'single'], ['width', col.width]], col.preservado);
    w.block(`<column${attrs(simples)}>`, '</column>', () => {
      if (col.header) writeTableCell(w, 'columnHeader', col.header);
      writeTableCell(w, 'detailCell', col.detail);
      if (col.footer) writeTableCell(w, 'columnFooter', col.footer);
      writeGuardados(w, col.preservado);
    });
  }
}

function writeSubreport(w: Writer, el: SubreportElement): void {
  w.block(`<element${elementOpenAttrs(el, 'subreport')}>`, '</element>', () => {
    if (el.dataSourceExpression !== undefined) {
      w.line(`<dataSourceExpression>${cdata(el.dataSourceExpression)}</dataSourceExpression>`);
    }
    w.line(`<expression>${cdata(el.templateExpression)}</expression>`);
    for (const p of el.parameters) {
      w.block(`<parameter${attrs([['name', p.name]])}>`, '</parameter>', () => {
        w.line(`<expression>${cdata(p.expression)}</expression>`);
      });
    }
    // REP-15: como o JRXmlWriter da 7.1.1 (toVariable, calculation, subreportVariable).
    for (const r of el.returnValues ?? []) {
      w.line(`<returnValue${attrs([
        ['toVariable', r.toVariable],
        ['calculation', r.calculation],
        ['subreportVariable', r.subreportVariable],
      ])}/>`);
    }
    writeFimDoElemento(w, el);
  });
}

function writeFrame(w: Writer, el: FrameElement): void {
  w.block(`<element${elementOpenAttrs(el, 'frame')}>`, '</element>', () => {
    for (const inner of el.elements) writeElement(w, inner);
    writeFimDoElemento(w, el);
  });
}

function writeElement(w: Writer, el: Element): void {
  switch (el.kind) {
    case 'staticText':
      w.block(`<element${elementOpenAttrs(el, 'staticText', [['markup', el.markup]])}>`, '</element>', () => {
        writeParagrafo(w, el.paragraph);
        w.line(`<text>${cdata(el.text)}</text>`);
        writeFimDoElemento(w, el);
      });
      return;
    case 'textField':
      writeTextField(w, el);
      return;
    case 'line':
      writeShape(w, el, 'line', [['direction', el.direction]], el.pen);
      return;
    case 'rectangle':
      writeShape(w, el, 'rectangle', [['radius', el.radius]], el.pen);
      return;
    case 'ellipse':
      writeShape(w, el, 'ellipse', [], el.pen);
      return;
    case 'break':
      writeShape(w, el, 'break', [['type', el.breakType]], undefined);
      return;
    case 'image':
      writeImage(w, el);
      return;
    case 'barcode':
      writeBarcode(w, el);
      return;
    case 'table':
      writeTable(w, el);
      return;
    case 'chart':
      writeGrafico(w, el);
      return;
    case 'crosstab':
      writeCrosstab(w, el);
      return;
    case 'list':
      writeList(w, el);
      return;
    case 'subreport':
      writeSubreport(w, el);
      return;
    case 'frame':
      writeFrame(w, el);
      return;
  }
  // O switch acima é exaustivo para o tipo Element; dados de RUNTIME fora do
  // modelo (ex.: estado corrompido vindo da UI) não podem sumir em silêncio.
  throw new Error(
    `elemento com kind desconhecido não pode ser serializado: ${JSON.stringify((el as { kind?: unknown }).kind)}`,
  );
}

function writeShape(
  w: Writer,
  el: Element,
  kind: string,
  extra: Array<[string, string | number | boolean | undefined]>,
  pen: Pen | undefined,
): void {
  const open = `<element${elementOpenAttrs(el, kind, extra)}`;
  if (!pen && el.printWhenExpression === undefined && !temFilhosGuardados(el.preservado)) {
    w.line(`${open}/>`);
    return;
  }
  w.block(`${open}>`, '</element>', () => {
    writePen(w, pen);
    writeFimDoElemento(w, el);
  });
}

// ---------------------------------------------------------------------------
// Bandas, seções e grupos

/**
 * Emite uma banda usando `tag` como nome do elemento. No dialeto 7, seções de
 * banda única (`<title>`, `<summary>`, ...) SÃO a banda — height/splitType
 * ficam direto na tag da seção (verificado pelo harness: JRDesignBand não
 * aceita `<band>` aninhado nessas posições). Apenas `<detail>` e
 * `groupHeader/groupFooter` envelopam `<band>`.
 */
function writeBandAs(w: Writer, tag: string, band: Band): void {
  const open = `<${tag}${attrs(
    comGuardados(
      [
        ['height', band.height],
        ['splitType', band.splitType === 'Stretch' ? undefined : band.splitType],
      ],
      band.preservado,
    ),
  )}`;
  if (band.elements.length === 0 && band.printWhenExpression === undefined && !temFilhosGuardados(band.preservado)) {
    w.line(`${open}/>`);
    return;
  }
  w.block(`${open}>`, `</${tag}>`, () => {
    if (band.printWhenExpression !== undefined) {
      w.line(`<printWhenExpression>${cdata(band.printWhenExpression)}</printWhenExpression>`);
    }
    for (const el of band.elements) writeElement(w, el);
    writeGuardados(w, band.preservado);
  });
}

function writeBandSection(w: Writer, tag: string, band: Band | undefined): void {
  if (!band) return;
  writeBandAs(w, tag, band);
}

function writeGroup(w: Writer, group: Group): void {
  const open = `<group${attrs(
    comGuardados(
      [
        ['name', group.name],
        ['startNewColumn', group.startNewColumn],
        ['startNewPage', group.startNewPage],
        ['resetPageNumber', group.resetPageNumber],
        ['reprintHeaderOnEachPage', group.reprintHeaderOnEachPage],
        ['minHeightToStartNewPage', group.minHeightToStartNewPage],
        ['footerPosition', group.footerPosition],
        ['keepTogether', group.keepTogether],
      ],
      group.preservado,
    ),
  )}>`;
  w.block(open, '</group>', () => {
    w.line(`<expression>${cdata(group.expression)}</expression>`);
    const { header, footer } = group;
    if (header) {
      w.block('<groupHeader>', '</groupHeader>', () => writeBandAs(w, 'band', header));
    }
    if (footer) {
      w.block('<groupFooter>', '</groupFooter>', () => writeBandAs(w, 'band', footer));
    }
    writeGuardados(w, group.preservado);
  });
}

// ---------------------------------------------------------------------------
// Raiz

/**
 * Serializa um `ReportTemplate` em JRXML 7 (RFC-001 §4).
 * Determinístico: mesmo modelo → mesmo XML, byte a byte.
 */
export function serializeJrxml(t: ReportTemplate): string {
  const w = new Writer();
  const pf = t.pageFormat;

  const rootOpen = `<jasperReport${attrs(
    comGuardados(
      [
    ['name', t.name],
    // JR 7.1: a Library emite dpi logo depois de name.
    ['dpi', pf.dpi],
    ['columnCount', pf.columnCount === 1 ? undefined : pf.columnCount],
    ['pageWidth', pf.pageWidth],
    ['pageHeight', pf.pageHeight],
    ['orientation', pf.orientation === 'Portrait' ? undefined : pf.orientation],
    ['columnWidth', pf.columnWidth],
    ['columnSpacing', pf.columnSpacing === 0 ? undefined : pf.columnSpacing],
    ['printOrder', pf.printOrder === 'Horizontal' ? 'Horizontal' : undefined],
    // Ausente e com banda noData declarada, o engine só a imprime com este modo.
    ['whenNoDataType', pf.whenNoDataType ?? (t.bands.noData ? 'NoDataSection' : undefined)],
    ['leftMargin', pf.leftMargin],
    ['rightMargin', pf.rightMargin],
    ['topMargin', pf.topMargin],
    ['bottomMargin', pf.bottomMargin],
    ['ignorePagination', pf.ignorePagination],
    ['titleNewPage', pf.titleNewPage],
    ['summaryNewPage', pf.summaryNewPage],
    ['summaryWithPageHeaderAndFooter', pf.summaryWithPageHeaderAndFooter],
    ['floatColumnFooter', pf.floatColumnFooter],
      ],
      t.preservado,
    ),
  )}>`;

  w.block(rootOpen, '</jasperReport>', () => {
    for (const [name, value] of Object.entries(t.properties)) {
      w.line(`<property${attrs([['name', name], ['value', value]])}/>`);
    }
    for (const style of t.styles) writeStyle(w, style);
    writeContract(w, t.dataContract, t.properties[PROPRIEDADE_DATASOURCE]);
    for (const group of t.bands.groups) writeGroup(w, group);
    writeBandSection(w, 'background', t.bands.background);
    writeBandSection(w, 'title', t.bands.title);
    writeBandSection(w, 'pageHeader', t.bands.pageHeader);
    writeBandSection(w, 'columnHeader', t.bands.columnHeader);
    if (t.bands.detail.length > 0) {
      w.block('<detail>', '</detail>', () => {
        for (const band of t.bands.detail) writeBandAs(w, 'band', band);
      });
    }
    writeBandSection(w, 'columnFooter', t.bands.columnFooter);
    writeBandSection(w, 'pageFooter', t.bands.pageFooter);
    writeBandSection(w, 'summary', t.bands.summary);
    writeBandSection(w, 'noData', t.bands.noData);
    writeGuardados(w, t.preservado);
  });

  return `<?xml version="1.0" encoding="UTF-8"?>\n${w.toString()}`;
}
