/**
 * Painel de conversa do copiloto (ADR-029 D5; copiloto-no-editor/4.4, REP-29).
 *
 * Drawer lateral SEM overlay: o usuário vê o relatório mudar enquanto a IA
 * trabalha. Mostra o texto em streaming, cada ação aplicada (ou recusada), o
 * botão Parar, e ao fim do turno "Manter" / "Desfazer o turno" — o turno
 * inteiro é um passo de desfazer (REP-27). Nada aqui salva nem publica.
 */
import { Alert, Badge, Button, Drawer, Group, Paper, ScrollArea, Stack, Text, Textarea, Tooltip } from '@mantine/core';
import { useRef, useState } from 'react';
import { useInstancia } from '../instancia';
import { useDocumentoStore } from '../store/documentoStore';
import type { Chamada, DesfechoDoTurno, Mensagem } from './conversa';
import { ErroDoCopiloto, executarTurno } from './conversa';
import type { AcaoRapida, EstadoParaAcoes, PedidoDaAcao } from './acoesRapidas';
import { ACOES_RAPIDAS } from './acoesRapidas';
import { AssistenteDrawer } from '../assistente/AssistenteDrawer';
import type { ResultadoDeFerramenta } from './ferramentas';

interface Acao {
  chamada: Chamada;
  resultado: ResultadoDeFerramenta;
}

type Item =
  | { tipo: 'usuario'; texto: string }
  | { tipo: 'assistente'; texto: string; acoes: Acao[] }
  | { tipo: 'aviso'; texto: string; cor: 'orange' | 'yellow' | 'gray' };

const ROTULOS: Record<string, string> = {
  inserir_elemento: 'Inseriu elemento',
  definir_propriedades: 'Alterou propriedades',
  mover_redimensionar: 'Moveu/redimensionou',
  remover_elementos: 'Removeu elementos',
  definir_banda: 'Ajustou banda',
  definir_grupo: 'Ajustou grupo',
  remover_grupo: 'Removeu grupo',
  adicionar_coluna_tabela: 'Adicionou coluna',
  definir_campo: 'Declarou campo',
  definir_parametro: 'Declarou parâmetro',
  definir_variavel: 'Declarou variável',
  remover_do_contrato: 'Removeu do contrato',
  definir_estilo: 'Ajustou estilo',
  definir_pagina: 'Ajustou a página',
  validar_relatorio: 'Validou o relatório',
};

/** Alvo legível da chamada (banda, caminho, nome), sem despejar o JSON. */
function alvo(chamada: Chamada): string {
  try {
    const a = JSON.parse(chamada.argumentos) as Record<string, unknown>;
    const v = a.caminho ?? a.banda ?? a.nome ?? (Array.isArray(a.caminhos) ? a.caminhos.join(', ') : undefined);
    return typeof v === 'string' ? v : '';
  } catch {
    return '';
  }
}

function LinhaDeAcao({ acao }: { acao: Acao }) {
  const { chamada, resultado } = acao;
  const rotulo = ROTULOS[chamada.nome] ?? chamada.nome;
  const onde = alvo(chamada);
  return (
    <Text size="xs" c={resultado.ok ? undefined : 'orange'} data-testid="copiloto-acao">
      {resultado.ok ? '✓' : '✗'} {rotulo}
      {onde ? ` · ${onde}` : ''}
      {!resultado.ok && resultado.erro ? ` — recusado: ${resultado.erro}` : ''}
      {resultado.ok && resultado.novosProblemas.length > 0 ? ` — ${resultado.novosProblemas.length} problema(s) novo(s)` : ''}
    </Text>
  );
}

