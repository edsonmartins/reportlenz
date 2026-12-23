/**
 * Ações rápidas do copiloto (ADR-029 D9; copiloto-no-editor/4.5, REP-30).
 *
 * Cada ação é um turno comum do copiloto, com mensagem pronta, um subconjunto
 * de ferramentas e, quando a ação promete um limite, uma GUARDA que o garante
 * no navegador, valha o que valer a obediência do modelo:
 * - corrigir problemas: todas as ferramentas, só com problemas no checker;
 * - sugerir propriedades: só `definir_propriedades` no elemento selecionado e
 *   só em propriedades VAZIAS (recusa sobrescrever);
 * - explicar: nenhuma ferramenta de edição (só `validar_relatorio`);
 * - gerar expressão: só a `expression` do elemento selecionado (substitui o
 *   GerarExpressaoIA como ação dentro do painel).
 */
import { propriedadeDoElemento } from '@archbase/reportlenz-jrxml-core';
import type { Element, ParseError, ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import type { CaminhoDeElemento } from '../store/documentoStore';
import { chaveDoCaminho, obterBanda } from '../store/documentoStore';
import type { Chamada } from './conversa';
import type { NomeDaFerramenta } from './ferramentas';

export type IdDaAcao = 'corrigir' | 'sugerir' | 'explicar' | 'expressao';

export interface EstadoParaAcoes {
  template: ReportTemplate;
  selecao: CaminhoDeElemento[];
  problemas: ParseError[];
}

export interface PedidoDaAcao {
  mensagem: string;
  /** Texto curto que aparece no histórico do painel no lugar da mensagem longa. */
  resumo: string;
  ferramentas?: readonly NomeDaFerramenta[];
  guarda?: (chamada: Chamada, template: ReportTemplate) => string | null;
}

export interface AcaoRapida {
  id: IdDaAcao;
  rotulo: string;
  dica: string;
  /** null = disponível; texto = por que não. */
  indisponivel: (e: EstadoParaAcoes) => string | null;
  /** A ação de expressão pede uma descrição ao usuário (`texto`). */
  pedeTexto?: boolean;
  montar: (e: EstadoParaAcoes, texto?: string) => PedidoDaAcao;
}

function selecionado(e: EstadoParaAcoes): { caminho: CaminhoDeElemento; chave: string; elemento: Element } | null {
  if (e.selecao.length !== 1) return null;
  const caminho = e.selecao[0]!;
  const elemento = obterBanda(e.template, caminho.banda)?.elements[caminho.indice];
  return elemento ? { caminho, chave: chaveDoCaminho(caminho), elemento } : null;
}

function argumentos(chamada: Chamada): Record<string, unknown> | null {
  try {
    const a: unknown = JSON.parse(chamada.argumentos);
    return typeof a === 'object' && a !== null && !Array.isArray(a) ? (a as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function propriedadesDaChamada(a: Record<string, unknown>): Record<string, unknown> | null {
  if (typeof a.propriedades_json !== 'string') return null;
  try {
    const p: unknown = JSON.parse(a.propriedades_json);
    return typeof p === 'object' && p !== null && !Array.isArray(p) ? (p as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Guarda comum: a chamada mexe só no elemento selecionado (`chave`). */
function noElemento(chave: string, a: Record<string, unknown> | null): string | null {
  if (!a) return 'argumentos inválidos';
  return a.caminho === chave ? null : `nesta ação só o elemento selecionado (${chave}) pode mudar`;
}

export const ACOES_RAPIDAS: readonly AcaoRapida[] = [
  {
    id: 'corrigir',
    rotulo: 'Corrigir problemas',
    dica: 'A IA corrige os erros apontados no painel Problemas, sem mexer no resto',
    indisponivel: (e) => (e.problemas.length === 0 ? 'o relatório não tem problemas' : null),
    montar: (e) => ({
      resumo: `Corrigir os ${e.problemas.length} problema(s) do relatório`,
      mensagem:
        'Corrija os problemas de validação listados em PROBLEMAS no relatório aberto. Mexa só no necessário ' +
        'para cada problema e não altere o resto. Se algum exigir uma decisão minha (por exemplo, o tipo de ' +
        'um campo novo no contrato), pergunte em vez de supor.',
    }),
  },
  {
    id: 'sugerir',
    rotulo: 'Sugerir propriedades',
    dica: 'Preenche só as propriedades VAZIAS do elemento selecionado; as que já têm valor não mudam',
    indisponivel: (e) => (selecionado(e) ? null : 'selecione um elemento'),
    montar: (e) => {
      const s = selecionado(e)!;
      return {
        resumo: `Sugerir propriedades vazias de ${s.chave}`,
        mensagem:
          `Sugira e aplique valores para as propriedades que estão VAZIAS no elemento ${s.chave} ` +
          `(${s.elemento.kind}), com base no catálogo e no resto do relatório (estilos, alinhamento dos ` +
          'vizinhos, formatos do contrato). Não altere propriedades que já têm valor. Diga o que preencheu e por quê.',
        ferramentas: ['definir_propriedades', 'validar_relatorio'],
        guarda: (chamada, template) => {
          if (chamada.nome !== 'definir_propriedades') return null;
          const a = argumentos(chamada);
          const fora = noElemento(s.chave, a);
          if (fora) return fora;
          const atual = obterBanda(template, s.caminho.banda)?.elements[s.caminho.indice] as Record<string, unknown> | undefined;
          const props = propriedadesDaChamada(a!);
          if (!atual || !props) return 'propriedades_json inválido';
          const ocupadas = Object.entries(props).flatMap(([k, v]) => {
            if (k === 'style' && typeof v === 'object' && v !== null) {
              const estilo = (atual.style ?? {}) as Record<string, unknown>;
              return Object.keys(v).filter((sub) => estilo[sub] !== undefined).map((sub) => `style.${sub}`);
            }
            return atual[k] !== undefined ? [k] : [];
          });
          return ocupadas.length > 0
            ? `nesta ação só propriedades vazias podem ser definidas; já têm valor: ${ocupadas.join(', ')}`
            : null;
        },
      };
    },
  },
  {
    id: 'explicar',
    rotulo: 'Explicar o relatório',
    dica: 'Explica o que o relatório imprime e de onde vem cada dado, sem alterar nada',
    indisponivel: () => null,
    montar: () => ({
      resumo: 'Explicar o relatório',
      mensagem:
        'Explique este relatório em linguagem simples para quem vai mantê-lo: o que ele imprime, de onde ' +
        'vem cada dado (campos, parâmetros e variáveis do contrato), como bandas e grupos se organizam, e ' +
        'aponte riscos ou problemas. Não altere nada.',
      ferramentas: ['validar_relatorio'],
    }),
  },
  {
    id: 'expressao',
    rotulo: 'Gerar expressão',
    dica: 'Descreva o valor em português; a IA escreve a expressão do elemento selecionado com o contrato',
    pedeTexto: true,
    indisponivel: (e) => {
      const s = selecionado(e);
      if (!s) return 'selecione um elemento';
      return propriedadeDoElemento(s.elemento.kind, 'expression') ? null : `${s.elemento.kind} não tem expressão`;
    },
    montar: (e, texto = '') => {
      const s = selecionado(e)!;
      return {
        resumo: `Expressão de ${s.chave}: ${texto}`,
        mensagem:
          `Gere a expressão JasperReports do elemento ${s.chave} (${s.elemento.kind}) para: ${texto}. ` +
          'Use só o que existe no contrato; se faltar um dado, diga qual em vez de inventar. Aplique com ' +
          'definir_propriedades só na propriedade expression e explique a expressão em uma frase.',
        ferramentas: ['definir_propriedades', 'validar_relatorio'],
        guarda: (chamada) => {
          if (chamada.nome !== 'definir_propriedades') return null;
          const a = argumentos(chamada);
          const fora = noElemento(s.chave, a);
          if (fora) return fora;
          const props = propriedadesDaChamada(a!);
          const chaves = props ? Object.keys(props) : [];
          return chaves.length === 1 && chaves[0] === 'expression'
            ? null
            : 'nesta ação só a propriedade expression pode mudar';
        },
      };
    },
  },
];
