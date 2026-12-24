/**
 * Ferramentas do copiloto no editor (ADR-029 D4, REP-27; change
 * copiloto-no-editor/4.1).
 *
 * Cada ferramenta é uma função PURA `template → template` sobre as mesmas
 * mutações que o editor usa (store/mutacoes.ts), então grava exatamente o que
 * o usuário gravaria à mão. Antes de mexer, confere os argumentos contra o
 * catálogo do jrxml-core (`conferirElemento` & cia.) e contra o contrato, e
 * RECUSA o que não existe, sem alterar o documento. O resultado volta ao
 * modelo com o motivo e os problemas de validação (validarDocumento), para
 * ele se corrigir na próxima iteração.
 *
 * Endereçamento: banda = "title" | "pageHeader" | … | "detail[0]" |
 * "grupo:<nome>:header|footer"; elemento = "<banda>/<índice>" (o formato de
 * `chaveDoCaminho`). Só elementos de primeiro nível da banda são endereçáveis;
 * filhos de frame e células de tabela mudam pela propriedade do pai.
 *
 * Os argumentos livres (elemento, propriedades) chegam como TEXTO JSON
 * (`*_json`): alguns provedores (Gemini) recusam schema de objeto sem
 * propriedades declaradas — mesma escolha do copiloto do Mentors IPaaS.
 */
import {
  CATALOGO_PARA_IA,
  conferirElemento,
  conferirObjeto,
  conferirPropriedade,
  conferirValor,
} from '@archbase/reportlenz-jrxml-core';
import type {
  Band,
  Bounds,
  CrosstabElement,
  DataContract,
  Element,
  FieldDecl,
  PageFormat,
  ParamDecl,
  ParseError,
  ReportTemplate,
  VariableDecl,
} from '@archbase/reportlenz-jrxml-core';
import { alturaMinimaDaBanda } from '../canvas/bandas';
import type { CaminhoDeBanda, CaminhoDeElemento, SecaoUnica } from '../store/documentoStore';
import { chaveDoCaminho, obterBanda, validarDocumento } from '../store/documentoStore';
import {
  adicionarColunaDeTabela,
  adicionarEstilo,
  adicionarGrupo,
  atualizarBoundsDoElemento,
  atualizarEstilo,
  atualizarGrupo,
  atualizarPagina,
  colarElementos,
  comBanda,
  comContrato,
  comElemento,
  redimensionarBanda,
  removerElementos,
  removerEstilo,
  removerGrupo,
  sincronizarCelulas,
} from '../store/mutacoes';

/** O que `opcoes_json` do definir_grupo aceita (REP-14): o descritor do grupo sem nome, expressão e bandas. */
const OPCOES_DO_GRUPO = Object.fromEntries(
  Object.entries(CATALOGO_PARA_IA.objetos.group).filter(([k]) => !['name', 'expression', 'header', 'footer', 'startNewPage'].includes(k)),
);

// ---------------------------------------------------------------- tipos

/** Nomes das ferramentas: espelho EXATO de `ConversaDoCopiloto.FERRAMENTAS_PERMITIDAS` no starter. */
export const NOMES_DAS_FERRAMENTAS = [
  'inserir_elemento',
  'definir_propriedades',
  'mover_redimensionar',
  'remover_elementos',
  'definir_banda',
  'definir_grupo',
  'remover_grupo',
  'adicionar_coluna_tabela',
  'definir_campo',
  'definir_parametro',
  'definir_variavel',
  'remover_do_contrato',
  'definir_estilo',
  'definir_pagina',
  'validar_relatorio',
] as const;

export type NomeDaFerramenta = (typeof NOMES_DAS_FERRAMENTAS)[number];

/** Declaração enviada ao servidor (nome, descrição, JSON Schema dos argumentos). */
export interface DeclaracaoDeFerramenta {
  nome: NomeDaFerramenta;
  descricao: string;
  parametros: Record<string, unknown>;
}

export interface ProblemaResumido {
  codigo: string;
  mensagem: string;
  caminho: string;
}

