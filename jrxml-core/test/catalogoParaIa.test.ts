import { describe, expect, it } from 'vitest';
import {
  CATALOGO_PARA_IA,
  CHAVES_DO_RELATORIO,
  VERSAO_DO_CATALOGO,
  eKindDoCatalogo,
  propriedadeDoElemento,
  resumoDoCatalogo,
} from '../src/ia/catalogoParaIa.js';
import type { DescricaoDePropriedade, NomeDeObjeto } from '../src/ia/catalogoParaIa.js';
import type { ReportTemplate } from '../src/model/report.js';
import { REFERENCE_TEMPLATES } from '../src/reference/templates.js';

/**
 * Catálogo para a IA (ADR-029 D4; copiloto-no-editor/2.2). O `tsc` já exige
 * que toda propriedade e todo valor de enum do modelo estejam descritos; aqui
 * a mesma garantia é conferida em tempo de execução sobre TODOS os templates
 * de referência: nenhuma chave ou valor de enum fica fora do catálogo.
 */

type Props = Record<string, DescricaoDePropriedade>;

function conferirValor(p: DescricaoDePropriedade, valor: unknown, caminho: string, erros: string[]): void {
  if (valor === undefined) return;
  switch (p.tipo) {
    case 'enum':
      if (!p.valores.includes(valor as string)) erros.push(`${caminho}: ${JSON.stringify(valor)} fora de ${p.valores.join('|')}`);
      return;
    case 'objeto':
      conferirObjeto(CATALOGO_PARA_IA.objetos[p.objeto], valor, caminho, erros);
      return;
    case 'lista':
      (valor as unknown[]).forEach((item, i) => conferirItem(p.de, item, `${caminho}[${i}]`, erros));
      return;
    default:
      return;
  }
}

function conferirItem(de: NomeDeObjeto | 'element' | 'coluna' | 'texto', item: unknown, caminho: string, erros: string[]) {
  if (de === 'texto') return;
  if (de === 'element') return conferirElemento(item as Record<string, unknown>, caminho, erros);
  if (de === 'coluna') return conferirObjeto(CATALOGO_PARA_IA.objetos.tableColumn, item, caminho, erros);
  conferirObjeto(CATALOGO_PARA_IA.objetos[de], item, caminho, erros);
}

function conferirObjeto(props: Props, valor: unknown, caminho: string, erros: string[]): void {
  for (const [chave, v] of Object.entries(valor as Record<string, unknown>)) {
    const p = props[chave];
    if (!p) {
      erros.push(`${caminho}.${chave}: chave fora do catálogo`);
      continue;
    }
    conferirValor(p, v, `${caminho}.${chave}`, erros);
  }
}

function conferirElemento(el: Record<string, unknown>, caminho: string, erros: string[]): void {
  const kind = el.kind as string;
  if (!eKindDoCatalogo(kind)) {
    erros.push(`${caminho}: kind "${kind}" fora do catálogo`);
    return;
  }
  for (const [chave, v] of Object.entries(el)) {
    if (chave === 'kind') continue;
    const p = propriedadeDoElemento(kind, chave);
    if (!p) {
      erros.push(`${caminho}.${chave}: propriedade de ${kind} fora do catálogo`);
      continue;
    }
    conferirValor(p, v, `${caminho}.${chave}`, erros);
  }
}

