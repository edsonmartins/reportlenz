import { MantineProvider } from '@mantine/core';
import { buildInputSchema } from '@archbase/reportlenz-jrxml-core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReportLenzDesigner } from '../src/index';
import { PROPRIEDADE_TIPO_DE_DOCUMENTO, templateDoTipo, type TipoDeDocumento } from '../src/galeria/tiposDeDocumento';
import { validarDocumento } from '../src/store/documentoStore';

/** "Novo modelo para…" (ADR-028 §5, tarefa documentos-por-tipo/4.2). */

const BASE = 'https://relatorios.exemplo';

/** Como `GET /documentos/tipos` devolve um tipo cujo contrato veio de um record Java. */
const PEDIDO: TipoDeDocumento = {
  codigo: 'vendas.pedido',
  descricao: 'Cópia do pedido',
  contrato: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    required: ['numero'],
    properties: {
      numero: { type: 'string' },
      emissao: { type: 'string', format: 'date' },
      cliente: { type: 'object', properties: { nome: { type: 'string' } } },
      itens: { type: 'array', items: { type: 'object', properties: { descricao: { type: 'string' }, quantidade: { type: 'number' } } } },
      total: { type: 'number' },
    },
  },
  parametros: [
    { nome: 'id', papel: 'selecao', tipo: 'texto', obrigatorio: true, rotulo: 'id', solicitar: false, listaDeValores: false },
    { nome: 'mostrarPrecos', papel: 'apresentacao', tipo: 'booleano', obrigatorio: false, rotulo: 'Mostrar preços', padrao: true, solicitar: false, listaDeValores: false },
    { nome: 'copias', papel: 'apresentacao', tipo: 'inteiro', obrigatorio: true, rotulo: 'copias', solicitar: false, listaDeValores: false },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe('templateDoTipo', () => {
  it('cenário do spec: o modelo nasce com o contrato do tipo e só os parâmetros de apresentação', () => {
    const t = templateDoTipo(PEDIDO);
    expect(validarDocumento(t)).toEqual([]);
    expect(t.name).toBe('vendas_pedido');
    expect(t.properties[PROPRIEDADE_TIPO_DE_DOCUMENTO]).toBe('vendas.pedido');
    expect(t.dataContract.parameters).toEqual([
      { name: 'mostrarPrecos', type: 'boolean', description: 'Mostrar preços' },
      { name: 'copias', type: 'integer', required: true },
    ]);
    // Seleção não vira $P: decide QUAIS dados vêm, não chega ao template.
    expect(t.dataContract.parameters.map((p) => p.name)).not.toContain('id');

    // Os campos reproduzem o contrato do tipo — a base da compatibilidade do vínculo.
    const schemaDosCampos = buildInputSchema({ ...t.dataContract, parameters: [] });
    expect(schemaDosCampos.properties).toEqual(PEDIDO.contrato.properties);
    expect(schemaDosCampos.required).toEqual(PEDIDO.contrato.required);
  });
});

describe('galeria · "Novo modelo para…"', () => {
  it('lista os tipos do serviço e abre o modelo com o contrato carregado', async () => {
    // A assinatura completa do fetch, para ler os cabeçalhos da chamada no fim.
    const f = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>((url) =>
      Promise.resolve(
        url === `${BASE}/documentos/tipos`
          ? new Response(JSON.stringify([PEDIDO]), { status: 200, headers: { 'Content-Type': 'application/json' } })
          : new Response('{}', { status: 404 }),
      ),
    );
    vi.stubGlobal('fetch', f);
    render(
      <MantineProvider>
        <ReportLenzDesigner apiBaseUrl={BASE} getAccessToken={() => 'tok'} />
      </MantineProvider>,
    );

    const cartao = await screen.findByTestId('tipo-vendas.pedido');
    expect(cartao).toHaveTextContent('Cópia do pedido');
    expect(cartao).toHaveTextContent('2 parâmetro(s) de apresentação');
    fireEvent.click(cartao.querySelector('button')!);

    await waitFor(() => expect(screen.getByTestId('nome-do-template')).toHaveTextContent('vendas_pedido'));
    expect(new Headers(f.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer tok');
  });

  it('sem o recurso no serviço, a seção não aparece', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 403 }))));
    render(
      <MantineProvider>
        <ReportLenzDesigner apiBaseUrl={BASE} />
      </MantineProvider>,
    );
    await screen.findByTestId('galeria');
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByTestId('tipos-de-documento')).not.toBeInTheDocument();
  });
});
