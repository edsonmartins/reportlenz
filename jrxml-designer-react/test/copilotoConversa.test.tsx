import { MantineProvider } from '@mantine/core';
import { REFERENCIA_FATURA } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import type { ClienteDaApi } from '../src/api/cliente';
import type { EventoDoServidor, Mensagem } from '../src/copiloto/conversa';
import { ErroDoCopiloto, executarTurno, lerEventos } from '../src/copiloto/conversa';
import { criarDocumentoStore, useDocumentoStore } from '../src/store/documentoStore';

/**
 * Copiloto no editor — laço do turno e painel (ADR-029 D1-D3, D5;
 * copiloto-no-editor/4.4 e 5.2), com o servidor simulado por respostas SSE.
 */

type Ev = [string, unknown];

/** Corpo SSE como o SseEmitter manda, picado em pedaços pequenos (fronteiras no meio das linhas). */
function corpoSse(eventos: Ev[]): ReadableStream<Uint8Array> {
  const texto = eventos.map(([nome, dados]) => `event:${nome}\ndata:${JSON.stringify(dados)}\n\n`).join('');
  const bytes = new TextEncoder().encode(texto);
  return new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
      c.close();
    },
  });
}

function respostaSse(eventos: Ev[]): Response {
  return { ok: true, status: 200, body: corpoSse(eventos), json: () => Promise.reject(new Error('sse')) } as unknown as Response;
}

function respostaJson(status: number, corpo: unknown): Response {
  return { ok: false, status, body: null, json: () => Promise.resolve(corpo) } as unknown as Response;
}

const inserirTitulo = JSON.stringify({
  banda: 'title',
  elemento_json: JSON.stringify({ kind: 'staticText', bounds: { x: 0, y: 0, width: 200, height: 20 }, text: 'Olá' }),
});

const rodadaComFerramenta: Ev[] = [
  ['texto', { texto: 'Vou inserir ' }],
  ['texto', { texto: 'o título.' }],
  ['ferramenta', { id: 'c1', nome: 'inserir_elemento', argumentos: inserirTitulo }],
  ['fim', { motivo: 'ferramentas', tokens: { entrada: 1000, saida: 50 }, modelo: 'modelo-teste', iteracao: 1 }],
];
const rodadaFinal: Ev[] = [
  ['texto', { texto: 'Pronto.' }],
  ['fim', { motivo: 'concluido', tokens: { entrada: 1200, saida: 10 }, modelo: 'modelo-teste', iteracao: 2 }],
];

function novoDocumento() {
  const documento = criarDocumentoStore();
  documento.getState().novoDocumento(structuredClone(REFERENCIA_FATURA));
  return documento;
}

describe('copiloto · leitor de SSE', () => {
  it('monta eventos com fronteiras de pedaço no meio das linhas', async () => {
    const eventos: EventoDoServidor[] = [];
    await lerEventos(corpoSse(rodadaComFerramenta), (e) => eventos.push(e));
    expect(eventos.map((e) => e.tipo)).toEqual(['texto', 'texto', 'ferramenta', 'fim']);
    expect(eventos[2]).toEqual({ tipo: 'ferramenta', chamada: { id: 'c1', nome: 'inserir_elemento', argumentos: inserirTitulo } });
  });
});