/** O que volta ao modelo (serializado como JSON no `resultado` da mensagem de ferramenta). */
export interface ResultadoDeFerramenta {
  ok: boolean;
  /** Motivo da recusa (documento NÃO foi alterado). */
  erro?: string;
  /** Detalhes úteis: caminho do elemento inserido, bounds ajustados, avisos. */
  detalhes?: Record<string, unknown>;
  /** Problemas de validação que a chamada criou. */
  novosProblemas: ProblemaResumido[];
  /** Total de problemas do documento depois da chamada (os primeiros vão em `problemas`). */
  totalDeProblemas: number;
  problemas: ProblemaResumido[];
}

export interface Execucao {
  template: ReportTemplate;
  resultado: ResultadoDeFerramenta;
}

const MAX_PROBLEMAS = 15;

// ---------------------------------------------------------------- declarações

const texto = (descricao: string) => ({ type: 'string', description: descricao });
const numero = (descricao: string) => ({ type: 'number', description: descricao });
const booleano = (descricao: string) => ({ type: 'boolean', description: descricao });
const objeto = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  ...(required.length ? { required } : {}),
});

const BANDA = texto('banda: title, pageHeader, columnHeader, detail[0], columnFooter, pageFooter, summary, noData, background ou grupo:<nome>:header|footer');
const CAMINHO = texto('elemento "<banda>/<índice>", como aparece no relatório aberto (ex.: "detail[0]/2")');
const TIPO_ESCALAR = { type: 'string', enum: ['string', 'integer', 'decimal', 'boolean', 'date', 'datetime'] };

