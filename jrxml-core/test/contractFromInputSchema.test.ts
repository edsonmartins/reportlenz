import { describe, expect, it } from 'vitest';
import type { JsonSchema } from '../src/index.js';
import { REFERENCE_TEMPLATES, buildInputSchema, contractFromInputSchema, extractContract } from '../src/index.js';

/** inputSchema → DataContract, o inverso da RFC-002 (ADR-028 §5, tarefa documentos-por-tipo/4.1). */
describe('jrxml-core · contractFromInputSchema (ADR-028 §5)', () => {
  it.each(Object.keys(REFERENCE_TEMPLATES))('round-trip no modelo de referência %s', (chave) => {
    const contrato = extractContract(REFERENCE_TEMPLATES[chave]!);
    const schema = buildInputSchema(contrato);
    const volta = contractFromInputSchema(schema, { parametros: contrato.parameters.map((p) => p.name) });
    expect(buildInputSchema(volta)).toEqual(schema);
    // Os parâmetros voltam como parâmetros, e as variáveis nunca estiveram no payload.
    expect(volta.parameters.map((p) => p.name)).toEqual(contrato.parameters.map((p) => p.name));
    expect(volta.variables).toEqual([]);
  });

  it('o contrato de um tipo (forma do ContratoDeRecord Java) vira campos pontuados e coleções', () => {
    const schema: JsonSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      required: ['numero', 'volumes'],
      properties: {
        numero: { type: 'string' },
        emissao: { type: 'string', format: 'date' },
        geradoEm: { type: 'string', format: 'date-time' },
        id: { type: 'string', format: 'uuid' },
        cliente: { type: 'object', required: ['nome'], properties: { nome: { type: 'string' }, documento: { type: 'string' } } },
        itens: {
          type: 'array',
          items: { type: 'object', properties: { descricao: { type: 'string' }, quantidade: { type: 'number' } } },
        },
        total: { type: 'number' },
        volumes: { type: 'integer' },
        urgente: { type: 'boolean' },
      },
    };
    const c = contractFromInputSchema(schema);
    expect(c.parameters).toEqual([]);
    expect(c.fields).toEqual([
      { name: 'numero', type: 'string', required: true },
      { name: 'emissao', type: 'date' },
      { name: 'geradoEm', type: 'datetime' },
      { name: 'id', type: 'string' },
      { name: 'cliente.nome', type: 'string', required: true },
      { name: 'cliente.documento', type: 'string' },
      {
        name: 'itens',
        type: 'collection',
        itemFields: [
          { name: 'descricao', type: 'string' },
          { name: 'quantidade', type: 'decimal' },
        ],
      },
      { name: 'total', type: 'decimal' },
      { name: 'volumes', type: 'integer', required: true },
      { name: 'urgente', type: 'boolean' },
    ]);
  });

  it('recusa o que não tem forma no contrato', () => {
    expect(() => contractFromInputSchema({ type: 'array' })).toThrow(/objeto na raiz/);
    expect(() =>
      contractFromInputSchema({ type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } }),
    ).toThrow(/array de objeto/);
  });
});
