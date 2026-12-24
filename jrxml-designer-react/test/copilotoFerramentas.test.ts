import type { ReportTemplate, TableElement } from '@archbase/reportlenz-jrxml-core';
import { REFERENCIA_FATURA } from '@archbase/reportlenz-jrxml-core';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DECLARACOES_DAS_FERRAMENTAS,
  NOMES_DAS_FERRAMENTAS,
  executarFerramenta,
} from '../src/copiloto/ferramentas';
import { useDocumentoStore } from '../src/store/documentoStore';

/**
 * Ferramentas do copiloto (ADR-029 D4/D5; copiloto-no-editor/4.1, 4.2 e 5.2):
 * gravam o que o editor grava, recusam o que não existe sem tocar no
 * documento, devolvem os problemas de validação, e o turno é um passo de desfazer.
 */
const fatura = (): ReportTemplate => structuredClone(REFERENCIA_FATURA);
const json = (v: unknown) => JSON.stringify(v);

describe('copiloto · ferramentas', () => {
  it('declara exatamente as ferramentas da lista do servidor, com schema de objeto', () => {
    expect(DECLARACOES_DAS_FERRAMENTAS.map((d) => d.nome)).toEqual([...NOMES_DAS_FERRAMENTAS]);
    for (const d of DECLARACOES_DAS_FERRAMENTAS) expect(d.parametros).toMatchObject({ type: 'object' });
  });

  it('a lista bate com a lista fixa do starter (ConversaDoCopiloto.FERRAMENTAS_PERMITIDAS)', () => {
    const java = readFileSync(
      resolve(process.cwd(), '../render-service/reportlenz-spring-boot-starter/src/main/java/dev/reportlenz/render/assist/ConversaDoCopiloto.java'),
      'utf8',
    );
    const bloco = /FERRAMENTAS_PERMITIDAS = Set\.of\(([^)]*)\)/.exec(java)?.[1] ?? '';
    const doServidor = [...bloco.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect([...doServidor].sort()).toEqual([...NOMES_DAS_FERRAMENTAS].sort());
  });

  it('inserir_elemento grava na banda, prende na banda e devolve o caminho', () => {
    const t = fatura();
    const { template, resultado } = executarFerramenta(t, 'inserir_elemento', json({
      banda: 'title',
      elemento_json: json({ kind: 'staticText', bounds: { x: 500, y: 0, width: 200, height: 20 }, text: 'Fatura', style: { bold: true } }),
    }));
    expect(resultado).toMatchObject({ ok: true, novosProblemas: [], totalDeProblemas: 0 });
    const caminho = resultado.detalhes?.caminho as string;
    expect(caminho).toBe(`title/${t.bands.title!.elements.length}`);
    const inserido = template.bands.title!.elements.at(-1)!;
    expect(inserido).toMatchObject({ kind: 'staticText', text: 'Fatura', bounds: { x: 355, width: 200 } });
    expect(t.bands.title!.elements).toHaveLength(REFERENCIA_FATURA.bands.title!.elements.length);
  });

  it('recusa o que não existe no catálogo sem tocar no documento', () => {
    const t = fatura();
    const casos: Array<[string, unknown]> = [
      ['inserir_elemento', { banda: 'title', elemento_json: json({ kind: 'chart', bounds: { x: 0, y: 0, width: 1, height: 1 } }) }],
      ['inserir_elemento', { banda: 'title', elemento_json: json({ kind: 'textField', bounds: { x: 0, y: 0, width: 9, height: 9 }, expression: '1', hyperlinkType: 'Reference' }) }],
      ['inserir_elemento', { banda: 'lastPageFooter', elemento_json: '{}' }],
      ['inserir_elemento', { banda: 'summary', elemento_json: 'não é json' }],
      ['definir_propriedades', { caminho: 'detail[0]/0', propriedades_json: json({ textAdjust: 'Encolher' }) }],
      ['definir_propriedades', { caminho: 'detail[0]/0', propriedades_json: json({ kind: 'staticText' }) }],
      ['definir_propriedades', { caminho: 'detail[0]/99', propriedades_json: '{}' }],
      ['definir_propriedades', { caminho: 'detail[0]/0', propriedades_json: json({ expression: null }) }],
      ['adicionar_coluna_tabela', { caminho: 'detail[0]/1', campo: 'inexistente' }],
      ['adicionar_coluna_tabela', { caminho: 'detail[0]/0', campo: 'valor' }],
      ['definir_campo', { nome: 'x', tipo: 'money' }],
      ['definir_campo', { nome: 'x', tipo: 'string', colecao: 'cliente_nome' }],
      ['definir_variavel', { nome: 'v', tipo: 'decimal', calculo: 'Sum', zerarEm: 'Group', grupo: 'nao_existe' }],
      ['remover_do_contrato', { tipo: 'campo', nome: 'nao_existe' }],
      ['definir_estilo', { nome: 's', propriedades_json: json({ fontSize: 'grande' }) }],
      ['definir_pagina', { propriedades_json: json({ orientation: 'Diagonal' }) }],
      ['definir_banda', { banda: 'grupo:novo:header' }],
      ['remover_grupo', { nome: 'nao_existe' }],
      ['executar_sql', {}],
    ];
    for (const [nome, args] of casos) {
      const { template, resultado } = executarFerramenta(t, nome, json(args));
      expect(resultado.ok, `${nome} ${json(args)}`).toBe(false);
      expect(resultado.erro, nome).toBeTruthy();
      expect(template).toBe(t);
    }
    expect(executarFerramenta(t, 'definir_propriedades', '{quebrado').resultado.erro).toMatch(/JSON/);
  });

  it('motivo da recusa diz o que é aceito (o modelo se corrige)', () => {
    const r = executarFerramenta(fatura(), 'definir_propriedades', json({
      caminho: 'detail[0]/0',
      propriedades_json: json({ textAdjust: 'Encolher' }),
    })).resultado;
    expect(r.erro).toMatch(/CutText\|StretchHeight\|ScaleFont/);
  });

  it('definir_propriedades mescla o style e null remove a propriedade', () => {
    const { template, resultado } = executarFerramenta(fatura(), 'definir_propriedades', json({
      caminho: 'detail[0]/0',
      propriedades_json: json({ style: { fontSize: 14 }, blankWhenNull: null, pattern: '#,##0.00' }),
    }));
    expect(resultado.ok).toBe(true);
    const el = template.bands.detail[0]!.elements[0]!;
    expect(el).toMatchObject({ style: { hAlign: 'Right', bold: true, fontSize: 14 }, pattern: '#,##0.00' });
    expect(el).not.toHaveProperty('blankWhenNull');
  });

  it('o resultado traz os problemas novos que a mudança criou', () => {
    const { resultado } = executarFerramenta(fatura(), 'definir_propriedades', json({
      caminho: 'detail[0]/0',
      propriedades_json: json({ expression: '$F{nao_declarado}' }),
    }));
    expect(resultado.ok).toBe(true);
    expect(resultado.novosProblemas.length).toBeGreaterThan(0);
    expect(resultado.novosProblemas.map((p) => p.mensagem).join(' ')).toMatch(/nao_declarado/);
  });

  it('contrato, tabela, grupo e variável: o caminho de um subtotal por grupo', () => {
    let t = fatura();
    const passo = (nome: string, args: unknown) => {
      const r = executarFerramenta(t, nome, json(args));
      expect(r.resultado.ok, `${nome}: ${r.resultado.erro ?? ''}`).toBe(true);
      t = r.template;
      return r.resultado;
    };
    passo('definir_campo', { nome: 'quantidade', tipo: 'integer', colecao: 'itens', descricao: 'qtde' });
    passo('adicionar_coluna_tabela', { caminho: 'detail[0]/1', campo: 'quantidade' });
    passo('definir_grupo', { nome: 'por_categoria', expressao: '$F{categoria}', rodape: 18, cabecalho: 0 });
    passo('definir_variavel', { nome: 'total_cat', tipo: 'decimal', calculo: 'Sum', expressao: '$F{total}', zerarEm: 'Group', grupo: 'por_categoria' });
    const r = passo('inserir_elemento', {
      banda: 'grupo:por_categoria:footer',
      elemento_json: json({ kind: 'textField', bounds: { x: 400, y: 2, width: 155, height: 14 }, expression: '$V{total_cat}', pattern: '#,##0.00' }),
    });
    expect(r.totalDeProblemas).toBe(0);
    const tabela = t.bands.detail[0]!.elements[1] as TableElement;
    expect(tabela.columns.at(-1)).toMatchObject({ detail: { elements: [{ expression: '$F{quantidade}' }] } });
    const grupo = t.bands.groups.find((g) => g.name === 'por_categoria')!;
    expect(grupo.header).toBeUndefined();
    expect(grupo.footer?.height).toBe(18);
    expect(t.dataContract.variables.find((v) => v.name === 'total_cat')).toMatchObject({ resetType: 'Group', resetGroup: 'por_categoria' });
  });

  it('banda: cria, não encolhe abaixo do conteúdo (avisa) e remove', () => {
    let { template, resultado } = executarFerramenta(fatura(), 'definir_banda', json({ banda: 'detail[0]', altura: 5 }));
    expect(resultado.ok).toBe(true);
    expect(template.bands.detail[0]!.height).toBeGreaterThan(5);
    expect(resultado.detalhes?.aviso).toMatch(/altura ajustada/);
    ({ template } = executarFerramenta(template, 'definir_banda', json({ banda: 'noData', remover: true })));
    expect(template.bands.noData).toBeUndefined();
    ({ template, resultado } = executarFerramenta(template, 'definir_banda', json({ banda: 'noData', altura: 30 })));
    expect(resultado.ok).toBe(true);
    expect(template.bands.noData).toMatchObject({ height: 30, elements: [] });
    expect(executarFerramenta(template, 'definir_banda', json({ banda: 'detail[5]' })).resultado.erro).toMatch(/próxima detail é detail\[1\]/);
  });

  it('página recalcula a largura da coluna; mover prende na banda e avisa', () => {
    const p = executarFerramenta(fatura(), 'definir_pagina', json({ propriedades_json: json({ leftMargin: 40, rightMargin: 40 }) }));
    expect(p.resultado.ok).toBe(true);
    expect(p.template.pageFormat.columnWidth).toBe(p.template.pageFormat.pageWidth - 80);
    const m = executarFerramenta(fatura(), 'mover_redimensionar', json({ caminho: 'detail[0]/0', x: 9999 }));
    expect(m.resultado.detalhes?.aviso).toMatch(/ajustada/);
  });

  it('estilo nomeado e validar_relatorio', () => {
    const e = executarFerramenta(fatura(), 'definir_estilo', json({ nome: 'destaque', propriedades_json: json({ bold: true, forecolor: '#AA0000', parentStyleRef: 'base' }) }));
    expect(e.resultado.ok, e.resultado.erro).toBe(true);
    expect(e.template.styles.find((s) => s.name === 'destaque')).toMatchObject({ bold: true, forecolor: '#AA0000' });
    const v = executarFerramenta(e.template, 'validar_relatorio', '');
    expect(v).toMatchObject({ template: e.template, resultado: { ok: true, totalDeProblemas: 0 } });
  });
});

