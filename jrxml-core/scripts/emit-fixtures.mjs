/**
 * Emite os templates de referência como .jrxml para o harness Java (phase-0/5.2)
 * e os records Java gerados do contrato (phase-1/3.3 — compilados com javac no
 * CI, prova do critério "record(s) Java compiláveis" da RFC-002 §7).
 * Requer `pnpm build` antes (importa de dist/).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CENARIOS,
  REFERENCE_TEMPLATES,
  buildInputSchema,
  extractContract,
  genJavaRecord,
  parseJrxml,
  serializeJrxml,
} from '../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '../../tools/jr7-harness/fixtures');
const outDirJava = resolve(here, '../../tools/jr7-harness/fixtures-java');
mkdirSync(outDir, { recursive: true });
mkdirSync(outDirJava, { recursive: true });

const pascal = (s) => s.split(/[^A-Za-z0-9]+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join('');

for (const [name, template] of Object.entries(REFERENCE_TEMPLATES)) {
  const file = join(outDir, `${name}.jrxml`);
  writeFileSync(file, serializeJrxml(template), 'utf8');
  console.log(`emitido: ${file}`);

  const schema = buildInputSchema(extractContract(template), { templateName: name, version: 1 });
  const rootName = `${pascal(name)}Payload`;
  const java = genJavaRecord(schema, { rootName, packageName: 'dev.reportlenz.contrato' });
  const fileJava = join(outDirJava, `${rootName}.java`);
  writeFileSync(fileJava, java, 'utf8');
  console.log(`emitido: ${fileJava}`);

  // inputSchema gerado pelo core — consumido pelo teste cruzado do render-service
  // (prova RFC-002 §7: o schema TS é validável pelo networknt do serviço).
  const fileSchema = join(outDir, `${name}.schema.json`);
  writeFileSync(fileSchema, JSON.stringify(schema, null, 2), 'utf8');
  console.log(`emitido: ${fileSchema}`);

  // Cenários declarativos (ADR-022) — consumidos pela matriz do render-service.
  const fileCenarios = join(outDir, `${name}.cenarios.json`);
  writeFileSync(fileCenarios, JSON.stringify(CENARIOS[name] ?? [], null, 2), 'utf8');
  console.log(`emitido: ${fileCenarios}`);
}

// REP-10: um JRXML do Studio e o mesmo depois de parse → serialize, lado a lado. O harness confere
// que a Library aceita os dois; o PreservadoDoStudioTest do render-service, que ela lê a mesma coisa.
const outDirStudio = resolve(here, '../../tools/jr7-harness/fixtures-studio');
mkdirSync(outDirStudio, { recursive: true });
// REP-19: o mesmo para os gráficos (ADR-032).
for (const [fixture, original, preservado] of [
  ['studio-preservado', 'studio_original', 'studio_preservado'],
  ['studio-graficos', 'studio_graficos_original', 'studio_graficos_preservado'],
  ['studio-crosstab', 'studio_crosstab_original', 'studio_crosstab_preservado'],
]) {
  const studio = readFileSync(resolve(here, `../test/fixtures/${fixture}.jrxml`), 'utf8');
  const lido = parseJrxml(studio);
  if (!lido.ok) throw new Error(`fixture ${fixture} não passou no parse: ${JSON.stringify(lido.errors)}`);
  for (const [nome, xml] of [[original, studio], [preservado, serializeJrxml(lido.value)]]) {
    const file = join(outDirStudio, `${nome}.jrxml`);
    writeFileSync(file, xml, 'utf8');
    console.log(`emitido: ${file}`);
  }
}