describe('copiloto · turno', () => {
  it('executa as ferramentas, devolve os resultados ao servidor e o turno vira um desfazer só', async () => {
    const documento = novoDocumento();
    const original = documento.getState().template;
    const api = vi.fn<ClienteDaApi>().mockResolvedValueOnce(respostaSse(rodadaComFerramenta)).mockResolvedValueOnce(respostaSse(rodadaFinal));
    const progresso: string[] = [];

    const fim = await executarTurno({ api, documento, historico: [], mensagem: 'põe um título', aoProgresso: (p) => progresso.push(p.tipo) });

    expect(fim).toMatchObject({ motivo: 'concluido', mudou: true, tokens: { entrada: 2200, saida: 60 }, modelo: 'modelo-teste' });
    expect(progresso).toEqual(['texto', 'texto', 'iteracao', 'acao', 'texto', 'iteracao']);
    expect(documento.getState().template?.bands.title?.elements.at(-1)).toMatchObject({ kind: 'staticText', text: 'Olá' });

    // 1ª requisição: mensagem do usuário, contexto, catálogo e as 15 ferramentas.
    const primeiro = JSON.parse(api.mock.calls[0]![1]!.body as string) as {
      mensagens: Mensagem[]; contexto: string; catalogo: string; versaoDoCatalogo: string; ferramentas: unknown[];
    };
    expect(api.mock.calls[0]![0]).toBe('/assist/conversa');
    expect(primeiro.mensagens).toEqual([{ papel: 'usuario', texto: 'põe um título' }]);
    expect(primeiro.contexto).toContain('BANDAS');
    expect(primeiro.catalogo.length).toBeGreaterThan(1000);
    expect(primeiro.versaoDoCatalogo).toMatch(/^[0-9a-f]{16}$/);
    expect(primeiro.ferramentas).toHaveLength(15);

    // 2ª: histórico com a chamada e o resultado; contexto já com o elemento novo.
    const segundo = JSON.parse(api.mock.calls[1]![1]!.body as string) as { mensagens: Mensagem[]; contexto: string };
    expect(segundo.mensagens.map((m) => m.papel)).toEqual(['usuario', 'assistente', 'ferramenta']);
    const res = segundo.mensagens[2] as Extract<Mensagem, { papel: 'ferramenta' }>;
    expect(res.idDaChamada).toBe('c1');
    expect(JSON.parse(res.resultado)).toMatchObject({ ok: true });
    expect(segundo.contexto).toContain('text="Olá"');

    expect(fim.historico.at(-1)).toEqual({ papel: 'assistente', texto: 'Pronto.' });
    expect(documento.getState().passado).toHaveLength(1);
    expect(documento.getState().desfazerTurnoDaIa()).toBe(true);
    expect(documento.getState().template).toBe(original);
  });

  it('falha antes do stream vira ErroDoCopiloto com o código, e o turno fica encerrado', async () => {
    const documento = novoDocumento();
    const api = vi.fn<ClienteDaApi>().mockResolvedValue(respostaJson(422, { codigo: 'IA_MODELO_SEM_FERRAMENTAS', mensagem: 'x' }));
    await expect(executarTurno({ api, documento, historico: [], mensagem: 'oi' })).rejects.toMatchObject({
      codigo: 'IA_MODELO_SEM_FERRAMENTAS',
      message: expect.stringMatching(/function calling/) as unknown,
    });
    expect(documento.getState().turnoDaIa).toBeNull();
    expect(documento.getState().passado).toEqual([]);
  });

  it('erro no meio do stream (anti-Pull) não aplica a resposta; o que veio antes pode ser desfeito', async () => {
    const documento = novoDocumento();
    const original = documento.getState().template;
    const api = vi.fn<ClienteDaApi>()
      .mockResolvedValueOnce(respostaSse(rodadaComFerramenta))
      .mockResolvedValueOnce(respostaSse([['erro', { codigo: 'CONTRACT_PULL_FORBIDDEN', mensagem: 'queryString' }]]));
    const erro = await executarTurno({ api, documento, historico: [], mensagem: 'lista clientes' }).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroDoCopiloto);
    expect((erro as ErroDoCopiloto).codigo).toBe('CONTRACT_PULL_FORBIDDEN');
    expect(documento.getState().turnoDaIa).toBeNull();
    expect(documento.getState().desfazerTurnoDaIa()).toBe(true);
    expect(documento.getState().template).toBe(original);
  });

  it('limite de rodadas encerra o turno com motivo limite', async () => {
    const documento = novoDocumento();
    const api = vi.fn<ClienteDaApi>().mockResolvedValue(respostaSse([['fim', { motivo: 'limite', iteracao: 8 }]]));
    const fim = await executarTurno({ api, documento, historico: [], mensagem: 'monta tudo' });
    expect(fim).toMatchObject({ motivo: 'limite', mudou: false });
  });

  it('Parar (AbortSignal) encerra sem nova requisição', async () => {
    const documento = novoDocumento();
    const ac = new AbortController();
    const api = vi.fn<ClienteDaApi>().mockImplementation(() => {
      ac.abort();
      return Promise.resolve(respostaSse(rodadaComFerramenta));
    });
    const fim = await executarTurno({ api, documento, historico: [], mensagem: 'oi', sinal: ac.signal });
    expect(fim.motivo).toBe('parado');
    expect(fim.mudou).toBe(true);
    expect(api).toHaveBeenCalledTimes(1);
  });
});

describe('copiloto · painel', () => {
  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useDocumentoStore.getState().novoDocumento(structuredClone(REFERENCIA_FATURA));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('conversa, mostra as ações aplicadas e "Desfazer o turno" volta o relatório', async () => {
    const original = useDocumentoStore.getState().template;
    const fetchMock = vi.fn().mockResolvedValueOnce(respostaSse(rodadaComFerramenta)).mockResolvedValueOnce(respostaSse(rodadaFinal));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: '💬 Copiloto' }));
    fireEvent.change(screen.getByLabelText('Mensagem ao copiloto'), { target: { value: 'põe um título' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    await waitFor(() => expect(screen.getByTestId('copiloto-revisao')).toBeInTheDocument());
    expect(screen.getByTestId('copiloto-usuario')).toHaveTextContent('põe um título');
    expect(screen.getByTestId('copiloto-acao')).toHaveTextContent('✓ Inseriu elemento · title');
    expect(screen.getByText(/Pronto\./)).toBeInTheDocument();
    expect(useDocumentoStore.getState().template).not.toBe(original);

    fireEvent.click(screen.getByRole('button', { name: 'Desfazer o turno' }));
    expect(useDocumentoStore.getState().template).toBe(original);
    expect(screen.getByTestId('copiloto-aviso')).toHaveTextContent(/Turno desfeito/);
  });

  it('IA indisponível aparece como aviso e o editor segue', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respostaJson(503, { codigo: 'IA_INDISPONIVEL', mensagem: 'sem chave' })));
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: '💬 Copiloto' }));
    fireEvent.change(screen.getByLabelText('Mensagem ao copiloto'), { target: { value: 'oi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(screen.getByTestId('copiloto-aviso')).toHaveTextContent(/IA indisponível/));
    expect(screen.queryByTestId('copiloto-revisao')).toBeNull();
  });
});
