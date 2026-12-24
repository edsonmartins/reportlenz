/**
 * Mutações do documento (tarefa phase-2/2.2 em diante): funções puras
 * `ReportTemplate → ReportTemplate` para usar com `mutarTemplate` — cada uma
 * passa automaticamente pela validação contínua (1.2).
 */
import type {
  Band,
  Bounds,
  ColunaDeTabela,
  ConditionalStyle,
  DataContract,
  Element,
  EvaluationTime,
  FieldDecl,
  CalculoDaMedida,
  CelulaDaCrosstab,
  ChartElement,
  ChartType,
  ConteudoDaCrosstab,
  CrosstabElement,
  GrupoDaCrosstab,
  Group,
  Link,
  Markup,
  PageFormat,
  Paragraph,
  PositionType,
  Preservado,
  SerieDeGrafico,
  ReportTemplate,
  Style,
  StretchType,
  StyleProps,
  SubreportReturnValue,
  TableColumn,
  TableElement,
} from '@archbase/reportlenz-jrxml-core';
import {
  GRAFICOS_COM_ROTULOS,
  MAXIMO_DE_GRUPOS_DA_CROSSTAB,
  PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA,
  eGrupoDeColunas,
  javaClassFromScalarType,
} from '@archbase/reportlenz-jrxml-core';
import type { BlocoReutilizavel } from '../blocos/biblioteca';
import { mesclarMiniContrato, reescreverElemento } from '../blocos/mesclarContrato';
import { alturaMinimaDaBanda, chaveDaBanda } from '../canvas/bandas';
import type { CaminhoDeBanda, CaminhoDeElemento } from './documentoStore';

/** Aplica `atualizar` à banda no caminho, imutavelmente. */
export function comBanda(
  template: ReportTemplate,
  caminho: CaminhoDeBanda,
  atualizar: (banda: Band) => Band,
): ReportTemplate {
  const bands = template.bands;
  switch (caminho.tipo) {
    case 'secao': {
      const banda = bands[caminho.secao];
      if (!banda) return template;
      return { ...template, bands: { ...bands, [caminho.secao]: atualizar(banda) } };
    }
    case 'detail': {
      const banda = bands.detail[caminho.indice];
      if (!banda) return template;
      const detail = bands.detail.slice();
      detail[caminho.indice] = atualizar(banda);
      return { ...template, bands: { ...bands, detail } };
    }
    case 'grupo': {
      const groups = bands.groups.map((g) => {
        if (g.name !== caminho.nome) return g;
        const banda = caminho.parte === 'header' ? g.header : g.footer;
        if (!banda) return g;
        return { ...g, [caminho.parte]: atualizar(banda) };
      });
      return { ...template, bands: { ...bands, groups } };
    }
  }
}

/**
 * Resize de altura de banda (2.2). A altura nunca fica menor que o rodapé do
 * elemento mais baixo — o engine recusa elemento vazando da banda.
 */
export function redimensionarBanda(caminho: CaminhoDeBanda, novaAlturaPt: number) {
  return (template: ReportTemplate): ReportTemplate =>
    comBanda(template, caminho, (banda) => ({
      ...banda,
      height: Math.round(Math.max(alturaMinimaDaBanda(banda), novaAlturaPt)),
    }));
}

