/**
 * Tipos de documento da aplicação (ADR-028 §5): "Novo modelo para…" abre um
 * template em branco com o contrato do tipo — campos do `inputSchema` e `$P`
 * dos parâmetros de APRESENTAÇÃO —, compatível com o vínculo desde o 1º save.
 */
import type { JsonSchema, ParamDecl, ReportTemplate, ScalarType } from '@archbase/reportlenz-jrxml-core';
import { contractFromInputSchema } from '@archbase/reportlenz-jrxml-core';
import { criarTemplateEmBranco } from './emBranco';

/** Parâmetro como `GET /documentos/tipos` o devolve. */
export interface ParametroDoTipo {
  nome: string;
  papel: 'selecao' | 'apresentacao';
  tipo: 'texto' | 'inteiro' | 'numero' | 'booleano' | 'data' | 'data_hora' | 'enumeracao';
  obrigatorio: boolean;
  rotulo: string;
  grupo?: string;
  padrao?: unknown;
  tamanhoMaximo?: number;
  solicitar: boolean;
  opcoes?: { valor: unknown; rotulo: string }[];
  listaDeValores: boolean;
}

export interface TipoDeDocumento {
  codigo: string;
  descricao: string;
  contrato: JsonSchema;
  parametros: ParametroDoTipo[];
}

/** Property que marca de qual tipo o template nasceu (informativa; o vínculo é que decide). */
export const PROPRIEDADE_TIPO_DE_DOCUMENTO = 'reportlenz.documento.tipo';

const ESCALAR: Record<ParametroDoTipo['tipo'], ScalarType> = {
  texto: 'string',
  inteiro: 'integer',
  numero: 'decimal',
  booleano: 'boolean',
  data: 'date',
  data_hora: 'datetime',
  enumeracao: 'string',
};

/** Template em branco com o contrato do tipo. */
export function templateDoTipo(tipo: TipoDeDocumento): ReportTemplate {
  const base = criarTemplateEmBranco();
  const contrato = contractFromInputSchema(tipo.contrato);
  const parameters: ParamDecl[] = tipo.parametros
    .filter((p) => p.papel === 'apresentacao')
    .map((p) => ({
      name: p.nome,
      type: ESCALAR[p.tipo],
      ...(p.rotulo && p.rotulo !== p.nome ? { description: p.rotulo } : {}),
      ...(p.obrigatorio ? { required: true } : {}),
    }));
  return {
    ...base,
    name: tipo.codigo.replace(/[^A-Za-z0-9_]/g, '_'),
    properties: { ...base.properties, [PROPRIEDADE_TIPO_DE_DOCUMENTO]: tipo.codigo },
    dataContract: { fields: contrato.fields, parameters, variables: [] },
  };
}