describe('copiloto · turno como um passo de desfazer', () => {
  beforeEach(() => {
    useDocumentoStore.getState().novoDocumento(fatura());
  });

  const inserir = (texto: string) =>
    useDocumentoStore.getState().executarFerramentaDaIa('inserir_elemento', json({
      banda: 'title',
      elemento_json: json({ kind: 'staticText', bounds: { x: 0, y: 0, width: 100, height: 14 }, text: texto }),
    }));

  it('várias ferramentas num turno viram um desfazer só', () => {
    const original = useDocumentoStore.getState().template;
    inserir('a');
    inserir('b');
    useDocumentoStore.getState().executarFerramentaDaIa('definir_banda', json({ banda: 'title', altura: 90 }));
    expect(useDocumentoStore.getState().encerrarTurnoDaIa()).toBe(true);
    expect(useDocumentoStore.getState().passado).toHaveLength(1);
    useDocumentoStore.getState().desfazer();
    expect(useDocumentoStore.getState().template).toBe(original);
    useDocumentoStore.getState().refazer();
    expect(useDocumentoStore.getState().template?.bands.title?.height).toBe(90);
  });

  it('"Desfazer o turno" volta ao início do turno; recusa se o usuário mexeu depois', () => {
    const original = useDocumentoStore.getState().template;
    inserir('a');
    useDocumentoStore.getState().encerrarTurnoDaIa();
    expect(useDocumentoStore.getState().desfazerTurnoDaIa()).toBe(true);
    expect(useDocumentoStore.getState().template).toBe(original);

    inserir('b');
    useDocumentoStore.getState().encerrarTurnoDaIa();
    useDocumentoStore.getState().mutarTemplate((t) => ({ ...t, name: 'mexido' }));
    expect(useDocumentoStore.getState().desfazerTurnoDaIa()).toBe(false);
    expect(useDocumentoStore.getState().template?.name).toBe('mexido');
  });

  it('turno sem mudança (só recusas) não deixa passo no histórico', () => {
    useDocumentoStore.getState().executarFerramentaDaIa('remover_grupo', json({ nome: 'nao_existe' }));
    useDocumentoStore.getState().executarFerramentaDaIa('validar_relatorio', '{}');
    expect(useDocumentoStore.getState().encerrarTurnoDaIa()).toBe(false);
    expect(useDocumentoStore.getState().passado).toEqual([]);
    expect(useDocumentoStore.getState().desfazerTurnoDaIa()).toBe(false);
  });

  it('gesto do usuário no meio do turno entra no mesmo passo', () => {
    const original = useDocumentoStore.getState().template;
    inserir('a');
    useDocumentoStore.getState().iniciarGesto();
    useDocumentoStore.getState().moverSelecao(5, 0);
    useDocumentoStore.getState().encerrarGesto();
    inserir('b');
    useDocumentoStore.getState().encerrarTurnoDaIa();
    expect(useDocumentoStore.getState().passado).toEqual([original]);
  });
});
