/**
 * Laço do turno do copiloto no navegador (ADR-029 D1-D3, D5; REP-29).
 *
 * O servidor é sem estado: a cada iteração o designer manda o histórico, o
 * contexto do relatório (REP-28), o catálogo (REP-25) e as declarações das
 * ferramentas (REP-27) para `POST /assist/conversa`, e lê o SSE:
 * `texto` (pedaço), `ferramenta` ({id,nome,argumentos}), `fim`
 * ({motivo,tokens,modelo,iteracao}) e `erro` ({codigo,mensagem}).
 *
 * Com `fim(ferramentas)`, executa cada chamada no documento aberto
 * (`executarFerramentaDaIa`, dentro do turno = um passo de desfazer), anexa os
 * resultados ao histórico e repete. O turno acaba com `concluido`, `limite`,
 * erro ou o botão Parar (AbortSignal). Nada aqui salva nem publica.
 */
import { VERSAO_DO_CATALOGO, resumoDoCatalogo } from '@archbase/reportlenz-jrxml-core';
import type { ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import type { StoreApi } from 'zustand/vanilla';
import type { ClienteDaApi } from '../api/cliente';
import type { DocumentoState } from '../store/documentoStore';
import { contextoDoRelatorio } from './contexto';
import type { NomeDaFerramenta, ResultadoDeFerramenta } from './ferramentas';
import { DECLARACOES_DAS_FERRAMENTAS } from './ferramentas';

// ---------------------------------------------------------------- protocolo

export interface Chamada {
  id: string;
  nome: string;
  argumentos: string;
}

/** Mensagem do histórico, no formato de `ConversaDoCopiloto.Mensagem` do starter. */
export type Mensagem =
  | { papel: 'usuario'; texto: string }
  | { papel: 'assistente'; texto: string; chamadas?: Chamada[] }
  | { papel: 'ferramenta'; idDaChamada: string; resultado: string };

export interface Fim {
  motivo: 'ferramentas' | 'concluido' | 'limite';
  tokens?: { entrada: number; saida: number };
  modelo?: string;
  iteracao?: number;
}

export type EventoDoServidor =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'ferramenta'; chamada: Chamada }
  | { tipo: 'fim'; fim: Fim }
  | { tipo: 'erro'; codigo: string; mensagem: string };

/** Erro do turno, com o código do servidor (IA_INDISPONIVEL, IA_LIMITE_EXCEDIDO…). */
export class ErroDoCopiloto extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

const texto = (v: unknown, padrao: string): string => (typeof v === 'string' ? v : padrao);

/** Lê um corpo SSE (`event:` + `data:`, blocos separados por linha em branco). */
export async function lerEventos(corpo: ReadableStream<Uint8Array>, aoEvento: (e: EventoDoServidor) => void): Promise<void> {
  const leitor = corpo.getReader();
  const decodificador = new TextDecoder();
  let resto = '';
  const despachar = (bloco: string) => {
    let nome = 'message';
    const dados: string[] = [];
    for (const linha of bloco.split(/\r?\n/)) {
      if (linha.startsWith('event:')) nome = linha.slice(6).trim();
      else if (linha.startsWith('data:')) dados.push(linha.slice(5).replace(/^ /, ''));
    }
    if (dados.length === 0) return;
    const d = JSON.parse(dados.join('\n')) as Record<string, unknown>;
    switch (nome) {
      case 'texto':
        aoEvento({ tipo: 'texto', texto: texto(d.texto, '') });
        break;
      case 'ferramenta':
        aoEvento({ tipo: 'ferramenta', chamada: { id: texto(d.id, ''), nome: texto(d.nome, ''), argumentos: texto(d.argumentos, '{}') } });
        break;
      case 'fim':
        aoEvento({ tipo: 'fim', fim: d as unknown as Fim });
        break;
      case 'erro':
        aoEvento({ tipo: 'erro', codigo: texto(d.codigo, 'IA_INDISPONIVEL'), mensagem: texto(d.mensagem, '') });
        break;
    }
  };
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) break;
    resto += decodificador.decode(value, { stream: true });
    const blocos = resto.split(/\r?\n\r?\n/);
    resto = blocos.pop() ?? '';
    blocos.forEach(despachar);
  }
  if (resto.trim()) despachar(resto);
}