export const DECLARACOES_DAS_FERRAMENTAS: readonly DeclaracaoDeFerramenta[] = [
  {
    nome: 'inserir_elemento',
    descricao: 'Insere um elemento numa banda existente. A posição é presa dentro da banda.',
    parametros: objeto(
      {
        banda: BANDA,
        elemento_json: texto('o elemento em JSON: {"kind": ..., "bounds": {"x","y","width","height"}, ...propriedades do catálogo}'),
      },
      ['banda', 'elemento_json'],
    ),
  },
  {
    nome: 'definir_propriedades',
    descricao: 'Altera propriedades de um elemento (não muda kind nem bounds). null remove a propriedade; "style" é mesclado.',
    parametros: objeto({ caminho: CAMINHO, propriedades_json: texto('objeto JSON com as propriedades a definir') }, ['caminho', 'propriedades_json']),
  },
  {
    nome: 'mover_redimensionar',
    descricao: 'Muda posição e/ou tamanho de um elemento; o resultado é preso dentro da banda.',
    parametros: objeto(
      { caminho: CAMINHO, x: numero('x'), y: numero('y'), width: numero('largura'), height: numero('altura') },
      ['caminho'],
    ),
  },
  {
    nome: 'remover_elementos',
    descricao: 'Remove elementos. Os índices dos que vêm depois na mesma banda diminuem.',
    parametros: objeto({ caminhos: { type: 'array', items: CAMINHO } }, ['caminhos']),
  },
  {
    nome: 'definir_banda',
    descricao: 'Cria a banda se não existir, ou altera altura, splitType e printWhenExpression; remover=true apaga a banda e seus elementos.',
    parametros: objeto(
      {
        banda: BANDA,
        altura: numero('altura em pontos (nunca menor que o conteúdo)'),
        splitType: { type: 'string', enum: ['Stretch', 'Prevent', 'Immediate'] },
        printWhenExpression: texto('expressão booleana; "" remove'),
        remover: booleano('apaga a banda'),
      },
      ['banda'],
    ),
  },
  {
    nome: 'definir_grupo',
    descricao: 'Cria ou altera um grupo de quebra. cabecalho/rodape: altura da banda (0 remove).',
    parametros: objeto(
      {
        nome: texto('nome do grupo'),
        expressao: texto('quebra quando o valor muda (obrigatória ao criar), ex.: $F{cliente}'),
        cabecalho: numero('altura do cabeçalho do grupo; 0 remove'),
        rodape: numero('altura do rodapé do grupo; 0 remove'),
        novaPagina: booleano('cada grupo começa em página nova'),
        opcoes_json: texto(
          'objeto JSON com as demais opções do grupo: startNewColumn, resetPageNumber, reprintHeaderOnEachPage, keepTogether, minHeightToStartNewPage, footerPosition',
        ),
      },
      ['nome'],
    ),
  },
  {
    nome: 'remover_grupo',
    descricao: 'Remove um grupo e suas bandas.',
    parametros: objeto({ nome: texto('nome do grupo') }, ['nome']),
  },
  {
    nome: 'adicionar_coluna_tabela',
    descricao: 'Adiciona à tabela uma coluna ligada a um itemField da coleção da tabela (cabeçalho + $F{campo}).',
    parametros: objeto({ caminho: CAMINHO, campo: texto('nome do itemField da coleção') }, ['caminho', 'campo']),
  },
  {
    nome: 'definir_campo',
    descricao: 'Declara ou altera um field do contrato. Com "colecao", declara um itemField dentro do field collection.',
    parametros: objeto(
      {
        nome: texto('nome do campo (pontos agrupam: cliente.nome)'),
        tipo: { type: 'string', enum: [...TIPO_ESCALAR.enum, 'collection'] },
        colecao: texto('field collection que recebe este itemField'),
        descricao: texto('descrição para quem envia os dados'),
        obrigatorio: booleano('o payload precisa trazer'),
      },
      ['nome', 'tipo'],
    ),
  },
  {
    nome: 'definir_parametro',
    descricao: 'Declara ou altera um parameter do contrato.',
    parametros: objeto(
      {
        nome: texto('nome do parâmetro'),
        tipo: TIPO_ESCALAR,
        descricao: texto('descrição'),
        obrigatorio: booleano('obrigatório'),
        valorPadrao: texto('expressão do valor padrão'),
      },
      ['nome', 'tipo'],
    ),
  },
  {
    nome: 'definir_variavel',
    descricao: 'Declara ou altera uma variável (totais, contagens). zerarEm=Group exige grupo.',
    parametros: objeto(
      {
        nome: texto('nome da variável'),
        tipo: TIPO_ESCALAR,
        calculo: { type: 'string', enum: ['Nothing', 'Count', 'DistinctCount', 'Sum', 'Average', 'Lowest', 'Highest', 'StandardDeviation', 'Variance', 'System', 'First'] },
        expressao: texto('valor acumulado a cada registro, ex.: $F{valor}'),
        zerarEm: { type: 'string', enum: ['None', 'Report', 'Page', 'Column', 'Group'] },
        grupo: texto('grupo que zera (com zerarEm=Group)'),
        valorInicial: texto('expressão do valor inicial'),
      },
      ['nome', 'tipo', 'calculo'],
    ),
  },
  {
    nome: 'remover_do_contrato',
    descricao: 'Remove um field, parameter ou variable do contrato.',
    parametros: objeto(
      {
        tipo: { type: 'string', enum: ['campo', 'parametro', 'variavel'] },
        nome: texto('nome'),
        colecao: texto('field collection, para remover um itemField'),
      },
      ['tipo', 'nome'],
    ),
  },
  {
    nome: 'definir_estilo',
    descricao: 'Cria ou altera um estilo nomeado (propriedades de style + parentStyleRef/isDefault); remover=true apaga.',
    parametros: objeto(
      { nome: texto('nome do estilo'), propriedades_json: texto('objeto JSON com as propriedades'), remover: booleano('apaga o estilo') },
      ['nome'],
    ),
  },
  {
    nome: 'definir_pagina',
    descricao: 'Altera o formato da página (tamanho, margens, colunas). Sem columnWidth, ele é recalculado.',
    parametros: objeto({ propriedades_json: texto('objeto JSON com as propriedades do pageFormat') }, ['propriedades_json']),
  },
  {
    nome: 'validar_relatorio',
    descricao: 'Devolve os problemas de validação do relatório aberto.',
    parametros: objeto({}),
  },
];

// ---------------------------------------------------------------- endereçamento

const SECOES: readonly SecaoUnica[] = ['title', 'background', 'pageHeader', 'columnHeader', 'columnFooter', 'pageFooter', 'summary', 'noData'];

class Recusa extends Error {}

export function lerBanda(chave: unknown): CaminhoDeBanda {
  if (typeof chave !== 'string' || chave === '') throw new Recusa('banda não informada');
  if ((SECOES as readonly string[]).includes(chave)) return { tipo: 'secao', secao: chave as SecaoUnica };
  if (chave === 'detail') return { tipo: 'detail', indice: 0 };
  const detail = /^detail\[(\d+)\]$/.exec(chave);
  if (detail) return { tipo: 'detail', indice: Number(detail[1]) };
  const grupo = /^grupo:(.+):(header|footer)$/.exec(chave);
  if (grupo) return { tipo: 'grupo', nome: grupo[1]!, parte: grupo[2] as 'header' | 'footer' };
  throw new Recusa(`banda "${chave}" inválida (use title, pageHeader, detail[0], grupo:<nome>:header…)`);
}

