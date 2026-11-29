import type { ReportTemplate } from '@archbase/reportlenz-jrxml-core';

/** Template em branco: A4 com uma banda detail vazia e contrato vazio. */
export function criarTemplateEmBranco(): ReportTemplate {
  return {
    name: 'novo_relatorio',
    pageFormat: {
      pageWidth: 595,
      pageHeight: 842,
      orientation: 'Portrait',
      leftMargin: 20,
      rightMargin: 20,
      topMargin: 30,
      bottomMargin: 30,
      columnCount: 1,
      columnWidth: 555,
      columnSpacing: 0,
    },
    properties: {},
    styles: [],
    dataContract: { fields: [], parameters: [], variables: [] },
    bands: {
      detail: [{ height: 100, splitType: 'Stretch', elements: [] }],
      groups: [],
    },
  };
}