function conferirTemplate(nome: string, t: ReportTemplate): string[] {
  const erros: string[] = [];
  for (const chave of Object.keys(t)) {
    if (!(CHAVES_DO_RELATORIO as readonly string[]).includes(chave)) erros.push(`${nome}.${chave}: chave de topo fora do catálogo`);
  }
  conferirObjeto(CATALOGO_PARA_IA.objetos.pageFormat, t.pageFormat, `${nome}.pageFormat`, erros);
  t.styles.forEach((s, i) =>
    conferirObjeto({ ...CATALOGO_PARA_IA.objetos.style, ...CATALOGO_PARA_IA.objetos.styleDef }, s, `${nome}.styles[${i}]`, erros),
  );
  const c = t.dataContract;
  c.fields.forEach((f, i) => conferirObjeto(CATALOGO_PARA_IA.objetos.field, f, `${nome}.fields[${i}]`, erros));
  c.parameters.forEach((p, i) => conferirObjeto(CATALOGO_PARA_IA.objetos.parameter, p, `${nome}.parameters[${i}]`, erros));
  c.variables.forEach((v, i) => conferirObjeto(CATALOGO_PARA_IA.objetos.variable, v, `${nome}.variables[${i}]`, erros));
  for (const [banda, valor] of Object.entries(t.bands)) {
    if (!(banda in CATALOGO_PARA_IA.bandas)) {
      erros.push(`${nome}.bands.${banda}: banda fora do catálogo`);
      continue;
    }
    if (valor === undefined) continue;
    const props = banda === 'groups' ? CATALOGO_PARA_IA.objetos.group : CATALOGO_PARA_IA.objetos.band;
    const lista = Array.isArray(valor) ? valor : [valor];
    lista.forEach((b, i) => conferirObjeto(props, b, `${nome}.bands.${banda}[${i}]`, erros));
  }
  return erros;
}

describe('catálogo do modelo para a IA', () => {
  it('descreve toda chave e todo valor de enum usados nos templates de referência', () => {
    const erros = Object.entries(REFERENCE_TEMPLATES).flatMap(([nome, t]) => conferirTemplate(nome, t));
    expect(erros).toEqual([]);
  });

  it('a conferência acusa chave, kind e valor de enum desconhecidos', () => {
    const base = REFERENCE_TEMPLATES.fatura!;
    const adulterado = structuredClone(base) as unknown as Record<string, unknown> & ReportTemplate;
    const detalhe = adulterado.bands.detail[0]!;
    detalhe.elements.push(
      { kind: 'mapa', bounds: { x: 0, y: 0, width: 1, height: 1 } } as never,
      { kind: 'textField', bounds: { x: 0, y: 0, width: 1, height: 1 }, expression: '$F{x}', hyperlinkType: 'Reference' } as never,
      { kind: 'textField', bounds: { x: 0, y: 0, width: 1, height: 1 }, expression: '$F{x}', textAdjust: 'Encolher' } as never,
    );
    const erros = conferirTemplate('fatura', adulterado);
    expect(erros.some((e) => e.includes('kind "mapa"'))).toBe(true);
    expect(erros.some((e) => e.includes('hyperlinkType'))).toBe(true);
    expect(erros.some((e) => e.includes('"Encolher"'))).toBe(true);
  });

  it('propriedadeDoElemento acha própria e da base, e recusa o que não existe', () => {
    expect(propriedadeDoElemento('textField', 'expression')?.tipo).toBe('expressao');
    expect(propriedadeDoElemento('textField', 'bounds')?.tipo).toBe('objeto');
    expect(propriedadeDoElemento('textField', 'hyperlinkType')).toBeUndefined();
    expect(propriedadeDoElemento('mapa', 'bounds')).toBeUndefined();
    expect(eKindDoCatalogo('table')).toBe(true);
    expect(eKindDoCatalogo('toString')).toBe(false);
  });

  it('versão é o hash do conteúdo, e o resumo é determinístico e cobre todo kind', () => {
    expect(VERSAO_DO_CATALOGO).toMatch(/^[0-9a-f]{16}$/);
    expect(CATALOGO_PARA_IA.versao).toBe(VERSAO_DO_CATALOGO);
    const resumo = resumoDoCatalogo();
    expect(resumoDoCatalogo()).toBe(resumo);
    expect(resumo).toContain(`v${VERSAO_DO_CATALOGO}`);
    for (const kind of Object.keys(CATALOGO_PARA_IA.elementos)) expect(resumo).toContain(`- ${kind}:`);
    // Vai no prompt a cada iteração (ADR-029, custo): teto de ~4,5k tokens (subiu de 16k para 18k caracteres com os gráficos, REP-19).
    expect(resumo.length).toBeLessThan(18_000);
  });

  it('não descreve fonte de dados embutida (ADR-003)', () => {
    expect(JSON.stringify(CATALOGO_PARA_IA)).not.toMatch(/queryString|jdbc/i);
  });
});
