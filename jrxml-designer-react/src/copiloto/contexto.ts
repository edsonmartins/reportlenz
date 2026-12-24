/**
 * Contexto do relatório aberto para o copiloto (ADR-029 D6, REP-28;
 * copiloto-no-editor/4.3).
 *
 * Um resumo em texto, compacto e só de ESTRUTURA: página, estilos, contrato
 * (nomes e tipos), grupos, bandas com seus elementos (caminho, kind, posição,
 * expressões e propriedades definidas), a seleção e os problemas de
 * validação. Nunca vão payloads, dados de exemplo nem o PDF do preview
 * (ADR-014 §3) — o designer nem os passa para esta função.
 *
 * Os caminhos são os mesmos que as ferramentas aceitam ("detail[0]/2").
 * Filhos de frame e células de tabela aparecem indentados, sem caminho
 * próprio: mudam pela propriedade do pai.
 *
 * Acima do teto, as bandas fora da seleção viram uma linha de contagem; se
 * ainda não couber, o texto é cortado no teto com um aviso. O servidor cerca
 * o resultado com um nonce (CercaDeConteudo) — o texto de um staticText chega
 * ao modelo como dado, não como instrução.
 */
import type {
  Band,
  ColunaDeTabela,
  Element,
  FieldDecl,
  ParseError,
  ReportTemplate,
} from '@archbase/reportlenz-jrxml-core';
import { eGrupoDeColunas } from '@archbase/reportlenz-jrxml-core';
import type { CaminhoDeBanda, CaminhoDeElemento, SecaoUnica } from '../store/documentoStore';
import { chaveDeBanda, chaveDoCaminho } from '../store/documentoStore';

/** Teto padrão do resumo, em caracteres (~6k tokens). */
export const TETO_DO_CONTEXTO = 24_000;
const MAX_TEXTO = 120;
const MAX_PROBLEMAS = 30;

export interface OpcoesDoContexto {
  selecao?: CaminhoDeElemento[];
  problemas?: ParseError[];
  teto?: number;
  /**
   * Documento no início do turno da IA. Com ele, o que o turno criou ou alterou sai marcado
   * `[seu, neste turno]`: sem a marca, modelos tomavam as próprias inserções por elementos que
   * já existiam (teste ao vivo, REP-29). Usa identidade de objeto: as mutações do store só trocam
   * o que mudou.
   */
  antesDoTurno?: ReportTemplate;
}

export interface Contexto {
  texto: string;
  /** Bandas que viraram só contagem por causa do teto. */
  bandasResumidas: string[];
  /** O texto foi cortado no teto (mesmo com as bandas resumidas). */
  cortado: boolean;
}

// ---------------------------------------------------------------- formatação

function curto(v: string): string {
  const uma = v.replace(/\s+/g, ' ').trim();
  return JSON.stringify(uma.length > MAX_TEXTO ? `${uma.slice(0, MAX_TEXTO)}…` : uma);
}

function valor(v: unknown): string {
  if (typeof v === 'string') return curto(v);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v);
}

/** Propriedades simples do objeto, como `k=v`, menos as excluídas. */
function propriedades(obj: object, excluir: readonly string[]): string[] {
  return Object.entries(obj)
    .filter(([k, v]) => !excluir.includes(k) && v !== undefined && (typeof v !== 'object' || v === null))
    .map(([k, v]) => `${k}=${valor(v)}`);
}

function objetoCurto(nome: string, obj: object | undefined): string[] {
  if (!obj || Object.keys(obj).length === 0) return [];
  return [`${nome}{${Object.entries(obj).map(([k, v]) => `${k}=${valor(v)}`).join(', ')}}`];
}

