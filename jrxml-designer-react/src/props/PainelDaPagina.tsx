/**
 * Página e colunas (Fase 3, bloco 7): formato, margens e a grade multi-coluna
 * para etiquetas A4 em laser (ADR-011 — térmica fora de escopo). O aviso de
 * estouro compara colunas × largura útil.
 */
import { Alert, Checkbox, ColorInput, Group, NumberInput, Select, Stack, Text } from '@mantine/core';
import type { WhenNoDataType } from '@archbase/reportlenz-jrxml-core';
import { PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA, datasourceCampo } from '@archbase/reportlenz-jrxml-core';
import { useDocumentoStore } from '../store/documentoStore';
import { atualizarPagina, definirCorDeFundoDaPagina, definirFonteDeLinhas } from '../store/mutacoes';
import { areaUtil } from '../canvas/geometria';
import { AvisoDoGuardado } from './AvisoDoGuardado';

/** `whenNoDataType` do JR 7 (REP-14), com o rótulo do painel. */
const SEM_DADOS: Array<{ value: WhenNoDataType; label: string }> = [
  { value: 'NoPages', label: 'Não gera páginas (padrão)' },
  { value: 'BlankPage', label: 'Uma página em branco' },
  { value: 'AllSectionsNoDetail', label: 'Todas as seções, sem o detail' },
  { value: 'NoDataSection', label: 'A banda noData' },
];

/** Opções liga/desliga do relatório (REP-14). */
const OPCOES_DO_RELATORIO = [
  ['titleNewPage', 'Title sozinho na primeira página'],
  ['summaryNewPage', 'Summary em página própria'],
  ['summaryWithPageHeaderAndFooter', 'Summary com cabeçalho e rodapé de página'],
  ['floatColumnFooter', 'Rodapé de coluna logo após o último detail'],
  ['ignorePagination', 'Ignorar paginação (uma página só)'],
] as const;