export function lerCaminho(texto: unknown): CaminhoDeElemento {
  if (typeof texto !== 'string') throw new Recusa('caminho do elemento não informado');
  const corte = texto.lastIndexOf('/');
  const indice = Number(texto.slice(corte + 1));
  if (corte <= 0 || !Number.isInteger(indice) || indice < 0) {
    throw new Recusa(`caminho "${texto}" inválido (use "<banda>/<índice>", ex.: "detail[0]/2")`);
  }
  return { banda: lerBanda(texto.slice(0, corte)), indice };
}

function exigirElemento(template: ReportTemplate, caminho: CaminhoDeElemento): Element {
  const banda = obterBanda(template, caminho.banda);
  if (!banda) throw new Recusa(`a banda de ${chaveDoCaminho(caminho)} não existe (crie com definir_banda)`);
  const el = banda.elements[caminho.indice];
  if (!el) throw new Recusa(`não há elemento em ${chaveDoCaminho(caminho)} (a banda tem ${banda.elements.length})`);
  return el;
}

function lerJson(valor: unknown, nome: string): Record<string, unknown> {
  if (typeof valor !== 'string') throw new Recusa(`${nome} deve ser texto com um objeto JSON`);
  let lido: unknown;
  try {
    lido = JSON.parse(valor);
  } catch {
    throw new Recusa(`${nome} não é JSON válido`);
  }
  if (typeof lido !== 'object' || lido === null || Array.isArray(lido)) throw new Recusa(`${nome} deve ser um objeto JSON`);
  return lido as Record<string, unknown>;
}

function recusarSe(motivos: string[]): void {
  if (motivos.length > 0) throw new Recusa(motivos.slice(0, 8).join('; '));
}

function textoObrigatorio(valor: unknown, nome: string): string {
  if (typeof valor !== 'string' || valor.trim() === '') throw new Recusa(`${nome} não informado`);
  return valor.trim();
}

// ---------------------------------------------------------------- execução

type Args = Record<string, unknown>;
type Saida = { template: ReportTemplate; detalhes?: Record<string, unknown> };

