/**
 * `contractFromInputSchema` (ADR-028 §5): o inverso do `buildInputSchema` —
 * projeta um `inputSchema` (JSON Schema 2020-12 na forma da RFC-002) de volta
 * em `DataContract`. É o que permite ao designer abrir "Novo modelo para…" com
 * o contrato de um tipo de documento já carregado.
 *
 * - objeto aninhado → campos pontuados (`cliente.nome`);
 * - `array` de objeto → campo `collection` com `itemFields` (recursivo);
 * - `number` → `decimal`; `string` com `format: date|date-time` → `date|datetime`;
 *   outros formatos de string (ex.: `uuid`) → `string`;
 * - `required` da folha = a folha está no `required` do próprio objeto (o
 *   `buildInputSchema` deriva o `required` dos objetos de agrupamento a partir
 *   das folhas; um objeto exigido sem nenhuma folha exigida não sobrevive à volta);
 * - nomes em `parametros` (só no topo) viram `ParamDecl` em vez de campo.
 *
 * Round-trip: `buildInputSchema(contractFromInputSchema(s))` reproduz `s` para
 * todo schema emitido pelo `buildInputSchema` (sem `$id`).
 */
import type { DataContract, FieldDecl, ParamDecl, ScalarType } from '../model/contract.js';
import type { JsonSchema } from './buildInputSchema.js';

export interface ContractFromInputSchemaOptions {
  /** Propriedades de topo que são parâmetros (`$P`), não campos. */
  parametros?: readonly string[];
}

export function contractFromInputSchema(
  schema: JsonSchema,
  options?: ContractFromInputSchemaOptions,
): DataContract {
  if (schema.type !== 'object') {
    throw new Error('o inputSchema precisa ter um objeto na raiz ("type": "object")');
  }
  const nomesDeParametro = new Set(options?.parametros ?? []);
  const exigidos = new Set(schema.required ?? []);
  const fields: FieldDecl[] = [];
  const parameters: ParamDecl[] = [];

  for (const [nome, filho] of Object.entries(schema.properties ?? {})) {
    if (nomesDeParametro.has(nome)) {
      parameters.push({
        name: nome,
        type: escalar(filho, nome),
        ...(filho.description !== undefined ? { description: filho.description } : {}),
        ...(exigidos.has(nome) ? { required: true } : {}),
      });
      continue;
    }
    fields.push(...campos(nome, filho, exigidos.has(nome)));
  }
  return { fields, parameters, variables: [] };
}

/** Campos (folhas) de uma propriedade; objeto vira campos pontuados. */
function campos(caminho: string, schema: JsonSchema, exigido: boolean): FieldDecl[] {
  if (schema.type === 'object') {
    const exigidosDoObjeto = new Set(schema.required ?? []);
    return Object.entries(schema.properties ?? {}).flatMap(([nome, filho]) =>
      campos(`${caminho}.${nome}`, filho, exigidosDoObjeto.has(nome)),
    );
  }
  const comum = {
    name: caminho,
    ...(schema.description !== undefined ? { description: schema.description } : {}),
    ...(exigido ? { required: true } : {}),
  };
  if (schema.type === 'array') {
    const itens = schema.items;
    if (itens === undefined || itens.type !== 'object') {
      throw new Error(`"${caminho}": coleção precisa ser array de objeto (cada item é uma linha)`);
    }
    const exigidosDoItem = new Set(itens.required ?? []);
    const itemFields = Object.entries(itens.properties ?? {}).flatMap(([nome, filho]) =>
      campos(nome, filho, exigidosDoItem.has(nome)),
    );
    return [{ ...comum, type: 'collection', itemFields }];
  }
  return [{ ...comum, type: escalar(schema, caminho) }];
}

function escalar(schema: JsonSchema, caminho: string): ScalarType {
  switch (schema.type) {
    case 'string':
      return schema.format === 'date' ? 'date' : schema.format === 'date-time' ? 'datetime' : 'string';
    case 'integer':
      return 'integer';
    case 'number':
      return 'decimal';
    case 'boolean':
      return 'boolean';
    default:
      throw new Error(`"${caminho}": tipo "${schema.type}" não é escalar do contrato`);
  }
}
