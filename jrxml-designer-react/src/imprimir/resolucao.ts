/**
 * Resolução de parâmetros no cliente (ADR-028 §3): as camadas 1 a 4 para
 * MOSTRAR e decidir o que perguntar. O servidor reaplica tudo (inclusive as
 * constantes fixas, por cima) e é a única autoridade: aqui é só a prévia.
 */
import type { ParametroDoTipo, TipoDeDocumento } from '../galeria/tiposDeDocumento';

export type Valores = Record<string, unknown>;

/** Modelo vinculado como `GET /documentos/{tipo}` devolve. */
export interface ModeloVinculado {
  codename: string;
  padrao: boolean;
  global: boolean;
  versao: number | null;
  valido: boolean;
  problemas: string[];
  constantes: { parametro: string; valor: unknown; fixa: boolean }[];
}

export interface TipoComModelos extends TipoDeDocumento {
  modelos: ModeloVinculado[];
}

export interface EntradaDaTela {
  /** Travados: valem para esta execução e não aparecem como campo editável. */
  parametros?: Valores;
  /** Sugeridos: preenchem o formulário; o usuário pode trocar. */
  valoresIniciais?: Valores;
}

const vazio = (v: unknown) => v === undefined || v === null || v === '';

/** Constantes fixas do modelo: impostas pelo servidor, mostradas como informação. */
export function fixas(modelo: ModeloVinculado): Valores {
  return Object.fromEntries(modelo.constantes.filter((c) => c.fixa).map((c) => [c.parametro, c.valor]));
}

/** Camadas 1–3 (padrão → constante não fixa → tela) + fixas por cima, para exibir. */
export function resolver(tipo: TipoDeDocumento, modelo: ModeloVinculado, tela: EntradaDaTela): Valores {
  const valores: Valores = {};
  for (const p of tipo.parametros) {
    if (!vazio(p.padrao)) valores[p.nome] = p.padrao;
  }
  for (const c of modelo.constantes) {
    if (!c.fixa) valores[c.parametro] = c.valor;
  }
  for (const [nome, valor] of Object.entries({ ...tela.valoresIniciais, ...tela.parametros })) {
    if (!vazio(valor)) valores[nome] = valor;
  }
  return { ...valores, ...fixas(modelo) };
}

/**
 * O que o diálogo pergunta: obrigatório sem valor, marcado `solicitar` ou
 * sugerido pela tela (`valoresIniciais`: o usuário pode trocar) — nunca o
 * travado pela tela nem a constante fixa. Na ordem do tipo.
 */
export function aPerguntar(tipo: TipoDeDocumento, modelo: ModeloVinculado, tela: EntradaDaTela, valores: Valores): ParametroDoTipo[] {
  const travados = new Set(Object.keys(tela.parametros ?? {}).filter((n) => !vazio(tela.parametros?.[n])));
  const fixados = new Set(Object.keys(fixas(modelo)));
  const sugeridos = new Set(Object.keys(tela.valoresIniciais ?? {}));
  return tipo.parametros.filter(
    (p) =>
      !travados.has(p.nome) &&
      !fixados.has(p.nome) &&
      (p.solicitar || sugeridos.has(p.nome) || (p.obrigatorio && vazio(valores[p.nome]))),
  );
}

/** Os parâmetros em grupos, na ordem do primeiro de cada grupo; sem grupo = "" (primeiro). */
export function agrupar(parametros: ParametroDoTipo[]): { grupo: string; parametros: ParametroDoTipo[] }[] {
  const grupos: { grupo: string; parametros: ParametroDoTipo[] }[] = [];
  for (const p of parametros) {
    const nome = p.grupo ?? '';
    let g = grupos.find((x) => x.grupo === nome);
    if (!g) {
      g = { grupo: nome, parametros: [] };
      grupos.push(g);
    }
    g.parametros.push(p);
  }
  return grupos;
}

/**
 * Violações locais (prévia do 422): obrigatório vazio e texto acima do
 * limite. Conversão de tipo e listas ficam com o servidor.
 */
export function violacoesLocais(perguntados: ParametroDoTipo[], valores: Valores): Record<string, string> {
  const erros: Record<string, string> = {};
  for (const p of perguntados) {
    const v = valores[p.nome];
    if (p.obrigatorio && vazio(v)) erros[p.nome] = 'obrigatório';
    else if (typeof v === 'string' && p.tamanhoMaximo !== undefined && v.length > p.tamanhoMaximo) {
      erros[p.nome] = `até ${p.tamanhoMaximo} caracteres`;
    }
  }
  return erros;
}

/** O que vai ao servidor: tudo menos as constantes fixas (ele as impõe) e os vazios. */
export function paraEnviar(valores: Valores, modelo: ModeloVinculado): Valores {
  const fixados = new Set(Object.keys(fixas(modelo)));
  return Object.fromEntries(Object.entries(valores).filter(([n, v]) => !fixados.has(n) && !vazio(v)));
}

/** Modelos executáveis, o padrão primeiro. */
export function modelosUsaveis(tipo: TipoComModelos): ModeloVinculado[] {
  return [...tipo.modelos].filter((m) => m.valido).sort((a, b) => Number(b.padrao) - Number(a.padrao));
}

/** Parâmetros que o usuário pode alterar: todos menos os travados pela tela e as constantes fixas. */
export function editaveis(tipo: TipoDeDocumento, modelo: ModeloVinculado, tela: EntradaDaTela): ParametroDoTipo[] {
  const travados = new Set(Object.keys(tela.parametros ?? {}).filter((n) => !vazio(tela.parametros?.[n])));
  const fixados = new Set(Object.keys(fixas(modelo)));
  return tipo.parametros.filter((p) => !travados.has(p.nome) && !fixados.has(p.nome));
}