// ---------------------------------------------------------------- turno

/** O que o painel mostra enquanto o turno anda. */
export type Progresso =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'acao'; chamada: Chamada; resultado: ResultadoDeFerramenta }
  | { tipo: 'iteracao'; fim: Fim };

export interface DesfechoDoTurno {
  motivo: 'concluido' | 'limite' | 'parado';
  historico: Mensagem[];
  /** O turno mudou o documento (há o que manter ou desfazer). */
  mudou: boolean;
  tokens: { entrada: number; saida: number };
  modelo?: string;
}

export interface OpcoesDoTurno {
  api: ClienteDaApi;
  documento: StoreApi<DocumentoState>;
  /** Histórico anterior (turnos já encerrados), sem a mensagem nova. */
  historico: Mensagem[];
  mensagem: string;
  sinal?: AbortSignal;
  aoProgresso?: (p: Progresso) => void;
  /** Subconjunto de ferramentas oferecidas ao modelo (ações rápidas, REP-30); padrão: todas. */
  ferramentas?: readonly NomeDaFerramenta[];
  /**
   * Recusa extra, antes de executar (ex.: "só propriedades vazias"): devolve o motivo ou null. Roda
   * no navegador, então vale mesmo que o modelo ignore a instrução da ação.
   */
  guarda?: (chamada: Chamada, template: ReportTemplate) => string | null;
}

const MENSAGENS_DE_ERRO: Record<string, string> = {
  IA_INDISPONIVEL: 'IA indisponível no momento (verifique a configuração do serviço). O editor segue funcionando.',
  IA_MODELO_SEM_FERRAMENTAS: 'O modelo configurado não aceita ferramentas (function calling). Ajuste REPORTLENZ_LLM_MODEL no serviço.',
  IA_LIMITE_EXCEDIDO: 'Limite de pedidos ao copiloto atingido. Tente de novo em instantes.',
  IA_REQUISICAO_INVALIDA: 'O pedido ao copiloto foi recusado pelo serviço.',
  CONTRACT_PULL_FORBIDDEN: 'A IA tentou embutir uma consulta (Pull), o que é proibido. Nada foi aplicado dessa resposta.',
};

export function mensagemDeErro(codigo: string, detalhe?: string): string {
  const base = MENSAGENS_DE_ERRO[codigo] ?? 'Falha no copiloto.';
  return detalhe && !MENSAGENS_DE_ERRO[codigo] ? `${base} ${detalhe}` : base;
}

async function erroDaResposta(resposta: Response): Promise<ErroDoCopiloto> {
  const corpo = (await resposta.json().catch(() => null)) as { codigo?: string; mensagem?: string } | null;
  const porStatus = resposta.status === 403 ? 'SEM_PERMISSAO' : resposta.status === 429 ? 'IA_LIMITE_EXCEDIDO' : 'IA_INDISPONIVEL';
  const codigo = corpo?.codigo ?? porStatus;
  const texto = codigo === 'SEM_PERMISSAO' ? 'Sem permissão para usar o copiloto (papel designer).' : mensagemDeErro(codigo, corpo?.mensagem);
  return new ErroDoCopiloto(codigo, texto);
}