export function PainelDoCopiloto({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const instancia = useInstancia();
  const [mensagem, setMensagem] = useState('');
  const [itens, setItens] = useState<Item[]>([]);
  const [historico, setHistorico] = useState<Mensagem[]>([]);
  const [rodando, setRodando] = useState(false);
  const [desfecho, setDesfecho] = useState<DesfechoDoTurno | null>(null);
  const [acaoPendente, setAcaoPendente] = useState<AcaoRapida | null>(null);
  const [assistenteAberto, setAssistenteAberto] = useState(false);
  const controle = useRef<AbortController | null>(null);
  const temDocumento = useDocumentoStore((s) => s.template !== null);
  // Re-render quando seleção ou problemas mudam (disponibilidade das ações).
  useDocumentoStore((s) => s.selecao);
  useDocumentoStore((s) => s.problemas);

  /** Atualiza o último item do assistente (cria se preciso). */
  const noAssistente = (mudar: (item: Extract<Item, { tipo: 'assistente' }>) => Extract<Item, { tipo: 'assistente' }>) => {
    setItens((atual) => {
      const ultimo = atual[atual.length - 1];
      if (ultimo?.tipo === 'assistente') return [...atual.slice(0, -1), mudar(ultimo)];
      return [...atual, mudar({ tipo: 'assistente', texto: '', acoes: [] })];
    });
  };

  /** Estado do documento para as ações rápidas (lido na hora do clique). */
  const estadoParaAcoes = (): EstadoParaAcoes | null => {
    const { template, selecao, problemas } = instancia.documento.getState();
    return template ? { template, selecao, problemas } : null;
  };

  /** Envia um pedido: o texto digitado, a ação de expressão pendente ou uma ação rápida. */
  const enviar = async (pedidoPronto?: PedidoDaAcao) => {
    if (rodando) return;
    let pedido = pedidoPronto;
    if (!pedido) {
      const texto = mensagem.trim();
      if (!texto) return;
      const estado = estadoParaAcoes();
      pedido = acaoPendente && estado ? acaoPendente.montar(estado, texto) : { mensagem: texto, resumo: texto };
      setMensagem('');
      setAcaoPendente(null);
    }
    const { resumo } = pedido;
    setDesfecho(null);
    setItens((atual) => [...atual, { tipo: 'usuario', texto: resumo }, { tipo: 'assistente', texto: '', acoes: [] }]);
    setRodando(true);
    const ac = new AbortController();
    controle.current = ac;
    try {
      const fim = await executarTurno({
        api: instancia.api,
        documento: instancia.documento,
        historico,
        mensagem: pedido.mensagem,
        ferramentas: pedido.ferramentas,
        guarda: pedido.guarda,
        sinal: ac.signal,
        aoProgresso: (p) => {
          if (p.tipo === 'texto') noAssistente((it) => ({ ...it, texto: it.texto + p.texto }));
          if (p.tipo === 'acao') noAssistente((it) => ({ ...it, acoes: [...it.acoes, { chamada: p.chamada, resultado: p.resultado }] }));
        },
      });
      setHistorico(fim.historico);
      setDesfecho(fim);
      if (fim.motivo === 'limite') {
        setItens((a) => [...a, { tipo: 'aviso', cor: 'yellow', texto: 'A IA chegou ao limite de rodadas deste pedido. Revise o resultado ou peça para continuar.' }]);
      } else if (fim.motivo === 'parado') {
        setItens((a) => [...a, { tipo: 'aviso', cor: 'gray', texto: 'Parado. O que já foi aplicado continua no relatório.' }]);
      }
    } catch (e) {
      const erro = e instanceof ErroDoCopiloto ? e.message : String(e);
      setItens((a) => [...a, { tipo: 'aviso', cor: 'orange', texto: erro }]);
      // O turno já foi encerrado no store; o que mudou ainda pode ser desfeito.
      const st = instancia.documento.getState();
      if (st.ultimoTurnoDaIa) setDesfecho({ motivo: 'parado', historico, mudou: true, tokens: { entrada: 0, saida: 0 } });
    } finally {
      setRodando(false);
      controle.current = null;
    }
  };

  const desfazerTurno = () => {
    const ok = instancia.documento.getState().desfazerTurnoDaIa();
    setItens((a) => [
      ...a,
      ok
        ? { tipo: 'aviso', cor: 'gray', texto: 'Turno desfeito: o relatório voltou ao estado de antes do pedido.' }
        : { tipo: 'aviso', cor: 'yellow', texto: 'Você editou o relatório depois do turno; use o Desfazer do editor (Ctrl+Z).' },
    ]);
    setDesfecho(null);
  };

  const novaConversa = () => {
    setItens([]);
    setHistorico([]);
    setDesfecho(null);
  };

  return (
    <Drawer
      opened={aberto}
      onClose={onFechar}
      position="right"
      size={400}
      withOverlay={false}
      lockScroll={false}
      trapFocus={false}
      transitionProps={{ duration: 0 }}
      title={
        <Group gap={8}>
          <Text fw={600}>💬 Copiloto</Text>
          <Badge size="xs" variant="light">beta</Badge>
        </Group>
      }
    >
      <Stack gap="sm" data-testid="painel-do-copiloto">
        <Text size="xs" c="dimmed">
          Peça mudanças no relatório aberto; a IA edita o documento e você vê no canvas. Vão ao provedor de IA a
          sua mensagem, a estrutura do relatório e o contrato (nomes e tipos) — nunca dados. Nada é salvo nem
          publicado sem você.
        </Text>

        <ScrollArea.Autosize mah="55vh">
          <Stack gap={6}>
            {itens.map((item, i) => {
              if (item.tipo === 'usuario') {
                return (
                  <Paper key={i} p={6} bg="gray.1" data-testid="copiloto-usuario">
                    <Text size="sm">{item.texto}</Text>
                  </Paper>
                );
              }
              if (item.tipo === 'aviso') {
                return (
                  <Alert key={i} color={item.cor} p="xs" data-testid="copiloto-aviso">
                    <Text size="xs">{item.texto}</Text>
                  </Alert>
                );
              }
              return (
                <Stack key={i} gap={2} data-testid="copiloto-assistente">
                  {item.texto && <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{item.texto}</Text>}
                  {item.acoes.map((a, j) => (
                    <LinhaDeAcao key={j} acao={a} />
                  ))}
                  {rodando && i === itens.length - 1 && <Text size="xs" c="dimmed">trabalhando…</Text>}
                </Stack>
              );
            })}
          </Stack>
        </ScrollArea.Autosize>

        {desfecho?.mudou && !rodando && (
          <Group gap={6} data-testid="copiloto-revisao">
            <Button size="compact-xs" variant="light" color="green" onClick={() => setDesfecho(null)}>
              Manter
            </Button>
            <Button size="compact-xs" variant="light" color="red" onClick={desfazerTurno}>
              Desfazer o turno
            </Button>
            {desfecho.modelo && (
              <Text size="xs" c="dimmed">
                {desfecho.modelo} · {desfecho.tokens.entrada + desfecho.tokens.saida} tokens
              </Text>
            )}
          </Group>
        )}

        <Group gap={4} data-testid="copiloto-acoes-rapidas">
          {ACOES_RAPIDAS.map((acao) => {
            const estado = estadoParaAcoes();
            const motivo = estado ? acao.indisponivel(estado) : 'nenhum relatório aberto';
            return (
              <Tooltip key={acao.id} label={motivo ? `${acao.dica} (${motivo})` : acao.dica} multiline w={260}>
                <Button
                  size="compact-xs"
                  variant={acaoPendente?.id === acao.id ? 'filled' : 'default'}
                  disabled={rodando || motivo !== null}
                  onClick={() => {
                    if (!estado) return;
                    if (acao.pedeTexto) {
                      setAcaoPendente(acaoPendente?.id === acao.id ? null : acao);
                      return;
                    }
                    void enviar(acao.montar(estado));
                  }}
                >
                  {acao.rotulo}
                </Button>
              </Tooltip>
            );
          })}
        </Group>
        {acaoPendente && (
          <Text size="xs" c="violet" data-testid="copiloto-acao-pendente">
            {acaoPendente.rotulo}: descreva abaixo o valor que o elemento selecionado deve mostrar.
          </Text>
        )}

        <Textarea
          aria-label="Mensagem ao copiloto"
          placeholder={
            acaoPendente ? 'ex.: nome do cliente em maiúsculas, ou "—" quando vazio' : 'ex.: põe um subtotal por categoria no rodapé do grupo'
          }
          rows={3}
          disabled={!temDocumento}
          value={mensagem}
          onChange={(e) => setMensagem(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void enviar();
            }
          }}
        />
        <Group gap={6} justify="space-between">
          <Group gap={4}>
            <Button size="compact-xs" variant="subtle" onClick={novaConversa} disabled={rodando || itens.length === 0}>
              Nova conversa
            </Button>
            <Tooltip label="Descrever um relatório do zero: a IA devolve um rascunho inteiro para revisar antes de carregar (RFC-005)">
              <Button size="compact-xs" variant="subtle" color="violet" onClick={() => setAssistenteAberto(true)} disabled={rodando}>
                Gerar do zero…
              </Button>
            </Tooltip>
          </Group>
          {rodando ? (
            <Button size="xs" color="red" variant="light" onClick={() => controle.current?.abort()}>
              Parar
            </Button>
          ) : (
            <Button size="xs" disabled={!mensagem.trim() || !temDocumento} onClick={() => void enviar()}>
              Enviar
            </Button>
          )}
        </Group>
      </Stack>
      <AssistenteDrawer aberto={assistenteAberto} onFechar={() => setAssistenteAberto(false)} />
    </Drawer>
  );
}
