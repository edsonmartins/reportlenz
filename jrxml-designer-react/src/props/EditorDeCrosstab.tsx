/**
 * Editor da tabela cruzada (REP-20, ADR-033 §4): origem dos dados, grupos de linha e de coluna (campo e
 * total), medidas (campo e cálculo) e a expressão das células. O que o modelo guarda e não edita
 * (ordenação por medida, percentual, estilo da célula) segue intacto.
 */
import { Button, Checkbox, Group, Select, Stack, Text } from '@mantine/core';
import type { CalculoDaMedida, CrosstabElement, FieldDecl, GrupoDaCrosstab } from '@archbase/reportlenz-jrxml-core';
import { BUILTIN_PARAMETERS, CALCULOS_DA_MEDIDA, MAXIMO_DE_GRUPOS_DA_CROSSTAB, variaveisDaCrosstab } from '@archbase/reportlenz-jrxml-core';
import { ExpressionEditor } from '../expression/ExpressionEditor';
import type { CaminhoDeElemento } from '../store/documentoStore';
import { useDocumentoStore } from '../store/documentoStore';
import type { EixoDaCrosstab } from '../store/mutacoes';
import {
  adicionarGrupoDaCrosstab,
  camposDaOrigem,
  definirCampoDoGrupo,
  definirExpressaoDaCelula,
  definirMedidaDaCrosstab,
  definirOrigemDaCrosstab,
  definirTotalDoGrupo,
  removerGrupoDaCrosstab,
} from '../store/mutacoes';

export const ROTULO_DO_CALCULO: Record<CalculoDaMedida, string> = {
  Sum: 'Soma',
  Count: 'Contagem',
  DistinctCount: 'Contagem de distintos',
  Average: 'Média',
  Lowest: 'Menor',
  Highest: 'Maior',
  First: 'Primeiro',
  Nothing: 'Último',
};

/** Nome do campo quando a expressão é só `$F{campo}`. */
const campoDaExpressao = (expressao: string) => /^\$F\{([^}]+)\}$/.exec(expressao.trim())?.[1] ?? null;

function rotuloDaCelula(linha: string | undefined, coluna: string | undefined): string {
  if (!linha && !coluna) return 'Dados';
  if (linha && coluna) return `Total geral (${linha} × ${coluna})`;
  return linha ? `Total de ${linha}` : `Total de ${coluna ?? ''}`;
}

interface Props {
  caminho: CaminhoDeElemento;
  crosstab: CrosstabElement;
}

