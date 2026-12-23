import { MantineProvider } from '@mantine/core';
import type { ParseError, ReportTemplate } from '@archbase/reportlenz-jrxml-core';
import { REFERENCIA_FATURA } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import type { ClienteDaApi } from '../src/api/cliente';
import type { AcaoRapida, EstadoParaAcoes, IdDaAcao } from '../src/copiloto/acoesRapidas';
import { ACOES_RAPIDAS } from '../src/copiloto/acoesRapidas';
import type { Chamada } from '../src/copiloto/conversa';
import { executarTurno } from '../src/copiloto/conversa';
import type { CaminhoDeElemento } from '../src/store/documentoStore';
import { criarDocumentoStore, useDocumentoStore } from '../src/store/documentoStore';

/** Ações rápidas do copiloto (ADR-029 D9; copiloto-no-editor/4.5). */

const fatura = (): ReportTemplate => structuredClone(REFERENCIA_FATURA);
const acao = (id: IdDaAcao): AcaoRapida => ACOES_RAPIDAS.find((a) => a.id === id)!;
const nomeDoCliente: CaminhoDeElemento = { banda: { tipo: 'detail', indice: 0 }, indice: 0 }; // textField com blankWhenNull e style
const linhaDoTitulo: CaminhoDeElemento = { banda: { tipo: 'secao', secao: 'title' }, indice: 2 }; // line
const problema: ParseError = { code: 'EXPR_UNKNOWN_REF', message: '$F{x}', path: 'x' };

function estado(selecao: CaminhoDeElemento[] = [], problemas: ParseError[] = []): EstadoParaAcoes {
  return { template: fatura(), selecao, problemas };
}

const definir = (caminho: string, props: unknown): Chamada => ({
  id: 'c',
  nome: 'definir_propriedades',
  argumentos: JSON.stringify({ caminho, propriedades_json: JSON.stringify(props) }),
});

type Ev = [string, unknown];
function respostaSse(eventos: Ev[]): Response {
  const bytes = new TextEncoder().encode(eventos.map(([n, d]) => `event:${n}\ndata:${JSON.stringify(d)}\n\n`).join(''));
  const body = new ReadableStream<Uint8Array>({ start: (c) => { c.enqueue(bytes); c.close(); } });
  return { ok: true, status: 200, body, json: () => Promise.reject(new Error('sse')) } as unknown as Response;
}
const concluido: Ev[] = [['texto', { texto: 'Explicado.' }], ['fim', { motivo: 'concluido', tokens: { entrada: 1, saida: 1 } }]];

describe('copiloto · ações rápidas — disponibilidade', () => {
  it('cada ação diz por que não está disponível', () => {
    expect(acao('corrigir').indisponivel(estado())).toMatch(/não tem problemas/);
    expect(acao('corrigir').indisponivel(estado([], [problema]))).toBeNull();
    expect(acao('sugerir').indisponivel(estado())).toMatch(/selecione/);
    expect(acao('sugerir').indisponivel(estado([nomeDoCliente, linhaDoTitulo]))).toMatch(/selecione/);
    expect(acao('sugerir').indisponivel(estado([nomeDoCliente]))).toBeNull();
    expect(acao('expressao').indisponivel(estado([linhaDoTitulo]))).toMatch(/line não tem expressão/);
    expect(acao('expressao').indisponivel(estado([nomeDoCliente]))).toBeNull();
    expect(acao('explicar').indisponivel(estado())).toBeNull();
  });

  it('explicar não oferece ferramenta de edição', () => {
    expect(acao('explicar').montar(estado()).ferramentas).toEqual(['validar_relatorio']);
  });
});

describe('copiloto · ações rápidas — guardas', () => {
  it('sugerir: só propriedades vazias e só no elemento selecionado', () => {
    const { guarda } = acao('sugerir').montar(estado([nomeDoCliente]));
    const t = fatura();
    expect(guarda!(definir('detail[0]/0', { pattern: '@' }), t)).toBeNull();
    expect(guarda!(definir('detail[0]/0', { style: { fontSize: 9 } }), t)).toBeNull();
    expect(guarda!(definir('detail[0]/0', { blankWhenNull: false }), t)).toMatch(/já têm valor: blankWhenNull/);
    expect(guarda!(definir('detail[0]/0', { style: { bold: false } }), t)).toMatch(/style\.bold/);
    expect(guarda!(definir('title/0', { pattern: '@' }), t)).toMatch(/só o elemento selecionado \(detail\[0\]\/0\)/);
    expect(guarda!({ id: 'v', nome: 'validar_relatorio', argumentos: '{}' }, t)).toBeNull();
  });

  it('gerar expressão: só a expression do selecionado', () => {
    const pedido = acao('expressao').montar(estado([nomeDoCliente]), 'nome em maiúsculas');
    expect(pedido.mensagem).toContain('detail[0]/0 (textField) para: nome em maiúsculas');
    expect(pedido.guarda!(definir('detail[0]/0', { expression: '$F{cliente_nome}.toUpperCase()' }), fatura())).toBeNull();
    expect(pedido.guarda!(definir('detail[0]/0', { expression: '1', pattern: '@' }), fatura())).toMatch(/só a propriedade expression/);
  });
});