/** Aplica `atualizar` ao elemento no caminho, imutavelmente (tarefa 2.3). */
export function comElemento(
  template: ReportTemplate,
  caminho: CaminhoDeElemento,
  atualizar: (elemento: Element) => Element,
): ReportTemplate {
  return comBanda(template, caminho.banda, (banda) => {
    const elemento = banda.elements[caminho.indice];
    if (!elemento) return banda;
    const elements = banda.elements.slice();
    elements[caminho.indice] = atualizar(elemento);
    return { ...banda, elements };
  });
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Prende bounds dentro da banda (largura da coluna × altura da banda; mínimo 1pt). */
function clampNaBanda(bounds: Bounds, banda: Band, larguraBandaPt: number): Bounds {
  const width = clamp(Math.round(bounds.width), 1, larguraBandaPt);
  const height = clamp(Math.round(bounds.height), 1, Math.max(1, banda.height));
  return {
    width,
    height,
    x: clamp(Math.round(bounds.x), 0, Math.max(0, larguraBandaPt - width)),
    y: clamp(Math.round(bounds.y), 0, Math.max(0, banda.height - height)),
  };
}

/**
 * Move/redimensiona um elemento (2.3), CLAMPEADO dentro da banda: o engine
 * recusa elemento fora dos limites (largura da coluna × altura da banda).
 */
export function atualizarBoundsDoElemento(caminho: CaminhoDeElemento, bounds: Bounds) {
  return (template: ReportTemplate): ReportTemplate => {
    const larguraBanda = template.pageFormat.columnWidth;
    return comBanda(template, caminho.banda, (banda) => {
      const elemento = banda.elements[caminho.indice];
      if (!elemento) return banda;
      const elements = banda.elements.slice();
      elements[caminho.indice] = { ...elemento, bounds: clampNaBanda(bounds, banda, larguraBanda) };
      return { ...banda, elements };
    });
  };
}

/**
 * Mutação do contrato de dados (DataContractPanel, bloco 4). O contrato é a
 * ÚNICA fonte de dados do template (ADR-003) — não existe, por construção,
 * mutação que anexe query/conexão.
 */
export function comContrato(template: ReportTemplate, atualizar: (contrato: DataContract) => DataContract): ReportTemplate {
  return { ...template, dataContract: atualizar(template.dataContract) };
}

/**
 * Sobrescrita local de estilo (painel de propriedades, 3.2): `undefined`
 * REMOVE a sobrescrita (volta a herdar); style vazio some do elemento.
 */
export function definirEstiloDoElemento<K extends keyof StyleProps>(
  caminho: CaminhoDeElemento,
  prop: K,
  valor: StyleProps[K] | undefined,
) {
  return (template: ReportTemplate): ReportTemplate =>
    comElemento(template, caminho, (el) => {
      const style: StyleProps = { ...el.style };
      if (valor === undefined) {
        delete style[prop];
      } else {
        style[prop] = valor;
      }
      if (Object.keys(style).length === 0) {
        const copia = { ...el };
        delete copia.style;
        return copia;
      }
      return { ...el, style };
    });
}

/** Agrupa caminhos por banda (para comandos multi-elemento). */
function agruparPorBanda(caminhos: CaminhoDeElemento[]): Array<{ banda: CaminhoDeBanda; indices: number[] }> {
  const grupos = new Map<string, { banda: CaminhoDeBanda; indices: number[] }>();
  for (const c of caminhos) {
    const chave = chaveDaBanda(c.banda);
    const grupo = grupos.get(chave) ?? { banda: c.banda, indices: [] };
    grupo.indices.push(c.indice);
    grupos.set(chave, grupo);
  }
  return [...grupos.values()];
}

/** Nudge por teclado (2.6): desloca a seleção em pt, com clamp por banda. */
export function nudgeElementos(caminhos: CaminhoDeElemento[], dxPt: number, dyPt: number) {
  return (template: ReportTemplate): ReportTemplate => {
    let atual = template;
    for (const grupo of agruparPorBanda(caminhos)) {
      atual = comBanda(atual, grupo.banda, (banda) => {
        const elements = banda.elements.slice();
        for (const i of grupo.indices) {
          const el = elements[i];
          if (!el) continue;
          elements[i] = {
            ...el,
            bounds: clampNaBanda(
              { ...el.bounds, x: el.bounds.x + dxPt, y: el.bounds.y + dyPt },
              banda,
              atual.pageFormat.columnWidth,
            ),
          };
        }
        return { ...banda, elements };
      });
    }
    return atual;
  };
}

/** Delete (2.6): remove os elementos selecionados. */
export function removerElementos(caminhos: CaminhoDeElemento[]) {
  return (template: ReportTemplate): ReportTemplate => {
    let atual = template;
    for (const grupo of agruparPorBanda(caminhos)) {
      const indices = new Set(grupo.indices);
      atual = comBanda(atual, grupo.banda, (banda) => ({
        ...banda,
        elements: banda.elements.filter((_, i) => !indices.has(i)),
      }));
    }
    return atual;
  };
}

/**
 * A cópia não herda o `uuid` guardado do original (REP-10), nem o dos filhos: o Studio dá um novo a
 * cada elemento colado, e a Library gera um para quem vem sem. Muta o clone recebido.
 */
function semUuidGuardado<T>(clone: T): T {
  const visitar = (valor: unknown): void => {
    if (Array.isArray(valor)) {
      valor.forEach(visitar);
      return;
    }
    if (typeof valor !== 'object' || valor === null) return;
    const obj = valor as Record<string, unknown>;
    for (const chave of ['preservado', 'preservadoDoComponente']) {
      const p = obj[chave] as Preservado | undefined;
      if (!p?.atributos || !('uuid' in p.atributos)) continue;
      delete p.atributos.uuid;
      if (Object.keys(p.atributos).length === 0) delete p.atributos;
      if (Object.keys(p).length === 0) delete obj[chave];
    }
    Object.values(obj).forEach(visitar);
  };
  visitar(clone);
  return clone;
}

/**
 * Paste (2.6): insere cópias na banda de ORIGEM com deslocamento, e devolve a
 * nova seleção (os elementos colados, no fim = na frente da pintura).
 */
export function colarElementos(
  template: ReportTemplate,
  banda: CaminhoDeBanda,
  elementos: Element[],
  deslocamentoPt: number,
): { template: ReportTemplate; selecao: CaminhoDeElemento[] } {
  let selecao: CaminhoDeElemento[] = [];
  const novoTemplate = comBanda(template, banda, (b) => {
    const copias = elementos.map((el) => ({
      ...semUuidGuardado(structuredClone(el)),
      bounds: clampNaBanda(
        { ...el.bounds, x: el.bounds.x + deslocamentoPt, y: el.bounds.y + deslocamentoPt },
        b,
        template.pageFormat.columnWidth,
      ),
    }));
    selecao = copias.map((_, k) => ({ banda, indice: b.elements.length + k }));
    return { ...b, elements: [...b.elements, ...copias] };
  });
  return { template: novoTemplate, selecao };
}

// ---------------------------------------------------------------------------
// Comandos de multi-seleção (tarefa 2.5): alinhar, distribuir, z-order.
// Todos operam apenas quando a seleção está NUMA MESMA banda (coordenadas
// são relativas à banda — alinhar entre bandas não tem significado).

/** Banda comum a todos os caminhos, ou null. */
export function bandaComum(caminhos: CaminhoDeElemento[]): CaminhoDeBanda | null {
  const primeira = caminhos[0]?.banda;
  if (!primeira) return null;
  const chave = chaveDaBanda(primeira);
  return caminhos.every((c) => chaveDaBanda(c.banda) === chave) ? primeira : null;
}

export type Alinhamento = 'esquerda' | 'centroH' | 'direita' | 'topo' | 'centroV' | 'base';

/** Alinha a seleção (≥2, mesma banda) à caixa envolvente da própria seleção. */
export function alinharElementos(caminhos: CaminhoDeElemento[], alinhamento: Alinhamento) {
  return (template: ReportTemplate): ReportTemplate => {
    const banda = bandaComum(caminhos);
    if (!banda || caminhos.length < 2) return template;
    const indices = caminhos.map((c) => c.indice);

    return comBanda(template, banda, (b) => {
      const caixas = indices.map((i) => b.elements[i]?.bounds).filter((x): x is Bounds => x !== undefined);
      if (caixas.length < 2) return b;
      const minX = Math.min(...caixas.map((c) => c.x));
      const maxDir = Math.max(...caixas.map((c) => c.x + c.width));
      const minY = Math.min(...caixas.map((c) => c.y));
      const maxBase = Math.max(...caixas.map((c) => c.y + c.height));

      const elements = b.elements.slice();
      for (const i of indices) {
        const el = elements[i];
        if (!el) continue;
        const bo = el.bounds;
        let { x, y } = bo;
        switch (alinhamento) {
          case 'esquerda': x = minX; break;
          case 'direita': x = maxDir - bo.width; break;
          case 'centroH': x = Math.round((minX + maxDir) / 2 - bo.width / 2); break;
          case 'topo': y = minY; break;
          case 'base': y = maxBase - bo.height; break;
          case 'centroV': y = Math.round((minY + maxBase) / 2 - bo.height / 2); break;
        }
        elements[i] = { ...el, bounds: { ...bo, x, y } };
      }
      return { ...b, elements };
    });
  };
}

/** Distribui a seleção (≥3, mesma banda) com espaçamento igual entre os itens. */
export function distribuirElementos(caminhos: CaminhoDeElemento[], eixo: 'horizontal' | 'vertical') {
  return (template: ReportTemplate): ReportTemplate => {
    const banda = bandaComum(caminhos);
    if (!banda || caminhos.length < 3) return template;
    const indices = caminhos.map((c) => c.indice);

    return comBanda(template, banda, (b) => {
      const presentes = indices.filter((i) => b.elements[i] !== undefined);
      if (presentes.length < 3) return b;

      const pos = (bo: Bounds) => (eixo === 'horizontal' ? bo.x : bo.y);
      const tam = (bo: Bounds) => (eixo === 'horizontal' ? bo.width : bo.height);

      const ordenados = presentes
        .map((i) => ({ i, bounds: b.elements[i]!.bounds }))
        .sort((a, z) => pos(a.bounds) - pos(z.bounds));

      const inicio = pos(ordenados[0]!.bounds);
      const fim = Math.max(...ordenados.map((o) => pos(o.bounds) + tam(o.bounds)));
      const somaTamanhos = ordenados.reduce((s, o) => s + tam(o.bounds), 0);
      const vao = (fim - inicio - somaTamanhos) / (ordenados.length - 1);

      const elements = b.elements.slice();
      let cursor = inicio;
      for (const o of ordenados) {
        const el = elements[o.i]!;
        const bo = el.bounds;
        elements[o.i] = {
          ...el,
          bounds: eixo === 'horizontal' ? { ...bo, x: Math.round(cursor) } : { ...bo, y: Math.round(cursor) },
        };
        cursor += tam(bo) + vao;
      }
      return { ...b, elements };
    });
  };
}

// ---------------------------------------------------------------------------
// Página e colunas (Fase 3, bloco 7 — grade de etiquetas A4, ADR-011)

/** Atualiza o PageFormat; `printOrder: undefined` remove (Vertical é o default). */
export function atualizarPagina(patch: Partial<PageFormat>) {
  return (template: ReportTemplate): ReportTemplate => {
    const pageFormat: PageFormat = { ...template.pageFormat, ...patch };
    if (pageFormat.printOrder === undefined || pageFormat.printOrder === 'Vertical') {
      delete pageFormat.printOrder;
    }
    // dpi ausente ou inválido = padrão do engine (72): não vai ao XML.
    if (pageFormat.dpi === undefined || !(pageFormat.dpi > 0)) {
      delete pageFormat.dpi;
    }
    // REP-14: opções desligadas não vão ao XML.
    for (const chave of ['titleNewPage', 'summaryNewPage', 'summaryWithPageHeaderAndFooter', 'floatColumnFooter', 'ignorePagination'] as const) {
      if (!pageFormat[chave]) delete pageFormat[chave];
    }
    if (pageFormat.whenNoDataType === undefined) delete pageFormat.whenNoDataType;
    return { ...template, pageFormat };
  };
}

// ---------------------------------------------------------------------------
// Biblioteca de blocos (Fase 3, bloco 8)

/**
 * Insere um bloco reutilizável (8.1): mescla o mini-contrato ao contrato do
 * template (8.2 — conflitos renomeiam e as expressões do bloco são
 * reescritas), garante a banda de destino (cria se não existir; estica até a
 * altura mínima, nunca encolhe) e cola os elementos, que nascem selecionados.
 */
export function inserirBloco(
  template: ReportTemplate,
  bloco: BlocoReutilizavel,
): { template: ReportTemplate; selecao: CaminhoDeElemento[]; avisos: string[] } {
  const { contrato, renomeios, avisos } = mesclarMiniContrato(template.dataContract, bloco.miniContrato);
  let t: ReportTemplate = {
    ...template,
    dataContract: contrato,
    // Proveniência versionada (phase-4/6.1 — RFC-006 §5): o JRXML publicado
    // registra qual bloco/versão o compôs (property serializada, auditável).
    properties: { ...template.properties, [`reportlenz.bloco.${bloco.id}`]: String(bloco.versao) },
  };

  const caminho: CaminhoDeBanda =
    bloco.destino === 'detail' ? { tipo: 'detail', indice: 0 } : { tipo: 'secao', secao: bloco.destino };
  if (bloco.destino !== 'detail' && !t.bands[bloco.destino]) {
    t = {
      ...t,
      bands: { ...t.bands, [bloco.destino]: { height: bloco.alturaMinimaPt, splitType: 'Stretch', elements: [] } },
    };
  }
  t = comBanda(t, caminho, (banda) => ({ ...banda, height: Math.max(banda.height, bloco.alturaMinimaPt) }));

  const elementos = bloco.elementos.map((el) => reescreverElemento(el, renomeios));
  const resultado = colarElementos(t, caminho, elementos, 0);
  return { ...resultado, avisos };
}

// ---------------------------------------------------------------------------
// Grade multi-registro (ADR-015, change grade-multiregistro-push)

/**
 * Define a fonte de linhas do mestre (3.1): um campo-coleção do contrato
 * (`reportlenz.datasource.campo`) ou registro único (remove a property).
 */
/** Cor de fundo da página (JR 7.1.1, ADR-030): propriedade do relatório; vazio remove. */
export function definirCorDeFundoDaPagina(cor: string | undefined) {
  return (template: ReportTemplate): ReportTemplate => {
    const properties = { ...template.properties };
    if (cor === undefined || cor.trim() === '') {
      delete properties[PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA];
    } else {
      properties[PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA] = cor.trim();
    }
    return { ...template, properties };
  };
}

export function definirFonteDeLinhas(campo: string | undefined) {
  return (template: ReportTemplate): ReportTemplate => {
    const properties = { ...template.properties };
    if (campo === undefined || campo === '') {
      delete properties['reportlenz.datasource.campo'];
    } else {
      properties['reportlenz.datasource.campo'] = campo;
    }
    return { ...template, properties };
  };
}

// ---------------------------------------------------------------------------
// Grupos com subtotais (Fase 3, bloco 5)

const ALTURA_BANDA_DE_GRUPO = 20;

function comGrupos(template: ReportTemplate, atualizar: (grupos: ReportTemplate['bands']['groups']) => ReportTemplate['bands']['groups']): ReportTemplate {
  return { ...template, bands: { ...template.bands, groups: atualizar(template.bands.groups) } };
}

/** 5.1: novo grupo com quebra por expressão (header e footer prontos). */
export function adicionarGrupo(nome: string, expressao: string) {
  return (template: ReportTemplate): ReportTemplate => {
    const limpo = nome.trim();
    if (!limpo || template.bands.groups.some((g) => g.name === limpo)) return template;
    return comGrupos(template, (grupos) => [
      ...grupos,
      {
        name: limpo,
        expression: expressao,
        header: { height: ALTURA_BANDA_DE_GRUPO, splitType: 'Stretch', elements: [] },
        footer: { height: ALTURA_BANDA_DE_GRUPO, splitType: 'Stretch', elements: [] },
      },
    ]);
  };
}

/** Remove o grupo; resetGroup órfão em variáveis vira problema no checker. */
export function removerGrupo(nome: string) {
  return (template: ReportTemplate): ReportTemplate =>
    comGrupos(template, (grupos) => grupos.filter((g) => g.name !== nome));
}

/** Opções do grupo editáveis (REP-14); o valor padrão do engine (false, `Normal`, 0) remove o atributo. */
export type OpcoesDoGrupo = Partial<Omit<Group, 'name' | 'header' | 'footer' | 'preservado'>>;

export function atualizarGrupo(nome: string, patch: OpcoesDoGrupo) {
  return (template: ReportTemplate): ReportTemplate =>
    comGrupos(template, (grupos) =>
      grupos.map((g) => {
        if (g.name !== nome) return g;
        const novo: Group = { ...g, ...patch };
        for (const chave of ['startNewPage', 'startNewColumn', 'resetPageNumber', 'reprintHeaderOnEachPage', 'keepTogether'] as const) {
          if (!novo[chave]) delete novo[chave];
        }
        if (!novo.minHeightToStartNewPage) delete novo.minHeightToStartNewPage;
        if (novo.footerPosition === undefined || novo.footerPosition === 'Normal') delete novo.footerPosition;
        return novo;
      }),
    );
}

/** Liga/desliga as bandas header/footer do grupo. */
export function alternarBandaDoGrupo(nome: string, parte: 'header' | 'footer') {
  return (template: ReportTemplate): ReportTemplate =>
    comGrupos(template, (grupos) =>
      grupos.map((g) => {
        if (g.name !== nome) return g;
        const novo = { ...g };
        if (novo[parte]) {
          delete novo[parte];
        } else {
          novo[parte] = { height: ALTURA_BANDA_DE_GRUPO, splitType: 'Stretch', elements: [] };
        }
        return novo;
      }),
    );
}

/**
 * 5.1 (subtotal): cria a variável `Sum` com reset no grupo e o textField no
 * rodapé do grupo (criando o rodapé se não existir) — subtotais em um passo.
 */
export function adicionarSubtotalAoGrupo(nomeGrupo: string, campo: FieldDecl) {
  return (template: ReportTemplate): ReportTemplate => {
    const grupo = template.bands.groups.find((g) => g.name === nomeGrupo);
    if (!grupo || (campo.type !== 'decimal' && campo.type !== 'integer')) return template;

    const nomeVariavel = `soma_${campo.name}_${nomeGrupo}`.replaceAll('.', '_');
    if (template.dataContract.variables.some((v) => v.name === nomeVariavel)) return template;

    const comVariavel: ReportTemplate = {
      ...template,
      dataContract: {
        ...template.dataContract,
        variables: [
          ...template.dataContract.variables,
          {
            name: nomeVariavel,
            type: campo.type,
            calculation: 'Sum',
            expression: `$F{${campo.name}}`,
            resetType: 'Group',
            resetGroup: nomeGrupo,
          },
        ],
      },
    };

    return comGrupos(comVariavel, (grupos) =>
      grupos.map((g) => {
        if (g.name !== nomeGrupo) return g;
        const footer: Band = g.footer ?? { height: ALTURA_BANDA_DE_GRUPO, splitType: 'Stretch', elements: [] };
        return {
          ...g,
          footer: {
            ...footer,
            elements: [
              ...footer.elements,
              {
                kind: 'textField',
                bounds: { x: 0, y: 2, width: 160, height: 14 },
                expression: `$V{${nomeVariavel}}`,
                pattern: campo.type === 'decimal' ? '#,##0.00' : '#,##0',
                style: { bold: true, hAlign: 'Right' },
              },
            ],
          },
        };
      }),
    );
  };
}

// ---------------------------------------------------------------------------
// Gerenciador de estilos (Fase 3, bloco 4)

function comEstilos(template: ReportTemplate, atualizar: (styles: Style[]) => Style[]): ReportTemplate {
  return { ...template, styles: atualizar(template.styles) };
}

export function adicionarEstilo(nome: string) {
  return (template: ReportTemplate): ReportTemplate => {
    const limpo = nome.trim();
    if (!limpo || template.styles.some((s) => s.name === limpo)) return template;
    return comEstilos(template, (styles) => [...styles, { name: limpo }]);
  };
}

/** Remove o estilo; referências órfãs (styleRef) viram problema no checker. */
export function removerEstilo(nome: string) {
  return (template: ReportTemplate): ReportTemplate =>
    comEstilos(template, (styles) => styles.filter((s) => s.name !== nome));
}

/** Atualiza o estilo; `isDefault: true` é EXCLUSIVO (limpa os demais). */
export function atualizarEstilo(nome: string, patch: Partial<Style>) {
  return (template: ReportTemplate): ReportTemplate =>
    comEstilos(template, (styles) =>
      styles.map((s) => {
        if (s.name !== nome) {
          return patch.isDefault === true && s.isDefault ? limparIsDefault(s) : s;
        }
        const novo: Style = { ...s, ...patch };
        // Campos zerados saem do objeto (herança limpa no serializer).
        for (const chave of Object.keys(patch) as Array<keyof Style>) {
          if (novo[chave] === undefined) delete novo[chave];
        }
        return novo;
      }),
    );
}

function limparIsDefault(s: Style): Style {
  const copia = { ...s };
  delete copia.isDefault;
  return copia;
}

/** Condições do estilo (4.2): destacar linhas quando a expressão for verdadeira. */
export function adicionarCondicaoDeEstilo(nome: string) {
  return (template: ReportTemplate): ReportTemplate =>
    comEstilos(template, (styles) =>
      styles.map((s) =>
        s.name === nome
          ? {
              ...s,
              conditionalStyles: [
                ...(s.conditionalStyles ?? []),
                { conditionExpression: '$V{REPORT_COUNT} % 2 == 0', style: { mode: 'Opaque', backcolor: '#F0F0F0' } },
              ],
            }
          : s,
      ),
    );
}

export function atualizarCondicaoDeEstilo(nome: string, indice: number, patch: Partial<ConditionalStyle>) {
  return (template: ReportTemplate): ReportTemplate =>
    comEstilos(template, (styles) =>
      styles.map((s) => {
        if (s.name !== nome || !s.conditionalStyles?.[indice]) return s;
        const conditionalStyles = s.conditionalStyles.slice();
        conditionalStyles[indice] = { ...conditionalStyles[indice]!, ...patch };
        return { ...s, conditionalStyles };
      }),
    );
}

export function removerCondicaoDeEstilo(nome: string, indice: number) {
  return (template: ReportTemplate): ReportTemplate =>
    comEstilos(template, (styles) =>
      styles.map((s) => {
        if (s.name !== nome || !s.conditionalStyles) return s;
        const conditionalStyles = s.conditionalStyles.filter((_, i) => i !== indice);
        if (conditionalStyles.length === 0) {
          const copia = { ...s };
          delete copia.conditionalStyles;
          return copia;
        }
        return { ...s, conditionalStyles };
      }),
    );
}

// ---------------------------------------------------------------------------
// Editor de tabela (Fase 3, bloco 2)

function comTabela(template: ReportTemplate, caminho: CaminhoDeElemento, atualizar: (t: TableElement) => TableElement): ReportTemplate {
  return comElemento(template, caminho, (el) => (el.kind === 'table' ? atualizar(el) : el));
}

const ALTURA_HEADER = 16;
const ALTURA_DETAIL = 14;
const LARGURA_NOVA_COLUNA = 100;

function larguraDe(col: ColunaDeTabela): number {
  return eGrupoDeColunas(col) ? col.columns.reduce((s, c) => s + larguraDe(c), 0) : col.width;
}

/** Recalcula larguras de grupos (soma das filhas) — invariante do JR. */
function normalizarLarguras(colunas: ColunaDeTabela[]): ColunaDeTabela[] {
  return colunas.map((c) =>
    eGrupoDeColunas(c) ? { ...c, columns: normalizarLarguras(c.columns), width: larguraDe(c) } : c,
  );
}

/** 2.4: nova coluna LIGADA a um campo do item da coleção (header + $F{campo}). */
/** Coluna de tabela para um campo do item: cabeçalho em negrito com o nome e o $F no detail. */
/** Pattern padrão de um campo pelo tipo (decimal em milhar com 2 casas, data em dd/MM/yyyy). */
export function patternDoCampo(campo: FieldDecl): string | undefined {
  return campo.type === 'decimal' ? '#,##0.00' : campo.type === 'date' ? 'dd/MM/yyyy' : undefined;
}

export function colunaDoCampo(campo: FieldDecl): TableColumn {
  const pattern = patternDoCampo(campo);
  return {
    width: LARGURA_NOVA_COLUNA,
    header: {
      height: ALTURA_HEADER,
      elements: [
        { kind: 'staticText', bounds: { x: 0, y: 0, width: LARGURA_NOVA_COLUNA, height: ALTURA_HEADER }, style: { bold: true }, text: campo.name },
      ],
    },
    detail: {
      height: ALTURA_DETAIL,
      elements: [
        {
          kind: 'textField',
          bounds: { x: 0, y: 0, width: LARGURA_NOVA_COLUNA, height: ALTURA_DETAIL },
          expression: `$F{${campo.name}}`,
          ...(pattern ? { pattern } : {}),
        },
      ],
    },
  };
}

export function adicionarColunaDeTabela(caminho: CaminhoDeElemento, campo: FieldDecl) {
  return (template: ReportTemplate): ReportTemplate =>
    comTabela(template, caminho, (tabela) => ({ ...tabela, columns: [...tabela.columns, colunaDoCampo(campo)] }));
}

/** 2.2: remove a coluna/grupo raiz no índice. */
export function removerColunaDeTabela(caminho: CaminhoDeElemento, indice: number) {
  return (template: ReportTemplate): ReportTemplate =>
    comTabela(template, caminho, (tabela) => ({
      ...tabela,
      columns: tabela.columns.filter((_, i) => i !== indice),
    }));
}

/** 2.2: reordena colunas raiz (grupos movem como unidade). */
export function moverColunaDeTabela(caminho: CaminhoDeElemento, de: number, para: number) {
  return (template: ReportTemplate): ReportTemplate =>
    comTabela(template, caminho, (tabela) => {
      if (de < 0 || de >= tabela.columns.length || para < 0 || para >= tabela.columns.length) return tabela;
      const columns = tabela.columns.slice();
      const [movida] = columns.splice(de, 1);
      columns.splice(para, 0, movida!);
      return { ...tabela, columns };
    });
}

/** Largura de coluna folha (grupos são soma automática). */
export function definirLarguraDaColuna(caminho: CaminhoDeElemento, indice: number, largura: number) {
  return (template: ReportTemplate): ReportTemplate =>
    comTabela(template, caminho, (tabela) => {
      const col = tabela.columns[indice];
      if (!col || eGrupoDeColunas(col)) return tabela;
      const columns = tabela.columns.slice();
      columns[indice] = { ...col, width: Math.max(10, Math.round(largura)) };
      return { ...tabela, columns: normalizarLarguras(columns) };
    });
}

/** 2.3: liga/desliga as seções header/footer de uma coluna folha. */
export function alternarSecaoDaColuna(caminho: CaminhoDeElemento, indice: number, secao: 'header' | 'footer') {
  return (template: ReportTemplate): ReportTemplate =>
    comTabela(template, caminho, (tabela) => {
      const col = tabela.columns[indice];
      if (!col || eGrupoDeColunas(col)) return tabela;
      const columns = tabela.columns.slice();
      const nova: TableColumn = { ...col };
      if (nova[secao]) {
        delete nova[secao];
      } else {
        nova[secao] = { height: ALTURA_HEADER, elements: [] };
      }
      columns[indice] = nova;
      return { ...tabela, columns };
    });
}

/** 2.3 (merge): agrupa a coluna raiz `indice` com a seguinte sob um cabeçalho comum. */
export function agruparColunas(caminho: CaminhoDeElemento, indice: number, titulo = 'Grupo') {
  return (template: ReportTemplate): ReportTemplate =>
    comTabela(template, caminho, (tabela) => {
      const a = tabela.columns[indice];
      const b = tabela.columns[indice + 1];
      if (!a || !b) return tabela;
      const width = larguraDe(a) + larguraDe(b);
      const grupo: ColunaDeTabela = {
        width,
        header: {
          height: ALTURA_HEADER,
          elements: [
            { kind: 'staticText', bounds: { x: 0, y: 0, width, height: ALTURA_HEADER }, style: { bold: true, hAlign: 'Center' }, text: titulo },
          ],
        },
        columns: [a, b],
      };
      const columns = tabela.columns.slice();
      columns.splice(indice, 2, grupo);
      return { ...tabela, columns };
    });
}

/** 2.3 (split): desfaz o grupo raiz `indice`, promovendo as filhas. */
export function desagruparColunas(caminho: CaminhoDeElemento, indice: number) {
  return (template: ReportTemplate): ReportTemplate =>
    comTabela(template, caminho, (tabela) => {
      const grupo = tabela.columns[indice];
      if (!grupo || !eGrupoDeColunas(grupo)) return tabela;
      const columns = tabela.columns.slice();
      columns.splice(indice, 1, ...grupo.columns);
      return { ...tabela, columns };
    });
}

/**
 * z-order (2.5): no JRXML a ordem de PINTURA é a ordem dos elementos na banda
 * — reordenar muda os índices, então a nova seleção é devolvida junto.
 */
export function aplicarZOrder(
  template: ReportTemplate,
  caminhos: CaminhoDeElemento[],
  direcao: 'frente' | 'tras',
): { template: ReportTemplate; selecao: CaminhoDeElemento[] } {
  const banda = bandaComum(caminhos);
  if (!banda || caminhos.length === 0) return { template, selecao: caminhos };

  const selecionados = new Set(caminhos.map((c) => c.indice));
  let novaSelecao: CaminhoDeElemento[] = caminhos;

  const novoTemplate = comBanda(template, banda, (b) => {
    const doGrupo: Element[] = [];
    const restantes: Element[] = [];
    b.elements.forEach((el, i) => (selecionados.has(i) ? doGrupo : restantes).push(el));

    const elements = direcao === 'frente' ? [...restantes, ...doGrupo] : [...doGrupo, ...restantes];
    const base = direcao === 'frente' ? restantes.length : 0;
    novaSelecao = doGrupo.map((_, k) => ({ banda, indice: base + k }));
    return { ...b, elements };
  });

  return { template: novoTemplate, selecao: novaSelecao };
}

/**
 * Momento de avaliação de textField ou image (REP-11). Fora de `Group` o `evaluationGroup` sai; em
 * `Group` sem grupo informado, vale o grupo atual do elemento ou o primeiro do relatório.
 */
export function definirAvaliacao(caminho: CaminhoDeElemento, evaluationTime: EvaluationTime | undefined, evaluationGroup?: string) {
  return (template: ReportTemplate): ReportTemplate =>
    comElemento(template, caminho, (el) => {
      if (el.kind !== 'textField' && el.kind !== 'image' && el.kind !== 'chart') return el;
      const copia = { ...el };
      delete copia.evaluationTime;
      delete copia.evaluationGroup;
      if (evaluationTime === undefined || evaluationTime === 'Now') return copia;
      if (evaluationTime !== 'Group') return { ...copia, evaluationTime };
      const grupo = evaluationGroup ?? el.evaluationGroup ?? template.bands.groups[0]?.name;
      return grupo === undefined ? { ...copia, evaluationTime } : { ...copia, evaluationTime, evaluationGroup: grupo };
    });
}

/** Atributos de posição e esticamento (REP-12), com o padrão do engine para cada um. */
export interface LayoutDoElemento {
  positionType?: PositionType;
  stretchType?: StretchType;
  removeLineWhenBlank?: boolean;
  printRepeatedValues?: boolean;
}
const PADRAO_DO_LAYOUT: Required<LayoutDoElemento> = {
  positionType: 'FixRelativeToTop',
  stretchType: 'NoStretch',
  removeLineWhenBlank: false,
  printRepeatedValues: true,
};

/** Grava um atributo de layout; o valor padrão (ou undefined) remove o atributo, e o XML fica limpo. */
export function definirLayout<K extends keyof LayoutDoElemento>(caminho: CaminhoDeElemento, prop: K, valor: LayoutDoElemento[K]) {
  return (template: ReportTemplate): ReportTemplate =>
    comElemento(template, caminho, (el) => {
      const copia = { ...el };
      delete copia[prop];
      return valor === undefined || valor === PADRAO_DO_LAYOUT[prop] ? copia : { ...copia, [prop]: valor };
    });
}

/** Retornos do subreport (REP-15); lista vazia remove o atributo do modelo. */
export function definirRetornosDoSubreport(caminho: CaminhoDeElemento, retornos: SubreportReturnValue[]) {
  return (template: ReportTemplate): ReportTemplate =>
    comElemento(template, caminho, (el) => {
      if (el.kind !== 'subreport') return el;
      const copia = { ...el };
      delete copia.returnValues;
      return retornos.length > 0 ? { ...copia, returnValues: retornos } : copia;
    });
}

// ---------------------------------------------------------------------------
// Texto rico e hyperlink (REP-21)

/** Aplica o patch: chave com `undefined` sai do objeto (o JRXML volta ao padrão do engine). */
function comPatch<T extends object>(obj: T, patch: Partial<T>): T {
  const copia = { ...obj } as Record<string, unknown>;
  for (const [chave, valor] of Object.entries(patch)) {
    if (valor === undefined) delete copia[chave];
    else copia[chave] = valor;
  }
  return copia as T;
}

/** Marcação do texto de staticText ou textField; `none` é o padrão e sai do JRXML. */
export function definirMarkup(caminho: CaminhoDeElemento, markup: Markup | undefined) {
  return (template: ReportTemplate): ReportTemplate =>
    comElemento(template, caminho, (el) =>
      el.kind === 'staticText' || el.kind === 'textField' ? comPatch(el, { markup: markup === 'none' ? undefined : markup }) : el,
    );
}

/** Ajusta o `<paragraph>`; vazio (sem nada além do guardado) some. */
export function definirParagrafo(caminho: CaminhoDeElemento, patch: Partial<Omit<Paragraph, 'preservado'>>) {
  return (template: ReportTemplate): ReportTemplate =>
    comElemento(template, caminho, (el) => {
      if (el.kind !== 'staticText' && el.kind !== 'textField') return el;
      const paragrafo = comPatch(el.paragraph ?? {}, patch);
      return comPatch(el, { paragraph: Object.keys(paragrafo).length > 0 ? paragrafo : undefined });
    });
}

/** Expressões de destino que cada tipo de link usa. */
const DESTINOS_DO_LINK: Record<NonNullable<Link['linkType']>, readonly (keyof Link)[]> = {
  None: [],
  Reference: ['hyperlinkReferenceExpression'],
  LocalAnchor: ['hyperlinkAnchorExpression'],
  LocalPage: ['hyperlinkPageExpression'],
  RemoteAnchor: ['hyperlinkReferenceExpression', 'hyperlinkAnchorExpression'],
  RemotePage: ['hyperlinkReferenceExpression', 'hyperlinkPageExpression'],
};
const EXPRESSOES_DE_DESTINO = ['hyperlinkReferenceExpression', 'hyperlinkAnchorExpression', 'hyperlinkPageExpression'] as const;

/**
 * Hyperlink, âncora e marcador de textField ou image. Trocar o tipo tira as expressões de destino que o
 * tipo novo não usa; sem link, saem também a janela e a dica.
 */
export function definirLink(caminho: CaminhoDeElemento, patch: Partial<Link>) {
  return (template: ReportTemplate): ReportTemplate =>
    comElemento(template, caminho, (el) => {
      if (el.kind !== 'textField' && el.kind !== 'image') return el;
      if (!('linkType' in patch)) return comPatch<typeof el>(el, patch);
      const tipo = patch.linkType === 'None' ? undefined : patch.linkType;
      const usadas = tipo ? DESTINOS_DO_LINK[tipo] : [];
      const limpeza: Partial<Link> = {};
      for (const nome of EXPRESSOES_DE_DESTINO) if (!usadas.includes(nome)) limpeza[nome] = undefined;
      if (!tipo) {
        limpeza.linkTarget = undefined;
        limpeza.hyperlinkTooltipExpression = undefined;
      }
      return comPatch<typeof el>(el, { ...patch, ...limpeza, linkType: tipo });
    });
}

// ---------------------------------------------------------------------------
// Gráficos (REP-19, ADR-032)

const NUMERICOS = new Set(['integer', 'decimal']);

/** Primeiro campo texto (categoria) e primeiro numérico (valor) da lista; sem os dois, não há gráfico. */
export function camposDoGrafico(campos: readonly FieldDecl[]): { categoria: FieldDecl; valor: FieldDecl } | undefined {
  const categoria = campos.find((c) => c.type === 'string');
  const valor = campos.find((c) => NUMERICOS.has(c.type));
  return categoria && valor ? { categoria, valor } : undefined;
}

/** Série do tipo: chave e valor na pizza; série, categoria e valor nos demais. */
export function serieDoGrafico(tipo: ChartType, categoria: string, valor: string): SerieDeGrafico {
  return tipo === 'pie'
    ? { keyExpression: `$F{${categoria}}`, valueExpression: `$F{${valor}}` }
    : { seriesExpression: `"${valor}"`, categoryExpression: `$F{${categoria}}`, valueExpression: `$F{${valor}}` };
}

function comGrafico(caminho: CaminhoDeElemento, atualizar: (g: ChartElement, template: ReportTemplate) => ChartElement) {
  return (template: ReportTemplate): ReportTemplate =>
    comElemento(template, caminho, (el) => (el.kind === 'chart' ? atualizar(el, template) : el));
}

/**
 * Troca o tipo convertendo as séries (a chave da pizza vira a categoria e vice-versa) e tirando o que o
 * tipo novo não aceita (orientação na pizza; rótulos em linhas e área).
 */
export function definirTipoDoGrafico(caminho: CaminhoDeElemento, tipo: ChartType) {
  return comGrafico(caminho, (g) => {
    const pizza = tipo === 'pie';
    const series = g.series.map((s, i): SerieDeGrafico => {
      const { seriesExpression, categoryExpression, keyExpression, ...resto } = s;
      const categoria = categoryExpression ?? keyExpression;
      if (pizza) return { ...resto, ...(categoria !== undefined ? { keyExpression: categoria } : {}) };
      return { ...resto, seriesExpression: seriesExpression ?? `"Série ${i + 1}"`, ...(categoria !== undefined ? { categoryExpression: categoria } : {}) };
    });
    return comPatch<ChartElement>(g, {
      chartType: tipo,
      series,
      ...(pizza ? { orientation: undefined } : {}),
      ...(GRAFICOS_COM_ROTULOS.includes(tipo) ? {} : { showLabels: undefined }),
    });
  });
}

/**
 * Troca a origem dos dados (um campo-coleção, ou `undefined` para as linhas do relatório). As séries
 * são refeitas com os campos da origem nova, porque as antigas não valem no escopo novo.
 */
export function definirOrigemDoGrafico(caminho: CaminhoDeElemento, colecao: string | undefined) {
  return comGrafico(caminho, (g, template) => {
    const campos = colecao
      ? template.dataContract.fields.find((f) => f.name === colecao)?.itemFields ?? []
      : template.dataContract.fields.filter((f) => f.type !== 'collection');
    const escolha = camposDoGrafico(campos);
    return comPatch<ChartElement>(g, {
      datasetField: colecao,
      resetType: undefined,
      resetGroup: undefined,
      ...(escolha ? { series: [serieDoGrafico(g.chartType, escolha.categoria.name, escolha.valor.name)] } : {}),
    });
  });
}

/** Ajusta uma série; `undefined` tira a expressão. */
export function definirSerieDoGrafico(caminho: CaminhoDeElemento, indice: number, patch: Partial<Omit<SerieDeGrafico, 'preservado'>>) {
  return comGrafico(caminho, (g) => ({ ...g, series: g.series.map((s, i) => (i === indice ? comPatch(s, patch) : s)) }));
}

/** Acrescenta uma série copiando a última, ou tira a do índice (fica ao menos uma). */
export function adicionarSerieDoGrafico(caminho: CaminhoDeElemento) {
  return comGrafico(caminho, (g) => {
    const ultima = g.series[g.series.length - 1] ?? { valueExpression: '' };
    const nova: SerieDeGrafico = { ...ultima, ...(g.chartType === 'pie' ? {} : { seriesExpression: `"Série ${g.series.length + 1}"` }) };
    delete nova.preservado;
    return { ...g, series: [...g.series, nova] };
  });
}
export function removerSerieDoGrafico(caminho: CaminhoDeElemento, indice: number) {
  return comGrafico(caminho, (g) => (g.series.length <= 1 ? g : { ...g, series: g.series.filter((_, i) => i !== indice) }));
}

/** Cor da série do índice; vazia tira a cor. */
export function definirCorDaSerie(caminho: CaminhoDeElemento, order: number, cor: string | undefined) {
  return comGrafico(caminho, (g) => {
    const outras = (g.seriesColors ?? []).filter((c) => c.order !== order);
    const seriesColors = cor ? [...outras, { order, color: cor }].sort((a, b) => a.order - b.order) : outras;
    return comPatch<ChartElement>(g, { seriesColors: seriesColors.length > 0 ? seriesColors : undefined });
  });
}

// ---------------------------------------------------------------------------
// Tabela cruzada (REP-20, ADR-033 §4)

export type EixoDaCrosstab = 'linha' | 'coluna';

const LARGURA_DA_CELULA = 60;
const ALTURA_DA_CELULA = 20;
const LARGURA_DO_GRUPO_DE_LINHA = 100;

/** Campos usados ao inserir: o primeiro texto na linha, o segundo texto (ou data) na coluna, o primeiro numérico na medida. */
export function camposDaCrosstab(campos: readonly FieldDecl[]): { linha: FieldDecl; coluna: FieldDecl; valor: FieldDecl } | undefined {
  const textos = campos.filter((c) => c.type === 'string');
  const linha = textos[0];
  const coluna = textos[1] ?? campos.find((c) => c.type === 'date');
  const valor = campos.find((c) => NUMERICOS.has(c.type));
  return linha && coluna && valor ? { linha, coluna, valor } : undefined;
}

/** Classe Java do valor do campo, dentro do subconjunto da crosstab. */
export function classeDoCampo(campo: FieldDecl): string {
  return campo.type === 'collection' ? 'java.lang.String' : javaClassFromScalarType(campo.type);
}

function texto(expressao: string, width: number, height: number): ConteudoDaCrosstab {
  return { elements: [{ kind: 'textField', bounds: { x: 0, y: 0, width, height }, expression: expressao }] };
}

function rotulo(text: string, width: number, height: number): ConteudoDaCrosstab {
  return { elements: [{ kind: 'staticText', bounds: { x: 0, y: 0, width, height }, text, style: { bold: true } }] };
}

/** Largura de uma célula de dados (a primeira sem total, ou o padrão). */
function larguraDaCelula(x: CrosstabElement): number {
  return x.cells.find((c) => !c.rowTotalGroup && !c.columnTotalGroup)?.width ?? LARGURA_DA_CELULA;
}
function alturaDaCelula(x: CrosstabElement): number {
  return x.cells.find((c) => !c.rowTotalGroup && !c.columnTotalGroup)?.height ?? ALTURA_DA_CELULA;
}

/** A variável que a célula mostra: a medida, ou o total `_ALL` dos grupos do total. */
export function variavelDaCelula(medida: string, linha?: string, coluna?: string): string {
  const grupos = [linha, coluna].filter((g): g is string => g !== undefined);
  return grupos.length ? `$V{${medida}_${grupos.join('_')}_ALL}` : `$V{${medida}}`;
}

/**
 * Deixa as células coerentes com os grupos: uma por combinação de (sem total | grupo com total) nas linhas
 * e nas colunas. As que já existem ficam como estão; faltando, entram com a primeira medida; as de grupo
 * que saiu, ou que perdeu o total, saem.
 */
export function sincronizarCelulas(x: CrosstabElement): CrosstabElement {
  const linhas = [undefined, ...x.rowGroups.filter((g) => (g.totalPosition ?? 'None') !== 'None').map((g) => g.name)];
  const colunas = [undefined, ...x.columnGroups.filter((g) => (g.totalPosition ?? 'None') !== 'None').map((g) => g.name)];
  const w = larguraDaCelula(x);
  const h = alturaDaCelula(x);
  const medida = x.measures[0]?.name ?? 'medida';
  const cells: CelulaDaCrosstab[] = [];
  for (const r of linhas) {
    for (const c of colunas) {
      const existente = x.cells.find((cel) => cel.rowTotalGroup === r && cel.columnTotalGroup === c);
      cells.push(
        existente ?? {
          width: w,
          height: h,
          ...(r ? { rowTotalGroup: r } : {}),
          ...(c ? { columnTotalGroup: c } : {}),
          contents: texto(variavelDaCelula(medida, r, c), w, h),
        },
      );
    }
  }
  return { ...x, cells };
}

/** Largura e altura que a grade ocupa (cabeçalhos + uma linha e uma coluna de dados + totais). */
export function tamanhoDaGrade(x: CrosstabElement): { width: number; height: number } {
  const totais = (gs: readonly GrupoDaCrosstab[]) => gs.filter((g) => (g.totalPosition ?? 'None') !== 'None').length;
  return {
    width: x.rowGroups.reduce((s, g) => s + g.size, 0) + larguraDaCelula(x) * (1 + totais(x.columnGroups)),
    height: x.columnGroups.reduce((s, g) => s + g.size, 0) + alturaDaCelula(x) * (1 + totais(x.rowGroups)),
  };
}

/**
 * A Library usa a largura do elemento como espaço da grade e quebra em outra faixa as colunas que não
 * cabem ("Not enough space to render the crosstab" quando nem a primeira cabe). Por isso o elemento só
 * cresce: largura e altura nunca ficam abaixo da grade de amostra.
 */
function comEspacoDaGrade(x: CrosstabElement): CrosstabElement {
  const grade = tamanhoDaGrade(x);
  return { ...x, bounds: { ...x.bounds, width: Math.max(x.bounds.width, grade.width), height: Math.max(x.bounds.height, grade.height) } };
}

function novoGrupo(eixo: EixoDaCrosstab, name: string, campo: FieldDecl): GrupoDaCrosstab {
  const size = eixo === 'linha' ? LARGURA_DO_GRUPO_DE_LINHA : ALTURA_DA_CELULA;
  return {
    name,
    bucketExpression: `$F{${campo.name}}`,
    bucketClass: classeDoCampo(campo),
    totalPosition: 'End',
    size,
    header: eixo === 'linha' ? texto(`$V{${name}}`, size, ALTURA_DA_CELULA) : texto(`$V{${name}}`, LARGURA_DA_CELULA, size),
    totalHeader: eixo === 'linha' ? rotulo('Total', size, ALTURA_DA_CELULA) : rotulo('Total', LARGURA_DA_CELULA, size),
  };
}

/**
 * Tabela cruzada pré-preenchida (ADR-033 §4): com `colecao`, dos itens do campo-coleção; sem ela, das linhas
 * do relatório. Devolve `undefined` quando faltam dois campos texto (ou texto e data) e um numérico.
 */
export function crosstabDosCampos(campos: readonly FieldDecl[], colecao?: FieldDecl, largura = 555): CrosstabElement | undefined {
  const escolha = camposDaCrosstab(colecao ? colecao.itemFields ?? [] : campos.filter((c) => c.type !== 'collection'));
  if (!escolha) return undefined;
  const base: CrosstabElement = {
    kind: 'crosstab',
    bounds: { x: 0, y: 5, width: 0, height: 0 },
    ...(colecao ? { datasetField: colecao.name } : {}),
    headerCell: rotulo(escolha.linha.name, LARGURA_DO_GRUPO_DE_LINHA, ALTURA_DA_CELULA),
    rowGroups: [novoGrupo('linha', 'linha', escolha.linha)],
    columnGroups: [novoGrupo('coluna', 'coluna', escolha.coluna)],
    measures: [{ name: 'medida', calculation: 'Sum', valueExpression: `$F{${escolha.valor.name}}`, valueClass: classeDoCampo(escolha.valor) }],
    cells: [],
  };
  const x = sincronizarCelulas(base);
  const grade = tamanhoDaGrade(x);
  return { ...x, bounds: { ...x.bounds, width: Math.max(largura, grade.width), height: grade.height } };
}

function comCrosstab(caminho: CaminhoDeElemento, atualizar: (x: CrosstabElement, template: ReportTemplate) => CrosstabElement) {
  return (template: ReportTemplate): ReportTemplate =>
    comElemento(template, caminho, (el) => (el.kind === 'crosstab' ? atualizar(el, template) : el));
}

/** Campos que bucket e medida enxergam: os do item da coleção, ou os de topo. */
export function camposDaOrigem(template: ReportTemplate, colecao: string | undefined): FieldDecl[] {
  return colecao
    ? template.dataContract.fields.find((f) => f.name === colecao)?.itemFields ?? []
    : template.dataContract.fields.filter((f) => f.type !== 'collection');
}

/** Troca a origem e, se os campos novos permitirem, refaz grupos e medida com eles (os nomes ficam). */
export function definirOrigemDaCrosstab(caminho: CaminhoDeElemento, colecao: string | undefined) {
  return comCrosstab(caminho, (x, template) => {
    const escolha = camposDaCrosstab(camposDaOrigem(template, colecao));
    const comOrigem = comPatch<CrosstabElement>(x, { datasetField: colecao });
    if (!escolha) return comOrigem;
    const bucket = (g: GrupoDaCrosstab, campo: FieldDecl) => ({ ...g, bucketExpression: `$F{${campo.name}}`, bucketClass: classeDoCampo(campo) });
    return {
      ...comOrigem,
      rowGroups: comOrigem.rowGroups.map((g, i) => (i === 0 ? bucket(g, escolha.linha) : g)),
      columnGroups: comOrigem.columnGroups.map((g, i) => (i === 0 ? bucket(g, escolha.coluna) : g)),
      measures: comOrigem.measures.map((m, i) =>
        i === 0 ? { ...m, valueExpression: `$F{${escolha.valor.name}}`, valueClass: classeDaMedida(m.calculation, escolha.valor) } : m,
      ),
    };
  });
}

const gruposDoEixo = (x: CrosstabElement, eixo: EixoDaCrosstab) => (eixo === 'linha' ? x.rowGroups : x.columnGroups);
const comGruposDoEixo = (x: CrosstabElement, eixo: EixoDaCrosstab, gs: GrupoDaCrosstab[]): CrosstabElement =>
  eixo === 'linha' ? { ...x, rowGroups: gs } : { ...x, columnGroups: gs };

/** Agrupa pelo campo: bucket `$F{campo}` com a classe do campo. */
export function definirCampoDoGrupo(caminho: CaminhoDeElemento, eixo: EixoDaCrosstab, indice: number, campo: FieldDecl) {
  return comCrosstab(caminho, (x) =>
    comGruposDoEixo(
      x,
      eixo,
      gruposDoEixo(x, eixo).map((g, i) => (i === indice ? { ...g, bucketExpression: `$F{${campo.name}}`, bucketClass: classeDoCampo(campo) } : g)),
    ),
  );
}

/** Liga ou desliga o total do grupo (no fim), com o cabeçalho "Total" e as células do total. */
export function definirTotalDoGrupo(caminho: CaminhoDeElemento, eixo: EixoDaCrosstab, indice: number, total: boolean) {
  return comCrosstab(caminho, (x) => {
    const gs = gruposDoEixo(x, eixo).map((g, i) => {
      if (i !== indice) return g;
      if (!total) return comPatch<GrupoDaCrosstab>(g, { totalPosition: undefined, totalHeader: undefined });
      const cabecalho = eixo === 'linha' ? rotulo('Total', g.size, alturaDaCelula(x)) : rotulo('Total', larguraDaCelula(x), g.size);
      return { ...g, totalPosition: 'End' as const, totalHeader: g.totalHeader ?? cabecalho };
    });
    const y = sincronizarCelulas(comGruposDoEixo(x, eixo, gs));
    return comEspacoDaGrade(y);
  });
}

/** Mais um grupo (até o máximo), com o próximo campo da origem; ou tira o último (fica ao menos um). */
export function adicionarGrupoDaCrosstab(caminho: CaminhoDeElemento, eixo: EixoDaCrosstab) {
  return comCrosstab(caminho, (x, template) => {
    const gs = gruposDoEixo(x, eixo);
    if (gs.length >= MAXIMO_DE_GRUPOS_DA_CROSSTAB) return x;
    const campos = camposDaOrigem(template, x.datasetField).filter((c) => c.type !== 'collection');
    const usados = new Set([...x.rowGroups, ...x.columnGroups].map((g) => g.bucketExpression));
    // Agrupar por texto ou data antes de número; repetir campo só se não houver outro.
    const livres = campos.filter((c) => !usados.has(`$F{${c.name}}`));
    const campo = livres.find((c) => !NUMERICOS.has(c.type)) ?? livres[0] ?? campos[0];
    if (!campo) return x;
    const nomes = new Set([...x.rowGroups, ...x.columnGroups, ...x.measures].map((g) => g.name));
    let n = gs.length + 1;
    while (nomes.has(`${eixo}${n}`)) n += 1;
    const y = sincronizarCelulas(comGruposDoEixo(x, eixo, [...gs, novoGrupo(eixo, `${eixo}${n}`, campo)]));
    return comEspacoDaGrade(y);
  });
}
export function removerGrupoDaCrosstab(caminho: CaminhoDeElemento, eixo: EixoDaCrosstab) {
  return comCrosstab(caminho, (x) => {
    const gs = gruposDoEixo(x, eixo);
    if (gs.length <= 1) return x;
    const y = sincronizarCelulas(comGruposDoEixo(x, eixo, gs.slice(0, -1)));
    return comEspacoDaGrade(y);
  });
}

/** Count e DistinctCount contam: o resultado é inteiro, qualquer que seja o campo. */
function classeDaMedida(calculo: CalculoDaMedida | undefined, campo: FieldDecl | undefined): string {
  if (calculo === 'Count' || calculo === 'DistinctCount') return 'java.lang.Long';
  return campo ? classeDoCampo(campo) : 'java.math.BigDecimal';
}

/** Muda o campo e/ou o cálculo da medida, acertando a classe do resultado. */
export function definirMedidaDaCrosstab(caminho: CaminhoDeElemento, indice: number, patch: { campo?: FieldDecl; calculation?: CalculoDaMedida }) {
  return comCrosstab(caminho, (x, template) => ({
    ...x,
    measures: x.measures.map((m, i) => {
      if (i !== indice) return m;
      const calculation = patch.calculation ?? m.calculation;
      const nomeDoCampo = patch.campo?.name ?? /^\$F\{([^}]+)\}$/.exec(m.valueExpression.trim())?.[1];
      const campo = patch.campo ?? camposDaOrigem(template, x.datasetField).find((c) => c.name === nomeDoCampo);
      return {
        ...m,
        ...(calculation ? { calculation } : {}),
        ...(patch.campo ? { valueExpression: `$F{${patch.campo.name}}` } : {}),
        valueClass: classeDaMedida(calculation, campo),
      };
    }),
  }));
}

/** Troca a expressão do campo de uma célula (o primeiro textField do conteúdo). */
export function definirExpressaoDaCelula(caminho: CaminhoDeElemento, indice: number, expressao: string) {
  return comCrosstab(caminho, (x) => ({
    ...x,
    cells: x.cells.map((c, i) => {
      if (i !== indice) return c;
      const alvo = c.contents.elements.findIndex((e) => e.kind === 'textField');
      if (alvo < 0) return c;
      const elements = c.contents.elements.map((e, j) => (j === alvo && e.kind === 'textField' ? { ...e, expression: expressao } : e));
      return { ...c, contents: { ...c.contents, elements } };
    }),
  }));
}
