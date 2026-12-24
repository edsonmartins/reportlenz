/**
 * @archbase/reportlenz-jrxml-core — núcleo headless do ReportLenz (RFC-001).
 *
 * Invariantes deste pacote:
 * - I-7: TypeScript puro — sem Vue, React ou APIs de DOM.
 * - ADR-002 + ADR-030: dialeto-alvo JRXML 7 (Library 7.1.1); 6.x é rejeitado.
 * - ADR-003: contract-first — `<queryString>` é proibido em qualquer caminho.
 *
 * A API pública (parseJrxml, serializeJrxml, validateSchema, validateContract,
 * extractContract) será exportada aqui conforme as tarefas 3–7 da Fase 0.
 */

/** Versão do dialeto JRXML alvo do parser/serializer (ADR-002). */
export const JRXML_DIALECT_TARGET = '7.1.1' as const;

// Modelo de domínio (RFC-001 §3) — tarefa phase-0/3.1.
export * from './model/index.js';
export {
  BARCODES,
  BARCODES_LINEARES,
  CALCULOS_DA_MEDIDA,
  CLASSES_DA_CROSSTAB,
  GRAFICOS,
  GRAFICOS_COM_ROTULOS,
  KINDS_NA_CELULA_DA_CROSSTAB,
  MAXIMO_DE_GRUPOS_DA_CROSSTAB,
} from './model/elements.js';

// Erros estruturados (RFC-001 §4/§6).
export type { ErrorCode, ParseError, Result, ValidationResult } from './errors.js';

// Parser JRXML 7 → modelo (RFC-001 §4-§5) — tarefa phase-0/4.1.
export { parseJrxml } from './parse/parseJrxml.js';

// Serializer modelo → JRXML 7 (RFC-001 §4-§5) — tarefa phase-0/5.1.
export { serializeJrxml } from './serialize/serializeJrxml.js';

// Validação dupla (RFC-001 §6) — tarefas phase-0/6.1-6.3.
export { validateSchema } from './validate/validateSchema.js';
export { validateContract, variaveisDaCrosstab, BUILTIN_PARAMETERS, BUILTIN_VARIABLES } from './validate/validateContract.js';
export { javaClassFromScalarType } from './parse/javaTypes.js';

// Extração de contrato (RFC-001 §4, alimenta a RFC-002) — tarefa phase-0/7.1.
export { extractContract } from './extract/extractContract.js';

// inputSchema (RFC-002 §2-§3) — tarefas phase-1/3.1-3.2.
export { buildInputSchema } from './contract/buildInputSchema.js';
export type { BuildInputSchemaOptions, JsonSchema } from './contract/buildInputSchema.js';
export { contractFromInputSchema } from './contract/contractFromInputSchema.js';
export type { ContractFromInputSchemaOptions } from './contract/contractFromInputSchema.js';

// Codegen (RFC-002 §4) — tarefa phase-1/3.3.
export { genTypeScriptTypes } from './contract/genTypeScriptTypes.js';
export type { GenTypeScriptOptions } from './contract/genTypeScriptTypes.js';
export { genJavaRecord } from './contract/genJavaRecord.js';
export type { GenJavaRecordOptions } from './contract/genJavaRecord.js';

// Hash (jrxml_hash — ADR-009/G6; mesma chave do compile cache, ADR-008).
export { sha256 } from './hash/sha256.js';

// Pacote de integração do Publish Wizard (RFC-002 §6) — tarefa phase-1/3.4.
export { buildIntegrationPackage } from './publish/integrationPackage.js';
export type { IntegrationPackage, IntegrationPackageOptions, VersionRecord } from './publish/integrationPackage.js';

// Gates de governança G1–G6 no publish (RFC-006 §3, Fase 4).
export { avaliarGates } from './publish/gates.js';
export type { CodigoDeGate, ResultadoDeGate, ResultadoDosGates } from './publish/gates.js';

// Subreport por codename publicado (ADR-020).
export { lerReferenciaDeSubreport } from './validate/referenciaDeSubreport.js';
export type { ReferenciaDeSubreport } from './validate/referenciaDeSubreport.js';

// Catálogo do modelo para a IA do copiloto (ADR-029 D4).
export {
  CATALOGO_PARA_IA,
  CHAVES_DO_RELATORIO,
  VERSAO_DO_CATALOGO,
  eKindDoCatalogo,
  propriedadeDoElemento,
  resumoDoCatalogo,
} from './ia/catalogoParaIa.js';
export { conferirElemento, conferirObjeto, conferirPropriedade, conferirValor } from './ia/conferirNoCatalogo.js';
export type {
  CatalogoParaIa,
  DescricaoDeElemento,
  DescricaoDePropriedade,
  Descritor,
  NomeDeObjeto,
  TipoDePropriedade,
} from './ia/catalogoParaIa.js';

// Templates de referência (fixtures do harness Java e exemplos p/ o designer).
export {
  REFERENCE_TEMPLATES,
  REFERENCIA_COMPROVANTE,
  REFERENCIA_ETIQUETA_A4,
  REFERENCIA_FATURA,
  REFERENCIA_FATURA_ENTREGAS,
  REFERENCIA_FORMULARIO,
} from './reference/templates.js';

// Catálogo ampliado + cenários declarativos da matriz de testes (ADR-022).
export { REFERENCIA_BOLETO, REFERENCIA_DANFE, REFERENCIA_ORCAMENTO } from './reference/fiscais.js';
export { REFERENCIA_EXTRATO_CONTA, REFERENCIA_LISTAGEM_VENDAS } from './reference/gerenciais.js';
export { REFERENCIA_CRACHA, REFERENCIA_ETIQUETA_ENDERECAMENTO, REFERENCIA_ETIQUETA_PRODUTO_QR } from './reference/etiquetas.js';
export { REFERENCIA_CARTA_DECLARACAO, REFERENCIA_CONTRATO } from './reference/documentos.js';
export { CENARIOS, boletoDeExemplo, chaveNfeDeExemplo, moeda } from './reference/cenarios.js';
export type { Cenario, CodigoEsperado, Expectativa, FormatoDeCodigo, NomeDoCenario } from './reference/cenarios.js';

// Grade multi-registro em modo Push (ADR-015).
export { colecaoDoDatasource, datasourceCampo, PROPRIEDADE_DATASOURCE } from './model/datasource.js';