describe('copiloto · turno com subconjunto e guarda', () => {
  it('declara só as ferramentas da ação e recusa as outras sem mexer no documento', async () => {
    const documento = criarDocumentoStore();
    documento.getState().novoDocumento(fatura());
    const original = documento.getState().template;
    const api = vi.fn<ClienteDaApi>()
      .mockResolvedValueOnce(respostaSse([
        ['ferramenta', { id: 'c1', nome: 'remover_elementos', argumentos: JSON.stringify({ caminhos: ['title/0'] }) }],
        ['ferramenta', { id: 'c2', nome: 'definir_propriedades', argumentos: JSON.stringify({ caminho: 'detail[0]/0', propriedades_json: JSON.stringify({ blankWhenNull: false }) }) }],
        ['fim', { motivo: 'ferramentas' }],
      ]))
      .mockResolvedValueOnce(respostaSse(concluido));
    const pedido = acao('sugerir').montar({ template: original!, selecao: [nomeDoCliente], problemas: [] });
    const resultados: Array<{ ok: boolean; erro?: string }> = [];

    const fim = await executarTurno({
      api, documento, historico: [], mensagem: pedido.mensagem, ferramentas: pedido.ferramentas, guarda: pedido.guarda,
      aoProgresso: (p) => { if (p.tipo === 'acao') resultados.push(p.resultado); },
    });

    const corpo = JSON.parse(api.mock.calls[0]![1]!.body as string) as { ferramentas: Array<{ nome: string }> };
    expect(corpo.ferramentas.map((f) => f.nome)).toEqual(['definir_propriedades', 'validar_relatorio']);
    expect(resultados[0]).toMatchObject({ ok: false, erro: expect.stringMatching(/não está disponível nesta ação/) as unknown });
    expect(resultados[1]).toMatchObject({ ok: false, erro: expect.stringMatching(/já têm valor/) as unknown });
    expect(fim.mudou).toBe(false);
    expect(documento.getState().template).toBe(original);
  });
});

describe('copiloto · ações rápidas no painel', () => {
  beforeEach(() => {
    useDocumentoStore.getState().fecharDocumento();
    useDocumentoStore.getState().novoDocumento(fatura());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function abrir() {
    render(
      <MantineProvider>
        <App />
      </MantineProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: '💬 Copiloto' }));
  }

  it('o ✨ Assistente saiu da barra: o "gerar do zero" abre de dentro do painel', () => {
    abrir();
    expect(screen.queryByRole('button', { name: '✨ Assistente' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar do zero…' }));
    expect(screen.getByLabelText('Descrição do relatório')).toBeInTheDocument();
  });

  it('"Explicar o relatório" manda o pedido pronto, só com validar_relatorio', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respostaSse(concluido));
    vi.stubGlobal('fetch', fetchMock);
    abrir();
    expect(screen.getByRole('button', { name: 'Corrigir problemas' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Explicar o relatório' }));
    await waitFor(() => expect(screen.getByText('Explicado.')).toBeInTheDocument());
    const corpo = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string) as {
      mensagens: Array<{ texto: string }>;
      ferramentas: Array<{ nome: string }>;
    };
    expect(corpo.ferramentas.map((f) => f.nome)).toEqual(['validar_relatorio']);
    expect(corpo.mensagens[0]?.texto).toMatch(/Não altere nada/);
    expect(screen.getByTestId('copiloto-usuario')).toHaveTextContent('Explicar o relatório');
  });

  it('"Gerar expressão" pede a descrição e compõe o pedido para o elemento selecionado', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respostaSse(concluido));
    vi.stubGlobal('fetch', fetchMock);
    useDocumentoStore.getState().selecionar(nomeDoCliente);
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar expressão' }));
    expect(screen.getByTestId('copiloto-acao-pendente')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Mensagem ao copiloto'), { target: { value: 'nome em maiúsculas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const corpo = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string) as { mensagens: Array<{ texto: string }> };
    expect(corpo.mensagens[0]?.texto).toContain('elemento detail[0]/0 (textField) para: nome em maiúsculas');
    await waitFor(() => expect(screen.queryByTestId('copiloto-acao-pendente')).toBeNull());
  });
});