function linhaDoElemento(el: Element): string {
  const { x, y, width, height } = el.bounds;
  const partes = [el.kind, `[${x},${y} ${width}×${height}]`];
  partes.push(...propriedades(el, ['kind']));
  partes.push(...objetoCurto('style', el.style));
  if ('pen' in el) partes.push(...objetoCurto('pen', el.pen));
  if ('box' in el && el.box) partes.push(`box=${JSON.stringify(el.box)}`);
  if (el.kind === 'subreport' && el.parameters.length > 0) {
    partes.push(`parametros{${el.parameters.map((p) => `${p.name}=${curto(p.expression)}`).join(', ')}}`);
  }
  if (el.kind === 'table') partes.push(`colunas=${el.columns.length}`);
  if (el.kind === 'frame') partes.push(`filhos=${el.elements.length}`);
  if (el.kind === 'list') partes.push(`filhos=${el.elements.length}`);
  if (el.kind === 'chart') {
    // REP-19: as séries e as cores são objetos; sem elas o modelo não sabe o que o gráfico mostra.
    el.series.forEach((s, i) => {
      const visivel: Record<string, unknown> = { ...s };
      delete visivel.preservado;
      partes.push(...objetoCurto(`serie${i}`, visivel));
    });
    if (el.seriesColors?.length) partes.push(`cores=${el.seriesColors.map((c) => `${c.order}:${c.color}`).join(',')}`);
  }
  if (el.kind === 'crosstab') {
    // REP-20: grupos, medidas e células são listas de objetos; o resumo diz o que a grade cruza.
    const grupo = (g: { name: string; bucketExpression: string; totalPosition?: string }) =>
      `${g.name}=${curto(g.bucketExpression)}${(g.totalPosition ?? 'None') !== 'None' ? '+total' : ''}`;
    partes.push(`linhas{${el.rowGroups.map(grupo).join(', ')}}`, `colunas{${el.columnGroups.map(grupo).join(', ')}}`);
    partes.push(`medidas{${el.measures.map((m) => `${m.name}=${m.calculation ?? 'Nothing'}(${curto(m.valueExpression)})`).join(', ')}}`);
    partes.push(`celulas=${el.cells.length}`);
  }
  return partes.join(' ');
}

function linhasDaColuna(col: ColunaDeTabela, recuo: string, indice: string): string[] {
  if (eGrupoDeColunas(col)) {
    const titulo = col.header?.elements.map((e) => (e.kind === 'staticText' ? curto(e.text) : e.kind)).join(' ') ?? '';
    return [
      `${recuo}coluna ${indice} grupo largura=${col.width}${titulo ? ` cabeçalho ${titulo}` : ''}`,
      ...col.columns.flatMap((c, i) => linhasDaColuna(c, `${recuo}  `, `${indice}.${i}`)),
    ];
  }
  const celula = (nome: string, b: { elements: Element[] } | undefined) =>
    b && b.elements.length > 0 ? ` ${nome}: ${b.elements.map((e) => linhaDoElemento(e)).join(' | ')}` : '';
  return [`${recuo}coluna ${indice} largura=${col.width}${celula('cabeçalho', col.header)}${celula('detalhe', col.detail)}${celula('rodapé', col.footer)}`];
}

function linhasDoElemento(el: Element, rotulo: string, recuo: string): string[] {
  const linhas = [`${recuo}${rotulo} ${linhaDoElemento(el)}`];
  if (el.kind === 'frame' || el.kind === 'list') {
    el.elements.forEach((filho, i) => linhas.push(...linhasDoElemento(filho, `filho ${i}`, `${recuo}    `)));
  }
  if (el.kind === 'table') {
    el.columns.forEach((c, i) => linhas.push(...linhasDaColuna(c, `${recuo}    `, String(i))));
  }
  return linhas;
}

function contagem(banda: Band): string {
  const porKind = new Map<string, number>();
  for (const el of banda.elements) porKind.set(el.kind, (porKind.get(el.kind) ?? 0) + 1);
  const lista = [...porKind].map(([k, n]) => (n > 1 ? `${k}×${n}` : k)).join(', ');
  return `${banda.elements.length} elemento${banda.elements.length === 1 ? '' : 's'}${lista ? ` (${lista})` : ''}`;
}

function cabecalhoDaBanda(chave: string, banda: Band): string {
  const extras = [`h=${banda.height}`];
  if (banda.splitType !== 'Stretch') extras.push(`splitType=${banda.splitType}`);
  if (banda.printWhenExpression) extras.push(`printWhen=${curto(banda.printWhenExpression)}`);
  return `  ${chave} ${extras.join(' ')}`;
}