export function PainelDaPagina() {
  const template = useDocumentoStore((s) => s.template);
  const mutarTemplate = useDocumentoStore((s) => s.mutarTemplate);
  if (!template) return null;

  const pf = template.pageFormat;
  const util = areaUtil(pf);
  const colecoes = template.dataContract.fields.filter((f) => f.type === 'collection');
  const larguraDasColunas = pf.columnCount * pf.columnWidth + (pf.columnCount - 1) * pf.columnSpacing;
  const estoura = larguraDasColunas > util.width + 0.001;

  const numero = (rotulo: string, valor: number, onChange: (v: number) => void, w = 88) => (
    <NumberInput
      size="xs"
      w={w}
      aria-label={rotulo}
      label={rotulo}
      value={valor}
      onChange={(v) => typeof v === 'number' && onChange(v)}
    />
  );

  return (
    <Stack gap={6} data-testid="painel-da-pagina">
      {/* REP-10: atributos da raiz e seções que o modelo não conhece (ex.: lastPageFooter, import). */}
      <AvisoDoGuardado partes={[template.preservado]} />
      <Text size="xs" c="dimmed">
        Medidas em pt (1/72 pol.), qualquer que seja o DPI. Multi-coluna monta grade de etiquetas A4 (laser; térmica está fora de escopo).
      </Text>

      <Group gap={6}>
        {numero('Largura', pf.pageWidth, (v) => mutarTemplate(atualizarPagina({ pageWidth: v })))}
        {numero('Altura', pf.pageHeight, (v) => mutarTemplate(atualizarPagina({ pageHeight: v })))}
      </Group>
      <Group gap={6}>
        {numero('Margem esq.', pf.leftMargin, (v) => mutarTemplate(atualizarPagina({ leftMargin: v })), 70)}
        {numero('dir.', pf.rightMargin, (v) => mutarTemplate(atualizarPagina({ rightMargin: v })), 60)}
        {numero('sup.', pf.topMargin, (v) => mutarTemplate(atualizarPagina({ topMargin: v })), 60)}
        {numero('inf.', pf.bottomMargin, (v) => mutarTemplate(atualizarPagina({ bottomMargin: v })), 60)}
      </Group>

      <Group gap={6} align="flex-end">
        <NumberInput
          size="xs"
          w={88}
          label="DPI"
          aria-label="DPI"
          placeholder="72"
          description="vazio = 72"
          min={1}
          allowDecimal={false}
          value={pf.dpi ?? ''}
          onChange={(v) => mutarTemplate(atualizarPagina({ dpi: typeof v === 'number' && v > 0 ? v : undefined }))}
        />
        <ColorInput
          size="xs"
          w={150}
          label="Cor de fundo"
          aria-label="Cor de fundo da página"
          placeholder="branca"
          description="JR 7.1.1"
          format="hex"
          value={template.properties[PROPRIEDADE_COR_DE_FUNDO_DA_PAGINA] ?? ''}
          onChange={(v) => mutarTemplate(definirCorDeFundoDaPagina(v.toUpperCase()))}
        />
      </Group>

      {/* REP-14: opções do relatório */}
      <Text size="xs" fw={600}>
        Relatório
      </Text>
      <Select
        size="xs"
        label="Sem dados"
        aria-label="sem dados"
        data={SEM_DADOS}
        value={pf.whenNoDataType ?? (template.bands.noData ? 'NoDataSection' : 'NoPages')}
        onChange={(v) => mutarTemplate(atualizarPagina({ whenNoDataType: SEM_DADOS.find((s) => s.value === v)?.value }))}
        allowDeselect={false}
      />
      {pf.whenNoDataType === 'NoDataSection' && !template.bands.noData && (
        <Text size="xs" c="orange" data-testid="aviso-sem-banda-nodata">
          Sem a banda noData, nada sai quando não houver dados.
        </Text>
      )}
      <Stack gap={4}>
        {OPCOES_DO_RELATORIO.map(([chave, rotulo]) => (
          <Checkbox
            key={chave}
            size="xs"
            label={rotulo}
            aria-label={rotulo}
            checked={pf[chave] ?? false}
            onChange={(e) => mutarTemplate(atualizarPagina({ [chave]: e.currentTarget.checked }))}
          />
        ))}
      </Stack>

      <Text size="xs" fw={600}>
        Colunas (grade de etiquetas)
      </Text>
      <Group gap={6}>
        {numero('Colunas', pf.columnCount, (v) => mutarTemplate(atualizarPagina({ columnCount: Math.max(1, Math.round(v)) })), 70)}
        {numero('Largura col.', pf.columnWidth, (v) => mutarTemplate(atualizarPagina({ columnWidth: v })), 84)}
        {numero('Espaço', pf.columnSpacing, (v) => mutarTemplate(atualizarPagina({ columnSpacing: v })), 70)}
      </Group>
      <Select
        size="xs"
        label="Ordem de preenchimento"
        aria-label="ordem de preenchimento"
        data={[
          { value: 'Vertical', label: 'Vertical (desce a coluna)' },
          { value: 'Horizontal', label: 'Horizontal (atravessa a linha)' },
        ]}
        value={pf.printOrder ?? 'Vertical'}
        onChange={(v) => mutarTemplate(atualizarPagina({ printOrder: v === 'Horizontal' ? 'Horizontal' : undefined }))}
      />

      <Select
        size="xs"
        label="Fonte de linhas"
        aria-label="fonte de linhas"
        description="Grade (ADR-015): cada item da coleção vira uma etiqueta; registro único = payload inteiro é uma linha"
        data={[
          { value: '', label: 'Registro único (padrão)' },
          ...colecoes.map((f) => ({ value: f.name, label: `Coleção "${f.name}" (1 item = 1 linha)` })),
        ]}
        value={datasourceCampo(template) ?? ''}
        onChange={(v) => mutarTemplate(definirFonteDeLinhas(v ?? undefined))}
      />

      <Text size="xs" c="dimmed">
        Útil: {Math.round(util.width)}pt · colunas ocupam {Math.round(larguraDasColunas)}pt
      </Text>
      {estoura && (
        <Alert color="orange" p="xs" data-testid="aviso-estouro-colunas">
          <Text size="xs">As colunas excedem a largura útil — o engine recusaria; ajuste largura/espaçamento.</Text>
        </Alert>
      )}
    </Stack>
  );
}
