/**
 * Tabela cruzada no canvas (REP-20, ADR-033 §4): a grade que o engine monta, com uma linha e uma coluna
 * de amostra por grupo e as faixas de total. É APROXIMAÇÃO (I-8): quantas linhas e colunas saem depende
 * dos dados, e a verdade é o preview.
 */
import type { ConteudoDaCrosstab, CrosstabElement, GrupoDaCrosstab } from '@archbase/reportlenz-jrxml-core';
import type { CSSProperties, ReactNode } from 'react';
import { ptParaPx } from './geometria';

/** O que a célula mostra: o texto fixo, a expressão do campo ou o kind. */
export function rotuloDoConteudo(c: ConteudoDaCrosstab | undefined): string {
  const el = c?.elements[0];
  if (!el) return '';
  if (el.kind === 'staticText') return el.text;
  if (el.kind === 'textField') return el.expression;
  return el.kind;
}

const comTotal = (g: GrupoDaCrosstab) => (g.totalPosition ?? 'None') !== 'None';

interface Faixa {
  /** Grupo do total, ou `undefined` na faixa de dados. */
  total?: string;
  tamanho: number;
}

export function GradeDaCrosstab({ x, zoom }: { x: CrosstabElement; zoom: number }) {
  const dados = x.cells.find((c) => !c.rowTotalGroup && !c.columnTotalGroup);
  const w = dados?.width ?? 60;
  const h = dados?.height ?? 20;
  // Faixas na ordem do engine: dados e depois os totais, do grupo de dentro para o de fora (totalPosition End).
  const faixas = (gs: readonly GrupoDaCrosstab[], tamanho: number): Faixa[] => [
    { tamanho },
    ...[...gs].reverse().filter(comTotal).map((g) => ({ total: g.name, tamanho })),
  ];
  const colunas = faixas(x.columnGroups, w);
  const linhas = faixas(x.rowGroups, h);
  const larguraDasLinhas = x.rowGroups.reduce((s, g) => s + g.size, 0);

  const px = (pt: number) => ptParaPx(pt, zoom);
  const celula = (chave: string, estilo: CSSProperties, texto: string, cor?: string): ReactNode => (
    <div
      key={chave}
      title={texto}
      style={{
        position: 'absolute',
        boxSizing: 'border-box',
        border: '1px solid var(--mantine-color-gray-4)',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        textOverflow: 'ellipsis',
        fontSize: 7 * zoom,
        lineHeight: 1.1,
        padding: 1,
        color: cor ?? 'var(--mantine-color-blue-7)',
        ...estilo,
      }}
    >
      {texto}
    </div>
  );

  const nos: ReactNode[] = [];
  const alturaDasColunas = x.columnGroups.reduce((s, g) => s + g.size, 0);
  nos.push(
    celula('canto', { left: 0, top: 0, width: px(larguraDasLinhas), height: px(alturaDasColunas), background: 'var(--mantine-color-gray-1)' }, rotuloDoConteudo(x.headerCell), 'var(--mantine-color-gray-7)'),
  );

  // Cabeçalhos de coluna: um por grupo (de fora para dentro) sobre a faixa de dados; o total ocupa a altura que resta.
  let topo = 0;
  x.columnGroups.forEach((g, i) => {
    nos.push(celula(`col-${i}`, { left: px(larguraDasLinhas), top: px(topo), width: px(w), height: px(g.size), background: 'var(--mantine-color-gray-0)' }, rotuloDoConteudo(g.header)));
    topo += g.size;
  });
  colunas.forEach((f, j) => {
    if (!f.total) return;
    const i = x.columnGroups.findIndex((g) => g.name === f.total);
    const inicio = x.columnGroups.slice(0, i).reduce((s, g) => s + g.size, 0);
    nos.push(
      celula(
        `col-total-${f.total}`,
        { left: px(larguraDasLinhas + j * w), top: px(inicio), width: px(w), height: px(alturaDasColunas - inicio), background: 'var(--mantine-color-gray-1)' },
        rotuloDoConteudo(x.columnGroups[i]?.totalHeader) || 'Total',
        'var(--mantine-color-gray-7)',
      ),
    );
  });

  // Cabeçalhos de linha e o corpo.
  let esquerda = 0;
  x.rowGroups.forEach((g, i) => {
    nos.push(celula(`lin-${i}`, { left: px(esquerda), top: px(alturaDasColunas), width: px(g.size), height: px(h), background: 'var(--mantine-color-gray-0)' }, rotuloDoConteudo(g.header)));
    esquerda += g.size;
  });
  linhas.forEach((fl, k) => {
    const y = alturaDasColunas + k * h;
    if (fl.total) {
      const i = x.rowGroups.findIndex((g) => g.name === fl.total);
      const inicio = x.rowGroups.slice(0, i).reduce((s, g) => s + g.size, 0);
      nos.push(
        celula(
          `lin-total-${fl.total}`,
          { left: px(inicio), top: px(y), width: px(larguraDasLinhas - inicio), height: px(h), background: 'var(--mantine-color-gray-1)' },
          rotuloDoConteudo(x.rowGroups[i]?.totalHeader) || 'Total',
          'var(--mantine-color-gray-7)',
        ),
      );
    }
    colunas.forEach((fc, j) => {
      const c = x.cells.find((cel) => cel.rowTotalGroup === fl.total && cel.columnTotalGroup === fc.total);
      nos.push(
        celula(
          `cel-${k}-${j}`,
          { left: px(larguraDasLinhas + j * w), top: px(y), width: px(w), height: px(h), background: fl.total || fc.total ? 'var(--mantine-color-gray-0)' : undefined },
          c ? rotuloDoConteudo(c.contents) : '(o engine completa)',
          c ? undefined : 'var(--mantine-color-gray-5)',
        ),
      );
    });
  });

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }} aria-label="tabela cruzada">
      {nos}
      <div style={{ position: 'absolute', right: 2, bottom: 1, fontSize: 6 * zoom, color: 'var(--mantine-color-gray-6)' }}>
        {`tabela cruzada · ${x.datasetField ? `$F{${x.datasetField}}` : 'linhas do relatório'}`}
      </div>
    </div>
  );
}