const EXECUTORES: Record<NomeDaFerramenta, (t: ReportTemplate, a: Args) => Saida> = {
  inserir_elemento: (t, a) => {
    const banda = lerBanda(a.banda);
    const alvo = obterBanda(t, banda);
    if (!alvo) throw new Recusa(`a banda ${String(a.banda)} não existe (crie com definir_banda)`);
    const elemento = lerJson(a.elemento_json, 'elemento_json');
    if ((elemento.kind === 'frame' || elemento.kind === 'list') && elemento.elements === undefined) elemento.elements = [];
    if (elemento.kind === 'subreport' && elemento.parameters === undefined) elemento.parameters = [];
    if (elemento.kind === 'chart' && elemento.series === undefined) elemento.series = [];
    if (elemento.kind === 'crosstab') for (const k of ['rowGroups', 'columnGroups', 'measures', 'cells']) if (elemento[k] === undefined) elemento[k] = [];
    recusarSe(conferirElemento(elemento));
    // REP-20: crosstab sem células ganha as de dados e de total, coerentes com os grupos.
    const novo = elemento.kind === 'crosstab' && Array.isArray(elemento.cells) && elemento.cells.length === 0
      ? sincronizarCelulas(elemento as unknown as CrosstabElement)
      : (elemento as unknown as Element);
    const r = colarElementos(t, banda, [novo], 0);
    const caminho = r.selecao[0];
    return {
      template: r.template,
      detalhes: caminho ? { caminho: chaveDoCaminho(caminho), bounds: obterBanda(r.template, banda)?.elements[caminho.indice]?.bounds } : {},
    };
  },

  definir_propriedades: (t, a) => {
    const caminho = lerCaminho(a.caminho);
    const el = exigirElemento(t, caminho);
    const props = lerJson(a.propriedades_json, 'propriedades_json');
    if ('kind' in props) throw new Recusa('kind não muda: remova e insira outro elemento');
    if ('bounds' in props) throw new Recusa('para posição e tamanho use mover_redimensionar');
    const motivos: string[] = [];
    for (const [nome, valor] of Object.entries(props)) {
      if (valor !== null) motivos.push(...conferirPropriedade(el.kind, nome, valor));
      else if (conferirPropriedade(el.kind, nome, undefined).length > 0) motivos.push(`${nome}: ${el.kind} não tem essa propriedade`);
    }
    recusarSe(motivos);
    const novo: Record<string, unknown> = { ...el };
    for (const [nome, valor] of Object.entries(props)) {
      if (valor === null) {
        delete novo[nome];
      } else if (nome === 'style' && typeof valor === 'object') {
        novo.style = { ...(el.style ?? {}), ...(valor) };
      } else {
        novo[nome] = valor;
      }
    }
    const faltando = conferirElemento(novo).filter((m) => m.includes('obrigatória'));
    recusarSe(faltando);
    return { template: comElemento(t, caminho, () => novo as unknown as Element) };
  },

  mover_redimensionar: (t, a) => {
    const caminho = lerCaminho(a.caminho);
    const el = exigirElemento(t, caminho);
    const pedido: Bounds = { ...el.bounds };
    for (const k of ['x', 'y', 'width', 'height'] as const) {
      if (a[k] !== undefined) {
        recusarSe(conferirValor(CATALOGO_PARA_IA.objetos.bounds[k]!, a[k], k));
        pedido[k] = a[k] as number;
      }
    }
    const novo = atualizarBoundsDoElemento(caminho, pedido)(t);
    const final = obterBanda(novo, caminho.banda)?.elements[caminho.indice]?.bounds;
    const ajustado = JSON.stringify(final) !== JSON.stringify(pedido);
    return { template: novo, detalhes: { bounds: final, ...(ajustado ? { aviso: 'posição ajustada para caber na banda' } : {}) } };
  },

  remover_elementos: (t, a) => {
    if (!Array.isArray(a.caminhos) || a.caminhos.length === 0) throw new Recusa('caminhos não informados');
    const caminhos = a.caminhos.map(lerCaminho);
    caminhos.forEach((c) => exigirElemento(t, c));
    return { template: removerElementos(caminhos)(t), detalhes: { removidos: caminhos.length } };
  },

  definir_banda: (t, a) => {
    const caminho = lerBanda(a.banda);
    if (a.remover === true) return { template: removerBanda(t, caminho) };
    let atual = t;
    if (!obterBanda(atual, caminho)) atual = criarBanda(atual, caminho, typeof a.altura === 'number' ? a.altura : 20);
    const banda = obterBanda(atual, caminho)!;
    const patch: Partial<Band> = {};
    if (a.splitType !== undefined) {
      recusarSe(conferirValor(CATALOGO_PARA_IA.objetos.band.splitType!, a.splitType, 'splitType'));
      patch.splitType = a.splitType as Band['splitType'];
    }
    atual = comBanda(atual, caminho, (b) => {
      const novo: Band = { ...b, ...patch };
      if (a.printWhenExpression === '') delete novo.printWhenExpression;
      else if (typeof a.printWhenExpression === 'string') novo.printWhenExpression = a.printWhenExpression;
      return novo;
    });
    const detalhes: Record<string, unknown> = {};
    if (typeof a.altura === 'number') {
      recusarSe(conferirValor(CATALOGO_PARA_IA.objetos.band.height!, a.altura, 'altura'));
      atual = redimensionarBanda(caminho, a.altura)(atual);
      const final = obterBanda(atual, caminho)!.height;
      if (final !== Math.round(a.altura)) detalhes.aviso = `altura ajustada para ${final} (mínimo do conteúdo: ${alturaMinimaDaBanda(banda)})`;
    }
    return { template: atual, detalhes };
  },

  definir_grupo: (t, a) => {
    const nome = textoObrigatorio(a.nome, 'nome');
    let atual = t;
    const existe = atual.bands.groups.some((g) => g.name === nome);
    if (!existe) {
      atual = adicionarGrupo(nome, textoObrigatorio(a.expressao, 'expressao (obrigatória ao criar o grupo)'))(atual);
    } else if (typeof a.expressao === 'string') {
      atual = atualizarGrupo(nome, { expression: a.expressao })(atual);
    }
    if (typeof a.novaPagina === 'boolean') atual = atualizarGrupo(nome, { startNewPage: a.novaPagina ? true : undefined })(atual);
    if (a.opcoes_json !== undefined) {
      const opcoes = lerJson(a.opcoes_json, 'opcoes_json');
      recusarSe(conferirObjeto(OPCOES_DO_GRUPO, opcoes, 'opcoes', false));
      atual = atualizarGrupo(nome, opcoes)(atual);
    }
    for (const [arg, parte] of [['cabecalho', 'header'], ['rodape', 'footer']] as const) {
      const altura = a[arg];
      if (typeof altura !== 'number') continue;
      atual = {
        ...atual,
        bands: {
          ...atual.bands,
          groups: atual.bands.groups.map((g) => {
            if (g.name !== nome) return g;
            const novo = { ...g };
            if (altura <= 0) delete novo[parte];
            else novo[parte] = { ...(g[parte] ?? { splitType: 'Stretch', elements: [] }), height: Math.max(alturaMinimaDaBanda(g[parte] ?? { height: 0, splitType: 'Stretch', elements: [] }), Math.round(altura)) };
            return novo;
          }),
        },
      };
    }
    return { template: atual };
  },

  remover_grupo: (t, a) => {
    const nome = textoObrigatorio(a.nome, 'nome');
    if (!t.bands.groups.some((g) => g.name === nome)) throw new Recusa(`grupo "${nome}" não existe`);
    return { template: removerGrupo(nome)(t) };
  },

  adicionar_coluna_tabela: (t, a) => {
    const caminho = lerCaminho(a.caminho);
    const el = exigirElemento(t, caminho);
    if (el.kind !== 'table') throw new Recusa(`${chaveDoCaminho(caminho)} é ${el.kind}, não table`);
    const colecao = t.dataContract.fields.find((f) => f.name === el.datasetField && f.type === 'collection');
    if (!colecao) throw new Recusa(`a coleção "${el.datasetField}" da tabela não está no contrato`);
    const nome = textoObrigatorio(a.campo, 'campo');
    const campo = colecao.itemFields?.find((f) => f.name === nome);
    if (!campo) {
      throw new Recusa(`"${nome}" não é itemField de ${colecao.name} (há: ${(colecao.itemFields ?? []).map((f) => f.name).join(', ') || 'nenhum'}); declare com definir_campo e colecao`);
    }
    return { template: adicionarColunaDeTabela(caminho, campo)(t) };
  },

  definir_campo: (t, a) => {
    const nome = textoObrigatorio(a.nome, 'nome');
    recusarSe(conferirValor(CATALOGO_PARA_IA.objetos.field.type!, a.tipo, 'tipo'));
    const patch: FieldDecl = {
      name: nome,
      type: a.tipo as FieldDecl['type'],
      ...(typeof a.descricao === 'string' ? { description: a.descricao } : {}),
      ...(typeof a.obrigatorio === 'boolean' ? { required: a.obrigatorio } : {}),
    };
    const mesclar = (lista: FieldDecl[]): FieldDecl[] => {
      const atual = lista.find((f) => f.name === nome);
      if (!atual) return [...lista, patch.type === 'collection' ? { ...patch, itemFields: [] } : patch];
      return lista.map((f) => (f.name === nome ? { ...f, ...patch } : f));
    };
    if (typeof a.colecao === 'string' && a.colecao !== '') {
      const colecao = a.colecao;
      if (patch.type === 'collection') throw new Recusa('itemField não pode ser collection');
      if (!t.dataContract.fields.some((f) => f.name === colecao && f.type === 'collection')) {
        throw new Recusa(`"${colecao}" não é field collection do contrato (declare antes com tipo collection)`);
      }
      return {
        template: comContrato(t, (c) => ({
          ...c,
          fields: c.fields.map((f) => (f.name === colecao ? { ...f, itemFields: mesclar(f.itemFields ?? []) } : f)),
        })),
      };
    }
    return { template: comContrato(t, (c) => ({ ...c, fields: mesclar(c.fields) })) };
  },

  definir_parametro: (t, a) => {
    const nome = textoObrigatorio(a.nome, 'nome');
    recusarSe(conferirValor(CATALOGO_PARA_IA.objetos.parameter.type!, a.tipo, 'tipo'));
    const patch: ParamDecl = {
      name: nome,
      type: a.tipo as ParamDecl['type'],
      ...(typeof a.descricao === 'string' ? { description: a.descricao } : {}),
      ...(typeof a.obrigatorio === 'boolean' ? { required: a.obrigatorio } : {}),
      ...(typeof a.valorPadrao === 'string' ? { defaultValueExpression: a.valorPadrao } : {}),
    };
    return { template: comContrato(t, (c) => ({ ...c, parameters: substituirOuAcrescentar(c.parameters, patch) })) };
  },

  definir_variavel: (t, a) => {
    const nome = textoObrigatorio(a.nome, 'nome');
    const v = CATALOGO_PARA_IA.objetos.variable;
    recusarSe([
      ...conferirValor(v.type!, a.tipo, 'tipo'),
      ...conferirValor(v.calculation!, a.calculo, 'calculo'),
      ...conferirValor(v.resetType!, a.zerarEm, 'zerarEm'),
    ]);
    if (a.zerarEm === 'Group' && !t.bands.groups.some((g) => g.name === a.grupo)) {
      throw new Recusa(`zerarEm=Group exige um grupo existente em "grupo" (há: ${t.bands.groups.map((g) => g.name).join(', ') || 'nenhum'})`);
    }
    const nova: VariableDecl = {
      name: nome,
      type: a.tipo as VariableDecl['type'],
      calculation: a.calculo as VariableDecl['calculation'],
      ...(typeof a.expressao === 'string' ? { expression: a.expressao } : {}),
      ...(typeof a.zerarEm === 'string' ? { resetType: a.zerarEm as VariableDecl['resetType'] } : {}),
      ...(a.zerarEm === 'Group' ? { resetGroup: a.grupo as string } : {}),
      ...(typeof a.valorInicial === 'string' ? { initialValueExpression: a.valorInicial } : {}),
    };
    return { template: comContrato(t, (c) => ({ ...c, variables: substituirOuAcrescentar(c.variables, nova) })) };
  },

  remover_do_contrato: (t, a) => {
    const nome = textoObrigatorio(a.nome, 'nome');
    const remover = <T extends { name: string }>(lista: T[], rotulo: string): T[] => {
      if (!lista.some((x) => x.name === nome)) throw new Recusa(`${rotulo} "${nome}" não existe`);
      return lista.filter((x) => x.name !== nome);
    };
    const atualizar = (c: DataContract): DataContract => {
      switch (a.tipo) {
        case 'campo':
          if (typeof a.colecao === 'string' && a.colecao !== '') {
            const colecao = c.fields.find((f) => f.name === a.colecao);
            if (!colecao) throw new Recusa(`coleção "${a.colecao}" não existe`);
            return { ...c, fields: c.fields.map((f) => (f === colecao ? { ...f, itemFields: remover(f.itemFields ?? [], 'itemField') } : f)) };
          }
          return { ...c, fields: remover(c.fields, 'campo') };
        case 'parametro':
          return { ...c, parameters: remover(c.parameters, 'parâmetro') };
        case 'variavel':
          return { ...c, variables: remover(c.variables, 'variável') };
        default:
          throw new Recusa('tipo deve ser campo, parametro ou variavel');
      }
    };
    return { template: comContrato(t, atualizar), detalhes: { aviso: 'expressões que usavam este nome aparecem nos problemas' } };
  },

  definir_estilo: (t, a) => {
    const nome = textoObrigatorio(a.nome, 'nome');
    if (a.remover === true) {
      if (!t.styles.some((s) => s.name === nome)) throw new Recusa(`estilo "${nome}" não existe`);
      return { template: removerEstilo(nome)(t) };
    }
    const props = a.propriedades_json === undefined ? {} : lerJson(a.propriedades_json, 'propriedades_json');
    if ('name' in props) throw new Recusa('o nome vai em "nome", não nas propriedades');
    recusarSe(conferirObjeto({ ...CATALOGO_PARA_IA.objetos.style, ...CATALOGO_PARA_IA.objetos.styleDef }, props, 'estilo', false));
    let atual = t.styles.some((s) => s.name === nome) ? t : adicionarEstilo(nome)(t);
    atual = atualizarEstilo(nome, props)(atual);
    return { template: atual };
  },

  definir_pagina: (t, a) => {
    const props = lerJson(a.propriedades_json, 'propriedades_json');
    recusarSe(conferirObjeto('pageFormat', props, 'pagina', false));
    const patch = props as Partial<PageFormat>;
    const pagina = { ...t.pageFormat, ...patch };
    if (patch.columnWidth === undefined) {
      const util = pagina.pageWidth - pagina.leftMargin - pagina.rightMargin - pagina.columnSpacing * (pagina.columnCount - 1);
      patch.columnWidth = Math.floor(util / pagina.columnCount);
    }
    return { template: atualizarPagina(patch)(t), detalhes: { columnWidth: patch.columnWidth } };
  },

  validar_relatorio: (t) => ({ template: t }),
};

