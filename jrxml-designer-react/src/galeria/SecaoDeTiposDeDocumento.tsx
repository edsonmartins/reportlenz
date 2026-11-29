/**
 * "Novo modelo para…" (ADR-028 §5): os tipos de documento da aplicação, cada
 * um abrindo um template em branco com o contrato do tipo. Sem tipos — ou sem
 * o recurso no serviço (registro desligado, papel sem acesso, serviço antigo) —
 * a seção simplesmente não aparece.
 */
import { Badge, Button, Card, Group, SimpleGrid, Stack, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { useInstancia } from '../instancia';
import { useDocumentoStore } from '../store/documentoStore';
import { templateDoTipo, type TipoDeDocumento } from './tiposDeDocumento';

export function SecaoDeTiposDeDocumento() {
  const instancia = useInstancia();
  const novoDocumento = useDocumentoStore((s) => s.novoDocumento);
  const [tipos, setTipos] = useState<TipoDeDocumento[]>([]);

  useEffect(() => {
    let cancelado = false;
    void (async () => {
      try {
        const resposta = await instancia.api('/documentos/tipos');
        if (!resposta.ok) return;
        const corpo = (await resposta.json()) as unknown;
        if (!cancelado && Array.isArray(corpo)) setTipos(corpo as TipoDeDocumento[]);
      } catch {
        // Serviço sem o recurso ou fora do ar: a galeria segue só com os modelos.
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [instancia]);

  if (tipos.length === 0) return null;
  return (
    <Stack gap={6} mt="xs" data-testid="tipos-de-documento">
      <Text size="xs" fw={700} tt="uppercase" c="dimmed">
        Novo modelo para…
      </Text>
      <Text size="xs" c="dimmed">
        Documentos que a aplicação imprime. O modelo nasce com o contrato do tipo e serve para vincular a ele.
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm">
        {tipos.map((tipo) => {
          const apresentacao = tipo.parametros.filter((p) => p.papel === 'apresentacao').length;
          return (
            <Card key={tipo.codigo} withBorder padding="sm" data-testid={`tipo-${tipo.codigo}`}>
              <Stack gap={6} h="100%" justify="space-between">
                <div>
                  <Group gap={6} mb={4}>
                    <Text fw={600} size="sm">
                      {tipo.descricao}
                    </Text>
                    <Badge size="xs" variant="light">
                      {tipo.codigo}
                    </Badge>
                  </Group>
                  <Text size="xs" c="dimmed">
                    {apresentacao > 0 ? `${apresentacao} parâmetro(s) de apresentação` : 'Sem parâmetros de apresentação'}
                  </Text>
                </div>
                <Group justify="flex-end">
                  <Button
                    size="compact-xs"
                    variant="light"
                    onClick={() => {
                      instancia.preview.getState().reiniciar();
                      novoDocumento(templateDoTipo(tipo));
                    }}
                  >
                    Usar
                  </Button>
                </Group>
              </Stack>
            </Card>
          );
        })}
      </SimpleGrid>
    </Stack>
  );
}