function abortado(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

/**
 * Roda um turno inteiro. Sempre encerra o turno no store (mesmo com erro ou
 * Parar), para o desfazer ficar consistente; erros sobem como `ErroDoCopiloto`.
 */
export async function executarTurno(opcoes: OpcoesDoTurno): Promise<DesfechoDoTurno> {
  const { api, documento, sinal, aoProgresso } = opcoes;
  const permitidas = opcoes.ferramentas;
  const executarComGuarda = (chamada: Chamada): ResultadoDeFerramenta => {
    const st = documento.getState();
    const fora = permitidas && !(permitidas as readonly string[]).includes(chamada.nome)
      ? `a ferramenta ${chamada.nome} não está disponível nesta ação (use: ${permitidas.join(', ')})`
      : null;
    const motivo = fora ?? (st.template && opcoes.guarda ? opcoes.guarda(chamada, st.template) : null);
    if (motivo) {
      const problemas = st.problemas.slice(0, 15).map((p) => ({ codigo: p.code, mensagem: p.message, caminho: p.path }));
      return { ok: false, erro: motivo, novosProblemas: [], totalDeProblemas: st.problemas.length, problemas };
    }
    return st.executarFerramentaDaIa(chamada.nome, chamada.argumentos);
  };
  const historico: Mensagem[] = [...opcoes.historico, { papel: 'usuario', texto: opcoes.mensagem }];
  const tokens = { entrada: 0, saida: 0 };
  let modelo: string | undefined;
  const catalogo = resumoDoCatalogo();
  documento.getState().iniciarTurnoDaIa();
  try {
    for (;;) {
      if (sinal?.aborted) return { motivo: 'parado', historico, mudou: documento.getState().encerrarTurnoDaIa(), tokens, modelo };
      const estado = documento.getState();
      if (!estado.template) throw new ErroDoCopiloto('SEM_DOCUMENTO', 'Nenhum relatório aberto.');
      const contexto = contextoDoRelatorio(estado.template, {
        selecao: estado.selecao,
        problemas: estado.problemas,
        antesDoTurno: estado.turnoDaIa?.snapshotInicial,
      }).texto;
      const resposta = await api('/assist/conversa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
        body: JSON.stringify({
          mensagens: historico,
          contexto,
          catalogo,
          versaoDoCatalogo: VERSAO_DO_CATALOGO,
          ferramentas: permitidas ? DECLARACOES_DAS_FERRAMENTAS.filter((d) => permitidas.includes(d.nome)) : DECLARACOES_DAS_FERRAMENTAS,
        }),
        signal: sinal,
      });
      if (!resposta.ok || !resposta.body) throw await erroDaResposta(resposta);

      let texto = '';
      const chamadas: Chamada[] = [];
      let fim: Fim | null = null;
      let erro: ErroDoCopiloto | null = null;
      await lerEventos(resposta.body, (e) => {
        if (e.tipo === 'texto') {
          texto += e.texto;
          aoProgresso?.({ tipo: 'texto', texto: e.texto });
        } else if (e.tipo === 'ferramenta') chamadas.push(e.chamada);
        else if (e.tipo === 'fim') fim = e.fim;
        else erro = new ErroDoCopiloto(e.codigo, mensagemDeErro(e.codigo, e.mensagem));
      });
      const falha = erro as ErroDoCopiloto | null;
      if (falha) throw falha;
      const final = fim as Fim | null;
      if (!final) throw new ErroDoCopiloto('IA_INDISPONIVEL', 'A resposta da IA terminou no meio.');
      tokens.entrada += final.tokens?.entrada ?? 0;
      tokens.saida += final.tokens?.saida ?? 0;
      modelo = final.modelo ?? modelo;
      aoProgresso?.({ tipo: 'iteracao', fim: final });

      if (final.motivo !== 'ferramentas' || chamadas.length === 0) {
        if (texto) historico.push({ papel: 'assistente', texto });
        const mudou = documento.getState().encerrarTurnoDaIa();
        return { motivo: final.motivo === 'limite' ? 'limite' : 'concluido', historico, mudou, tokens, modelo };
      }

      historico.push({ papel: 'assistente', texto, chamadas });
      for (const chamada of chamadas) {
        const resultado = executarComGuarda(chamada);
        aoProgresso?.({ tipo: 'acao', chamada, resultado });
        historico.push({ papel: 'ferramenta', idDaChamada: chamada.id, resultado: JSON.stringify(resultado) });
      }
    }
  } catch (e) {
    const mudou = documento.getState().encerrarTurnoDaIa();
    if (abortado(e)) return { motivo: 'parado', historico, mudou, tokens, modelo };
    if (e instanceof ErroDoCopiloto) throw e;
    throw new ErroDoCopiloto('IA_INDISPONIVEL', `Serviço indisponível: ${e instanceof Error ? e.message : String(e)}`);
  }
}