export function EditorDeCrosstab({ caminho, crosstab: x }: Props) {
  const template = useDocumentoStore((s) => s.template);
  const mutarTemplate = useDocumentoStore((s) => s.mutarTemplate);
  if (!template) return null;
  const colecoes = template.dataContract.fields.filter((f) => f.type === 'collection');
  const campos = camposDaOrigem(template, x.datasetField).filter((f) => f.type !== 'collection');
  const opcoes = campos.map((f) => ({ value: f.name, label: `$F{${f.name}}` }));
  const campoPorNome = (nome: string | null): FieldDecl | undefined => campos.find((f) => f.name === nome);
  const escopoDasCelulas = { fields: [], parameters: [...BUILTIN_PARAMETERS], variables: variaveisDaCrosstab(x) };

  const secaoDeGrupos = (eixo: EixoDaCrosstab, grupos: readonly GrupoDaCrosstab[]) => (
    <Stack gap={4}>
      <Text size="xs" fw={600}>
        {eixo === 'linha' ? 'Linhas' : 'Colunas'}
      </Text>
      {grupos.map((g, i) => (
        <Group key={g.name} gap={4} wrap="nowrap">
          <Select
            size="xs"
            style={{ flex: 1 }}
            aria-label={`Campo do grupo ${g.name}`}
            data={opcoes}
            value={campoDaExpressao(g.bucketExpression)}
            placeholder={g.bucketExpression}
            onChange={(v) => {
              const campo = campoPorNome(v);
              if (campo) mutarTemplate(definirCampoDoGrupo(caminho, eixo, i, campo));
            }}
            allowDeselect={false}
          />
          <Checkbox
            size="xs"
            label="Total"
            aria-label={`Total do grupo ${g.name}`}
            checked={(g.totalPosition ?? 'None') !== 'None'}
            onChange={(e) => mutarTemplate(definirTotalDoGrupo(caminho, eixo, i, e.currentTarget.checked))}
          />
        </Group>
      ))}
      <Group gap={4}>
        <Button
          size="compact-xs"
          variant="light"
          disabled={grupos.length >= MAXIMO_DE_GRUPOS_DA_CROSSTAB}
          onClick={() => mutarTemplate(adicionarGrupoDaCrosstab(caminho, eixo))}
        >
          {eixo === 'linha' ? '+ grupo de linha' : '+ grupo de coluna'}
        </Button>
        {grupos.length > 1 && (
          <Button size="compact-xs" variant="subtle" color="red" onClick={() => mutarTemplate(removerGrupoDaCrosstab(caminho, eixo))}>
            − último
          </Button>
        )}
      </Group>
    </Stack>
  );

  return (
    <Stack gap="xs">
      <Select
        size="xs"
        label="Dados"
        aria-label="Dados da tabela cruzada"
        data={[{ value: '', label: 'Linhas do relatório' }, ...colecoes.map((c) => ({ value: c.name, label: `$F{${c.name}}` }))]}
        value={x.datasetField ?? ''}
        onChange={(v) => mutarTemplate(definirOrigemDaCrosstab(caminho, v || undefined))}
        allowDeselect={false}
      />
      {secaoDeGrupos('linha', x.rowGroups)}
      {secaoDeGrupos('coluna', x.columnGroups)}
      <Stack gap={4}>
        <Text size="xs" fw={600}>
          Medidas
        </Text>
        {x.measures.map((m, i) => (
          <Group key={m.name} gap={4} wrap="nowrap">
            <Select
              size="xs"
              style={{ flex: 1 }}
              aria-label={`Campo da medida ${m.name}`}
              data={opcoes}
              value={campoDaExpressao(m.valueExpression)}
              placeholder={m.valueExpression}
              onChange={(v) => {
                const campo = campoPorNome(v);
                if (campo) mutarTemplate(definirMedidaDaCrosstab(caminho, i, { campo }));
              }}
              allowDeselect={false}
            />
            <Select
              size="xs"
              w={130}
              aria-label={`Cálculo da medida ${m.name}`}
              data={CALCULOS_DA_MEDIDA.map((c) => ({ value: c, label: ROTULO_DO_CALCULO[c] }))}
              value={m.calculation ?? 'Nothing'}
              onChange={(v) => {
                const calculation = CALCULOS_DA_MEDIDA.find((c) => c === v);
                if (calculation) mutarTemplate(definirMedidaDaCrosstab(caminho, i, { calculation }));
              }}
              allowDeselect={false}
            />
          </Group>
        ))}
      </Stack>
      <Stack gap={4}>
        <Text size="xs" fw={600}>
          Células
        </Text>
        {x.cells.map((c, i) => {
          const campo = c.contents.elements.find((e) => e.kind === 'textField');
          const rotulo = rotuloDaCelula(c.rowTotalGroup, c.columnTotalGroup);
          return campo?.kind === 'textField' ? (
            <Stack key={`${c.rowTotalGroup ?? ''}|${c.columnTotalGroup ?? ''}`} gap={2}>
              <Text size="xs" c="dimmed">
                {rotulo}
              </Text>
              <ExpressionEditor
                valor={campo.expression}
                escopo={escopoDasCelulas}
                onCommit={(v) => mutarTemplate(definirExpressaoDaCelula(caminho, i, v))}
                aria-label={`Célula: ${rotulo}`}
              />
            </Stack>
          ) : (
            <Text key={`${c.rowTotalGroup ?? ''}|${c.columnTotalGroup ?? ''}`} size="xs" c="dimmed">
              {`${rotulo}: ${c.contents.elements.length} elemento(s)`}
            </Text>
          );
        })}
        <Text size="xs" c="dimmed">
          Nas células valem só as variáveis da tabela: o grupo, a medida e os totais _ALL.
        </Text>
      </Stack>
    </Stack>
  );
}