function substituirOuAcrescentar<T extends { name: string }>(lista: T[], item: T): T[] {
  return lista.some((x) => x.name === item.name) ? lista.map((x) => (x.name === item.name ? { ...x, ...item } : x)) : [...lista, item];
}

function criarBanda(t: ReportTemplate, caminho: CaminhoDeBanda, altura: number): ReportTemplate {
  const nova: Band = { height: Math.max(0, Math.round(altura)), splitType: 'Stretch', elements: [] };
  switch (caminho.tipo) {
    case 'secao':
      return { ...t, bands: { ...t.bands, [caminho.secao]: nova } };
    case 'detail':
      if (caminho.indice !== t.bands.detail.length) {
        throw new Recusa(`detail[${caminho.indice}] não existe; a próxima detail é detail[${t.bands.detail.length}]`);
      }
      return { ...t, bands: { ...t.bands, detail: [...t.bands.detail, nova] } };
    case 'grupo':
      throw new Recusa(`banda de grupo se cria com definir_grupo (grupo "${caminho.nome}")`);
  }
}

function removerBanda(t: ReportTemplate, caminho: CaminhoDeBanda): ReportTemplate {
  if (!obterBanda(t, caminho)) throw new Recusa('a banda não existe');
  switch (caminho.tipo) {
    case 'secao': {
      const bands = { ...t.bands };
      delete bands[caminho.secao];
      return { ...t, bands };
    }
    case 'detail':
      return { ...t, bands: { ...t.bands, detail: t.bands.detail.filter((_, i) => i !== caminho.indice) } };
    case 'grupo':
      throw new Recusa('para tirar o cabeçalho ou rodapé do grupo use definir_grupo com altura 0');
  }
}

