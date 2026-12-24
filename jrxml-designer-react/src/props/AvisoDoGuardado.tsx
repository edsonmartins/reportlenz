import { Alert, Code, Group, Text } from '@mantine/core';
import type { Preservado } from '@archbase/reportlenz-jrxml-core';

const MAX_VALOR = 40;

/**
 * O que o JRXML trouxe e o modelo não conhece (REP-10), em rótulos curtos: `positionType="Float"`
 * para atributo, `<box>` para elemento (com a contagem quando repete).
 */
export function descreverGuardado(...partes: (Preservado | undefined)[]): string[] {
  const atributos: string[] = [];
  const tags = new Map<string, number>();
  for (const p of partes) {
    for (const [nome, valor] of Object.entries(p?.atributos ?? {})) {
      atributos.push(`${nome}="${valor.length > MAX_VALOR ? `${valor.slice(0, MAX_VALOR)}…` : valor}"`);
    }
    for (const filho of p?.filhos ?? []) tags.set(filho.tag, (tags.get(filho.tag) ?? 0) + 1);
  }
  return [...atributos, ...[...tags].map(([tag, n]) => (n > 1 ? `<${tag}> ×${n}` : `<${tag}>`))];
}

/**
 * Aviso no painel: estes itens vieram no JRXML (do Studio, em geral) e voltam ao salvar, mas o
 * designer não os edita. Some quando não há nada guardado.
 */
export function AvisoDoGuardado({ partes }: { partes: (Preservado | undefined)[] }) {
  const itens = descreverGuardado(...partes);
  if (itens.length === 0) return null;
  return (
    <Alert data-testid="aviso-preservado" color="gray" variant="light" p="xs" title="Preservado do JRXML">
      <Text size="xs" mb={4}>
        Veio no arquivo e volta ao salvar, mas não é editável aqui:
      </Text>
      <Group gap={4}>
        {itens.map((item) => (
          <Code key={item} fz="xs">
            {item}
          </Code>
        ))}
      </Group>
    </Alert>
  );
}
