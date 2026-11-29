import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportLenzImprimir, type ReportLenzImprimirProps } from '../src/index';
import type { TipoComModelos } from '../src/imprimir/resolucao';

/** `<ReportLenzImprimir>` (ADR-028 §4, bloco 5 do change documentos-por-tipo). */

const BASE = 'https://erp.exemplo/api/v1/reportlenz';

function tipo(sobrescrever: Partial<TipoComModelos> = {}): TipoComModelos {
  return {
    codigo: 'vendas.pedido',
    descricao: 'Cópia do pedido',
    contrato: { type: 'object', properties: {} },
    parametros: [
      { nome: 'id', papel: 'selecao', tipo: 'texto', obrigatorio: true, rotulo: 'Pedido', solicitar: false, listaDeValores: false },
      { nome: 'estabelecimentoId', papel: 'selecao', tipo: 'texto', obrigatorio: false, rotulo: 'Estabelecimento', grupo: 'Filtro', solicitar: false, listaDeValores: true },
      { nome: 'vendedorId', papel: 'selecao', tipo: 'texto', obrigatorio: false, rotulo: 'Vendedor', grupo: 'Filtro', solicitar: false, listaDeValores: true },
      { nome: 'mostrarPrecos', papel: 'apresentacao', tipo: 'booleano', obrigatorio: false, rotulo: 'Mostrar preços', padrao: true, solicitar: false, listaDeValores: false },
      { nome: 'observacao', papel: 'apresentacao', tipo: 'texto', obrigatorio: false, rotulo: 'Observação', grupo: 'Opções', tamanhoMaximo: 50, solicitar: true, listaDeValores: false },
    ],
    modelos: [{ codename: 'pedido_a4', padrao: true, global: true, versao: 3, valido: true, problemas: [], constantes: [] }],
    ...sobrescrever,
  };
}

interface Chamada {
  url: string;
  init: RequestInit;
}

function servico(t: TipoComModelos, pdf: (corpo: { modelo: string; parametros: Record<string, unknown> }) => Response = () =>
  new Response(new Blob(['%PDF-1.7'], { type: 'application/pdf' }), {
    status: 200,
    headers: { 'Content-Type': 'application/pdf', 'X-ReportLenz-Modelo': 'pedido_a4', 'X-ReportLenz-Versao': '3' },
  })) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      chamadas.push({ url, init });
      if (url === `${BASE}/documentos/vendas.pedido`) {
        return Promise.resolve(new Response(JSON.stringify(t), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (url.startsWith(`${BASE}/documentos/vendas.pedido/parametros/`)) {
        return Promise.resolve(new Response(JSON.stringify([{ valor: 'v1', rotulo: 'Ana' }]), { status: 200 }));
      }
      if (url === `${BASE}/documentos/vendas.pedido/pdf`) {
        return Promise.resolve(pdf(JSON.parse(init.body as string) as { modelo: string; parametros: Record<string, unknown> }));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    }),
  );
  return chamadas;
}

const execucoes = (c: Chamada[]) => c.filter((x) => x.url.endsWith('/pdf'));
const corpo = (c: Chamada) => JSON.parse(c.init.body as string) as { modelo: string; parametros: Record<string, unknown> };

function montar(props: Partial<ReportLenzImprimirProps> = {}) {
  return render(
    <MantineProvider>
      <ReportLenzImprimir apiBaseUrl={BASE} tipo="vendas.pedido" {...props} />
    </MantineProvider>,
  );
}

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:pdf') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