function resumir(p: ParseError): ProblemaResumido {
  return { codigo: p.code, mensagem: p.message, caminho: p.path };
}

const chaveDoProblema = (p: ParseError) => `${p.code}|${p.path}|${p.message}`;

/**
 * Executa uma chamada do modelo. Nunca lança: recusa e erro inesperado voltam
 * como `ok: false` com o documento intacto.
 */
export function executarFerramenta(template: ReportTemplate, nome: string, argumentos: string): Execucao {
  const antes = validarDocumento(template);
  const recusa = (erro: string): Execucao => ({
    template,
    resultado: { ok: false, erro, novosProblemas: [], totalDeProblemas: antes.length, problemas: antes.slice(0, MAX_PROBLEMAS).map(resumir) },
  });
  if (!(NOMES_DAS_FERRAMENTAS as readonly string[]).includes(nome)) {
    return recusa(`ferramenta "${nome}" não existe`);
  }
  let args: Args;
  try {
    const lido: unknown = argumentos.trim() === '' ? {} : JSON.parse(argumentos);
    if (typeof lido !== 'object' || lido === null || Array.isArray(lido)) return recusa('argumentos devem ser um objeto JSON');
    args = lido as Args;
  } catch {
    return recusa('argumentos não são JSON válido');
  }
  let saida: Saida;
  try {
    saida = EXECUTORES[nome as NomeDaFerramenta](template, args);
  } catch (e) {
    return recusa(e instanceof Recusa ? e.message : `falha inesperada: ${e instanceof Error ? e.message : String(e)}`);
  }
  const depois = validarDocumento(saida.template);
  const jaHavia = new Set(antes.map(chaveDoProblema));
  return {
    template: saida.template,
    resultado: {
      ok: true,
      ...(saida.detalhes && Object.keys(saida.detalhes).length > 0 ? { detalhes: saida.detalhes } : {}),
      novosProblemas: depois.filter((p) => !jaHavia.has(chaveDoProblema(p))).slice(0, MAX_PROBLEMAS).map(resumir),
      totalDeProblemas: depois.length,
      problemas: depois.slice(0, MAX_PROBLEMAS).map(resumir),
    },
  };
}