function campo(f: FieldDecl): string {
  const extras = [f.required ? 'obrigatório' : '', f.description ? curto(f.description) : ''].filter(Boolean).join(' ');
  const itens = f.type === 'collection' ? `[${(f.itemFields ?? []).map(campo).join('; ')}]` : '';
  return `${f.name}:${f.type}${itens}${extras ? ` ${extras}` : ''}`;
}

// ---------------------------------------------------------------- montagem

const ORDEM: readonly SecaoUnica[] = ['background', 'title', 'pageHeader', 'columnHeader'];
const ORDEM_FIM: readonly SecaoUnica[] = ['columnFooter', 'pageFooter', 'summary', 'noData'];

/** Bandas na ordem de impressão, com o caminho que as ferramentas aceitam. */
export function bandasEmOrdem(template: ReportTemplate): Array<{ caminho: CaminhoDeBanda; banda: Band }> {
  type Item = { caminho: CaminhoDeBanda; banda: Band | undefined };
  const secao = (s: SecaoUnica): Item => ({ caminho: { tipo: 'secao', secao: s }, banda: template.bands[s] });
  const grupo = (g: ReportTemplate['bands']['groups'][number], parte: 'header' | 'footer'): Item => ({
    caminho: { tipo: 'grupo', nome: g.name, parte },
    banda: g[parte],
  });
  const lista: Item[] = [
    ...ORDEM.map(secao),
    ...template.bands.groups.map((g) => grupo(g, 'header')),
    ...template.bands.detail.map((banda, indice): Item => ({ caminho: { tipo: 'detail', indice }, banda })),
    ...[...template.bands.groups].reverse().map((g) => grupo(g, 'footer')),
    ...ORDEM_FIM.map(secao),
  ];
  return lista.filter((b): b is { caminho: CaminhoDeBanda; banda: Band } => b.banda !== undefined);
}

/** Objetos do documento (elementos, declarações, estilos, grupos), para comparar por identidade. */
function objetosDe(t: ReportTemplate): Set<object> {
  const s = new Set<object>();
  for (const { banda } of bandasEmOrdem(t)) banda.elements.forEach((e) => s.add(e));
  const c = t.dataContract;
  [...c.fields, ...c.fields.flatMap((f) => f.itemFields ?? []), ...c.parameters, ...c.variables, ...t.styles, ...t.bands.groups].forEach((o) => s.add(o));
  return s;
}

export const MARCA_DO_TURNO = ' [seu, neste turno]';

