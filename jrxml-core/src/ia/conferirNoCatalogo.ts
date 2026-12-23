/**
 * Conferência contra o catálogo para a IA (ADR-029 D4, REP-27): as
 * ferramentas do copiloto recusam elemento, propriedade ou valor que não
 * existe no subconjunto ANTES de mexer no documento. Devolve a lista de
 * motivos (vazia = ok), em português, para voltar ao modelo.
 */
import { CATALOGO_PARA_IA, eKindDoCatalogo, propriedadeDoElemento } from './catalogoParaIa.js';
import type { DescricaoDePropriedade, NomeDeObjeto } from './catalogoParaIa.js';

type Props = Record<string, DescricaoDePropriedade>;

function eObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Confere um valor contra a descrição da propriedade (tipo, enum, aninhados). */
export function conferirValor(p: DescricaoDePropriedade, valor: unknown, caminho: string): string[] {
  if (valor === undefined) return [];
  switch (p.tipo) {
    case 'texto':
    case 'expressao':
      return typeof valor === 'string' ? [] : [`${caminho}: esperado texto`];
    case 'cor':
      return typeof valor === 'string' && /^#[0-9a-fA-F]{6}$/.test(valor) ? [] : [`${caminho}: cor no formato #RRGGBB`];
    case 'booleano':
      return typeof valor === 'boolean' ? [] : [`${caminho}: esperado true ou false`];
    case 'numero':
      if (typeof valor !== 'number' || !Number.isFinite(valor)) return [`${caminho}: esperado número`];
      return p.minimo !== undefined && valor < p.minimo ? [`${caminho}: mínimo ${p.minimo}`] : [];
    case 'enum':
      return typeof valor === 'string' && p.valores.includes(valor)
        ? []
        : [`${caminho}: ${JSON.stringify(valor)} não é um valor aceito (${p.valores.join('|')})`];
    case 'objeto':
      return conferirObjeto(p.objeto, valor, caminho);
    case 'lista':
      if (!Array.isArray(valor)) return [`${caminho}: esperado lista`];
      return valor.flatMap((item, i) => conferirItem(p.de, item, `${caminho}[${i}]`));
  }
}

function conferirItem(de: NomeDeObjeto | 'element' | 'coluna' | 'texto', item: unknown, caminho: string): string[] {
  if (de === 'texto') return typeof item === 'string' ? [] : [`${caminho}: esperado texto`];
  if (de === 'element') return conferirElemento(item, caminho);
  if (de === 'coluna') return conferirObjeto('tableColumn', item, caminho);
  return conferirObjeto(de, item, caminho);
}

/** Confere um objeto aninhado (bounds, style, pen, banda…) contra o catálogo. */
export function conferirObjeto(objeto: NomeDeObjeto | Props, valor: unknown, caminho: string, exigirObrigatorias = true): string[] {
  const props: Props = typeof objeto === 'string' ? CATALOGO_PARA_IA.objetos[objeto] : objeto;
  if (!eObjeto(valor)) return [`${caminho}: esperado objeto`];
  const motivos: string[] = [];
  for (const [chave, v] of Object.entries(valor)) {
    const p = props[chave];
    if (!p) {
      motivos.push(`${caminho}.${chave}: propriedade inexistente (aceitas: ${Object.keys(props).join(', ')})`);
      continue;
    }
    motivos.push(...conferirValor(p, v, `${caminho}.${chave}`));
  }
  if (exigirObrigatorias) {
    for (const [chave, p] of Object.entries(props)) {
      if (p.obrigatoria && valor[chave] === undefined) {
        motivos.push(`${caminho}.${chave}: obrigatória`);
      }
    }
  }
  return motivos;
}

/** Confere um elemento inteiro: kind, propriedades, valores e obrigatórias. */
export function conferirElemento(elemento: unknown, caminho = 'elemento'): string[] {
  if (!eObjeto(elemento)) return [`${caminho}: esperado objeto`];
  const kind = elemento.kind;
  if (typeof kind !== 'string' || !eKindDoCatalogo(kind)) {
    return [`${caminho}.kind: ${JSON.stringify(kind)} não existe (aceitos: ${Object.keys(CATALOGO_PARA_IA.elementos).join(', ')})`];
  }
  const motivos: string[] = [];
  for (const [chave, v] of Object.entries(elemento)) {
    if (chave === 'kind') continue;
    motivos.push(...conferirPropriedade(kind, chave, v, `${caminho}.${chave}`));
  }
  const obrigatorias = {
    ...CATALOGO_PARA_IA.base,
    ...(CATALOGO_PARA_IA.elementos[kind].propriedades as Props),
  };
  for (const [chave, p] of Object.entries(obrigatorias)) {
    if (p.obrigatoria && elemento[chave] === undefined) motivos.push(`${caminho}.${chave}: obrigatória em ${kind}`);
  }
  return motivos;
}

/** Confere uma propriedade de um kind (própria ou da base). */
export function conferirPropriedade(kind: string, nome: string, valor: unknown, caminho = nome): string[] {
  const p = propriedadeDoElemento(kind, nome);
  if (!p) {
    const aceitas = eKindDoCatalogo(kind)
      ? [...Object.keys(CATALOGO_PARA_IA.base), ...Object.keys(CATALOGO_PARA_IA.elementos[kind].propriedades)]
      : [];
    return [`${caminho}: ${kind} não tem essa propriedade${aceitas.length ? ` (aceitas: ${aceitas.join(', ')})` : ''}`];
  }
  return conferirValor(p, valor, caminho);
}
