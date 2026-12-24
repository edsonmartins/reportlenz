import { describe, expect, it } from 'vitest';
import { conferirElemento, conferirObjeto, conferirPropriedade } from '../src/ia/conferirNoCatalogo.js';
import type { Element } from '../src/model/elements.js';
import { REFERENCE_TEMPLATES } from '../src/reference/templates.js';

/** Conferência das ferramentas do copiloto contra o catálogo (ADR-029 D4, REP-27). */
describe('conferir no catálogo', () => {
  it('todo elemento dos templates de referência passa', () => {
    const motivos = Object.entries(REFERENCE_TEMPLATES).flatMap(([nome, t]) => {
      const bandas = [t.bands.title, t.bands.background, t.bands.pageHeader, t.bands.columnHeader, ...t.bands.detail,
        t.bands.columnFooter, t.bands.pageFooter, t.bands.summary, t.bands.noData,
        ...t.bands.groups.flatMap((g) => [g.header, g.footer])];
      return bandas.flatMap((b, i) => (b?.elements ?? []).flatMap((el: Element, j) => conferirElemento(el, `${nome}[${i}][${j}]`)));
    });
    expect(motivos).toEqual([]);
  });

  it('recusa kind inventado, propriedade inexistente, enum fora, tipo errado e obrigatória faltando', () => {
    expect(conferirElemento({ kind: 'chart', bounds: { x: 0, y: 0, width: 1, height: 1 } })[0]).toMatch(/"chart" não existe/);
    const motivos = conferirElemento({
      kind: 'textField',
      bounds: { x: 0, y: 0, width: 10 },
      hyperlinkType: 'Reference',
      textAdjust: 'Encolher',
      blankWhenNull: 'sim',
      style: { forecolor: 'vermelho', negrito: true },
    });
    expect(motivos.join('\n')).toMatch(/hyperlinkType: textField não tem essa propriedade/);
    expect(motivos.join('\n')).toMatch(/"Encolher" não é um valor aceito/);
    expect(motivos.join('\n')).toMatch(/blankWhenNull: esperado true ou false/);
    expect(motivos.join('\n')).toMatch(/forecolor: cor no formato #RRGGBB/);
    expect(motivos.join('\n')).toMatch(/style\.negrito: propriedade inexistente/);
    expect(motivos.join('\n')).toMatch(/bounds\.height: obrigatória/);
    expect(motivos.join('\n')).toMatch(/expression: obrigatória em textField/);
  });

  it('confere propriedade solta e objeto parcial sem exigir as obrigatórias', () => {
    expect(conferirPropriedade('barcode', 'barcodeType', 'QRCode')).toEqual([]);
    expect(conferirPropriedade('barcode', 'barcodeType', 'Code93')).toHaveLength(1);
    expect(conferirObjeto('pageFormat', { leftMargin: 30 }, 'pagina', false)).toEqual([]);
    expect(conferirObjeto('pageFormat', { leftMargin: 30 }, 'pagina')).not.toEqual([]);
  });
});