describe('<ReportLenzImprimir>', () => {
  it('cenário do spec: o formulário pergunta só o que falta ou o marcado solicitar', async () => {
    servico(tipo());
    montar({ parametros: { id: 'P1' } });
    fireEvent.click(screen.getByTestId('imprimir'));

    const formulario = await screen.findByTestId('formulario-de-parametros');
    expect(within(formulario).getByTestId('parametro-observacao')).toBeInTheDocument();
    for (const nome of ['id', 'mostrarPrecos', 'estabelecimentoId', 'vendedorId']) {
      expect(within(formulario).queryByTestId(`parametro-${nome}`)).not.toBeInTheDocument();
    }
    // Grupo declarado pelo tipo.
    expect(within(formulario).getByTestId('grupo-Opções')).toBeInTheDocument();
  });

  it('cenário do spec: travado não é editável; sugerido aparece preenchido e editável', async () => {
    const c = servico(tipo());
    montar({ parametros: { id: 'P1' }, valoresIniciais: { estabelecimentoId: 'e2' } });
    fireEvent.click(screen.getByTestId('imprimir'));

    const formulario = await screen.findByTestId('formulario-de-parametros');
    expect(within(formulario).queryByTestId('parametro-id')).not.toBeInTheDocument();
    expect(within(formulario).getByTestId('parametro-estabelecimentoId')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('gerar'));
    await waitFor(() => expect(execucoes(c)).toHaveLength(1));
    expect(corpo(execucoes(c)[0]!).parametros).toMatchObject({ id: 'P1', estabelecimentoId: 'e2', mostrarPrecos: true });
  });

  it('lista de valores busca as opções com os parâmetros já informados', async () => {
    const c = servico(tipo({
      parametros: tipo().parametros.map((p) => (p.nome === 'vendedorId' ? { ...p, solicitar: true } : p)),
    }));
    montar({ parametros: { id: 'P1' }, valoresIniciais: { estabelecimentoId: 'e2' } });
    fireEvent.click(screen.getByTestId('imprimir'));
    await screen.findByTestId('formulario-de-parametros');
    await waitFor(() =>
      expect(c.some((x) => x.url.includes('/parametros/vendedorId/opcoes') && x.url.includes('p.estabelecimentoId=e2') && x.url.includes('p.id=P1'))).toBe(true),
    );
  });

  it('cenário do spec: constante fixa aparece só como informação', async () => {
    servico(tipo({
      modelos: [{ ...tipo().modelos[0]!, constantes: [{ parametro: 'mostrarPrecos', valor: false, fixa: true }] }],
    }));
    montar({ parametros: { id: 'P1' } });
    fireEvent.click(screen.getByTestId('imprimir'));
    const fixas = await screen.findByTestId('constantes-fixas');
    expect(fixas).toHaveTextContent('Mostrar preços: não (definido pelo modelo)');
    expect(screen.queryByTestId('parametro-mostrarPrecos')).not.toBeInTheDocument();
  });

  it('constante fixa não é enviada (o servidor a impõe)', async () => {
    const c = servico(tipo({
      parametros: tipo().parametros.filter((p) => p.nome !== 'observacao'),
      modelos: [{ ...tipo().modelos[0]!, constantes: [{ parametro: 'mostrarPrecos', valor: false, fixa: true }] }],
    }));
    montar({ parametros: { id: 'P1', mostrarPrecos: true } });
    fireEvent.click(screen.getByTestId('imprimir'));
    await waitFor(() => expect(execucoes(c)).toHaveLength(1));
    expect(corpo(execucoes(c)[0]!).parametros).not.toHaveProperty('mostrarPrecos');
  });

  it('cenário do spec: cancelar no onAntesDeExecutar não faz a requisição e mostra o motivo', async () => {
    const c = servico(tipo());
    montar({ parametros: { id: 'P1' }, onAntesDeExecutar: (ctx) => ctx.cancelar('Pedido cancelado não é impresso') });
    fireEvent.click(screen.getByTestId('imprimir'));
    await screen.findByTestId('formulario-de-parametros');
    fireEvent.click(screen.getByTestId('gerar'));
    expect(await screen.findByTestId('mensagem-de-impressao')).toHaveTextContent('Pedido cancelado não é impresso');
    expect(execucoes(c)).toHaveLength(0);
  });

  it('cenário do spec: alteração no onAntesDeExecutar vai na execução', async () => {
    const c = servico(tipo({ parametros: tipo().parametros.filter((p) => p.nome !== 'observacao') }));
    const antes = vi.fn((ctx: Parameters<NonNullable<ReportLenzImprimirProps['onAntesDeExecutar']>>[0]) =>
      ctx.executar({ ...ctx.parametros, observacao: 'via do cliente' }));
    montar({ parametros: { id: 'P1' }, onAntesDeExecutar: antes });
    fireEvent.click(screen.getByTestId('imprimir'));
    await waitFor(() => expect(execucoes(c)).toHaveLength(1));
    expect(antes.mock.calls[0]![0]).toMatchObject({ tipo: 'vendas.pedido', modelo: 'pedido_a4', parametros: { id: 'P1', mostrarPrecos: true } });
    expect(corpo(execucoes(c)[0]!).parametros).toMatchObject({ id: 'P1', observacao: 'via do cliente' });
  });

  it('cenário do spec: violação do servidor aparece junto ao campo', async () => {
    servico(tipo(), () => new Response(JSON.stringify({
      codigo: 'PARAMETROS_INVALIDOS', mensagem: 'parâmetros inválidos',
      violacoes: [{ parametro: 'observacao', mensagem: 'até 50 caracteres' }],
    }), { status: 422 }));
    montar({ parametros: { id: 'P1' } });
    fireEvent.click(screen.getByTestId('imprimir'));
    await screen.findByTestId('formulario-de-parametros');
    fireEvent.click(screen.getByTestId('gerar'));
    expect(await screen.findByText('até 50 caracteres')).toBeInTheDocument();
  });

  it('mostra o PDF com imprimir e baixar e avisa onExecutado', async () => {
    servico(tipo({ parametros: tipo().parametros.filter((p) => p.nome !== 'observacao') }));
    const onExecutado = vi.fn();
    montar({ parametros: { id: 'P1' }, onExecutado, getHeaders: () => ({ 'X-TENANT-ID': 'acme' }) });
    fireEvent.click(screen.getByTestId('imprimir'));
    expect(await screen.findByTestId('pdf')).toHaveAttribute('src', 'blob:pdf');
    expect(screen.getByTestId('baixar-pdf')).toHaveAttribute('download', 'vendas.pedido.pdf');
    expect(screen.getByTestId('imprimir-pdf')).toBeInTheDocument();
    expect(onExecutado).toHaveBeenCalledWith({ tipo: 'vendas.pedido', modelo: 'pedido_a4', versao: 3 });
    const chamadas = vi.mocked(fetch).mock.calls;
    expect(new Headers(chamadas.at(-1)![1]!.headers).get('X-TENANT-ID')).toBe('acme');
  });

  it('com mais de um modelo, oferece o menu e executa o escolhido', async () => {
    const c = servico(tipo({
      parametros: tipo().parametros.filter((p) => p.nome !== 'observacao'),
      modelos: [
        { codename: 'pedido_a4', padrao: true, global: true, versao: 3, valido: true, problemas: [], constantes: [] },
        { codename: 'pedido_sem_precos', padrao: false, global: false, versao: 1, valido: true, problemas: [], constantes: [] },
        { codename: 'quebrado', padrao: false, global: false, versao: 1, valido: false, problemas: ['x'], constantes: [] },
      ],
    }));
    montar({ parametros: { id: 'P1' } });
    fireEvent.click(screen.getByTestId('imprimir'));
    const menu = await screen.findByTestId('menu-de-modelos');
    expect(within(menu).getByTestId('modelo-pedido_a4')).toHaveTextContent('(padrão)');
    expect(within(menu).queryByTestId('modelo-quebrado')).not.toBeInTheDocument();
    fireEvent.click(within(menu).getByTestId('modelo-pedido_sem_precos'));
    await waitFor(() => expect(execucoes(c)).toHaveLength(1));
    expect(corpo(execucoes(c)[0]!).modelo).toBe('pedido_sem_precos');
  });

  it('documento fora do alcance: mensagem sem detalhe', async () => {
    servico(tipo({ parametros: tipo().parametros.filter((p) => p.nome !== 'observacao') }), () =>
      new Response(JSON.stringify({ codigo: 'DOCUMENTO_NAO_ENCONTRADO', mensagem: 'documento não encontrado' }), { status: 404 }));
    montar({ parametros: { id: 'P9' } });
    fireEvent.click(screen.getByTestId('imprimir'));
    expect(await screen.findByTestId('erro-de-impressao')).toHaveTextContent('Documento não encontrado.');
  });
});