function montar(template: ReportTemplate, opcoes: OpcoesDoContexto, resumir: (chave: string) => boolean): string {
  const antes = opcoes.antesDoTurno ? objetosDe(opcoes.antesDoTurno) : null;
  const marca = (o: object): string => (antes && !antes.has(o) ? MARCA_DO_TURNO : '');
  const p = template.pageFormat;
  const linhas: string[] = [];
  linhas.push(`RELATÓRIO ${template.name} — estado ATUAL (já inclui o que as ferramentas aplicaram neste turno)`);
  linhas.push(
    `PÁGINA ${p.pageWidth}×${p.pageHeight} ${p.orientation === 'Landscape' ? 'paisagem' : 'retrato'}; margens esq=${p.leftMargin} dir=${p.rightMargin} topo=${p.topMargin} base=${p.bottomMargin}; ` +
      `colunas ${p.columnCount}×${p.columnWidth} espaço=${p.columnSpacing}${p.printOrder ? ` ordem=${p.printOrder}` : ''}${p.dpi ? `; dpi=${p.dpi}` : ''}`,
  );
  const props = Object.entries(template.properties);
  if (props.length > 0) linhas.push(`PROPRIEDADES ${props.map(([k, v]) => `${k}=${curto(v)}`).join('; ')}`);

  linhas.push(`ESTILOS ${template.styles.length === 0 ? '(nenhum)' : ''}`.trimEnd());
  for (const s of template.styles) {
    const extras = propriedades(s, ['name']);
    const cond = s.conditionalStyles?.length ? [`condicionais=${s.conditionalStyles.map((c) => curto(c.conditionExpression)).join(', ')}`] : [];
    linhas.push(`  ${s.name}${extras.length + cond.length ? ` ${[...extras, ...cond].join(' ')}` : ''}${marca(s)}`);
  }

  const c = template.dataContract;
  linhas.push('CONTRATO');
  linhas.push(`  fields: ${c.fields.map((f) => campo(f) + marca(f)).join('; ') || '(nenhum)'}`);
  linhas.push(`  parameters: ${c.parameters.map((x) => `${x.name}:${x.type}${x.required ? ' obrigatório' : ''}${x.defaultValueExpression ? ` padrão=${curto(x.defaultValueExpression)}` : ''}${marca(x)}`).join('; ') || '(nenhum)'}`);
  linhas.push(`  variables: ${c.variables.map((v) => `${v.name}:${v.type} ${v.calculation}${v.expression ? ` de ${curto(v.expression)}` : ''}${v.resetType ? ` zera=${v.resetType}${v.resetGroup ? `:${v.resetGroup}` : ''}` : ''}${marca(v)}`).join('; ') || '(nenhuma)'}`);

  if (template.bands.groups.length > 0) {
    linhas.push('GRUPOS');
    for (const g of template.bands.groups) {
      const partes = [g.header ? 'cabeçalho' : '', g.footer ? 'rodapé' : '', g.startNewPage ? 'página nova' : ''].filter(Boolean);
      linhas.push(`  ${g.name} quebra ${curto(g.expression)}${partes.length ? ` (${partes.join(', ')})` : ''}${marca(g)}`);
    }
  }

  linhas.push('BANDAS (caminho do elemento = "<banda>/<índice>")');
  for (const { caminho, banda } of bandasEmOrdem(template)) {
    const chave = chaveDeBanda(caminho);
    if (resumir(chave)) {
      linhas.push(`${cabecalhoDaBanda(chave, banda)}: ${contagem(banda)} — detalhes omitidos (fora da seleção)`);
      continue;
    }
    linhas.push(`${cabecalhoDaBanda(chave, banda)}${banda.elements.length === 0 ? ' (vazia)' : ''}`);
    banda.elements.forEach((el, indice) => {
      const [primeira = '', ...resto] = linhasDoElemento(el, chaveDoCaminho({ banda: caminho, indice }), '    ');
      linhas.push(primeira + marca(el), ...resto);
    });
  }

  const selecao = opcoes.selecao ?? [];
  linhas.push(`SELEÇÃO ${selecao.length === 0 ? '(nada selecionado)' : selecao.map(chaveDoCaminho).join(', ')}`);

  const problemas = opcoes.problemas ?? [];
  linhas.push(`PROBLEMAS ${problemas.length === 0 ? '(nenhum)' : `(${problemas.length})`}`);
  for (const pr of problemas.slice(0, MAX_PROBLEMAS)) linhas.push(`  ${pr.code}${pr.path ? ` em ${pr.path}` : ''}: ${curto(pr.message)}`);
  if (problemas.length > MAX_PROBLEMAS) linhas.push(`  … e mais ${problemas.length - MAX_PROBLEMAS}`);
  return linhas.join('\n');
}

/** Monta o contexto do relatório aberto para o copiloto, dentro do teto. */
export function contextoDoRelatorio(template: ReportTemplate, opcoes: OpcoesDoContexto = {}): Contexto {
  const teto = opcoes.teto ?? TETO_DO_CONTEXTO;
  const completo = montar(template, opcoes, () => false);
  if (completo.length <= teto) return { texto: completo, bandasResumidas: [], cortado: false };

  const selecionadas = new Set((opcoes.selecao ?? []).map((s) => chaveDeBanda(s.banda)));
  const resumidas = bandasEmOrdem(template).map((b) => chaveDeBanda(b.caminho)).filter((k) => !selecionadas.has(k));
  const reduzido = montar(template, opcoes, (k) => !selecionadas.has(k));
  if (reduzido.length <= teto) return { texto: reduzido, bandasResumidas: resumidas, cortado: false };

  const aviso = '\n… (contexto cortado no teto de tamanho; peça ao usuário para selecionar a parte a mudar)';
  return { texto: reduzido.slice(0, Math.max(0, teto - aviso.length)) + aviso, bandasResumidas: resumidas, cortado: true };
}
