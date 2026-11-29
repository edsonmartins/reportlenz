/**
 * `<ReportLenzImprimir>` — imprimir a partir da tela da aplicação (ADR-028 §4).
 *
 * A tela diz QUAL documento (`tipo`) e passa o que já sabe: `parametros`
 * travados e `valoresIniciais` sugeridos. O componente oferece os modelos
 * vinculados, pergunta só o que falta (ou o que o tipo marca como
 * `solicitar`), chama `onAntesDeExecutar` e mostra o PDF com imprimir e
 * baixar. Os DADOS nunca saem daqui: o backend os monta (Push, ADR-003).
 */
import { Alert, Button, Group, Menu, Modal, Stack, Text, type ButtonProps } from '@mantine/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { criarClienteDaApi } from './api/cliente';
import type { PropsDeConexao } from './ReportLenzDesigner';
import type { ParametroDoTipo } from './galeria/tiposDeDocumento';
import { FormularioDeParametros } from './imprimir/FormularioDeParametros';
import {
  aPerguntar,
  editaveis,
  fixas,
  modelosUsaveis,
  paraEnviar,
  resolver,
  violacoesLocais,
  type ModeloVinculado,
  type TipoComModelos,
  type Valores,
} from './imprimir/resolucao';

export type DecisaoDeExecucao =
  | { readonly acao: 'executar'; readonly parametros: Valores }
  | { readonly acao: 'cancelar'; readonly motivo?: string };

/** O momento antes de executar (ADR-028 §4): completar, conferir ou cancelar. */
export interface ContextoDeExecucao {
  tipo: string;
  modelo: string;
  /** Resolvidos até o formulário (padrão, constantes, tela e usuário). */
  parametros: Valores;
  definicoes: ParametroDoTipo[];
  /** Executa com estes parâmetros (sem argumento: os de `parametros`). */
  executar(parametros?: Valores): DecisaoDeExecucao;
  cancelar(motivo?: string): DecisaoDeExecucao;
}

export interface EventoExecutado {
  tipo: string;
  modelo: string;
  versao: number;
}

export interface ReportLenzImprimirProps extends PropsDeConexao {
  /** Código do tipo de documento (ex.: `vendas.pedido`). */
  tipo: string;
  /** Travados pela tela: valem para esta execução e não aparecem como campo. */
  parametros?: Valores;
  /** Sugeridos pela tela: preenchem o formulário, o usuário pode trocar. */
  valoresIniciais?: Valores;
  /** Modelo fixo; sem ele, o padrão (ou o menu, havendo mais de um). */
  modelo?: string;
  /** Texto do botão. Padrão: "Imprimir". */
  rotulo?: ReactNode;
  disabled?: boolean;
  /** Aparência do botão (Mantine). */
  botao?: Omit<ButtonProps, 'children' | 'onClick' | 'loading' | 'disabled'>;
  onAntesDeExecutar?: (ctx: ContextoDeExecucao) => DecisaoDeExecucao | Promise<DecisaoDeExecucao>;
  onExecutado?: (evento: EventoExecutado) => void;
}

interface ErroDoServico {
  codigo?: string;
  mensagem?: string;
  violacoes?: { parametro: string | null; mensagem: string }[];
  problemas?: string[];
}

type Fase = 'ocioso' | 'carregando' | 'menu' | 'formulario' | 'executando' | 'pdf' | 'erro';

const MENSAGENS: Record<string, string> = {
  DOCUMENTO_NAO_ENCONTRADO: 'Documento não encontrado.',
  TIPO_INEXISTENTE: 'Este documento não está disponível.',
  SEM_MODELO: 'Nenhum modelo foi vinculado a este documento.',
  MODELO_NAO_VINCULADO: 'O modelo pedido não está vinculado a este documento.',
  VINCULO_INCOMPATIVEL: 'O modelo vinculado não serve mais a este documento.',
};

export function ReportLenzImprimir(props: ReportLenzImprimirProps) {
  const atuais = useRef(props);
  atuais.current = props;
  const [api] = useState(
    () => (caminho: string, init?: RequestInit) =>
      criarClienteDaApi({
        apiBaseUrl: atuais.current.apiBaseUrl,
        getAccessToken: () => atuais.current.getAccessToken?.(),
        getHeaders: () => atuais.current.getHeaders?.() ?? {},
        onNaoAutorizado: () => atuais.current.onNaoAutorizado?.(),
      })(caminho, init),
  );

  const [fase, setFase] = useState<Fase>('ocioso');
  const [tipo, setTipo] = useState<TipoComModelos | null>(null);
  const [modelo, setModelo] = useState<ModeloVinculado | null>(null);
  const [valores, setValores] = useState<Valores>({});
  const [perguntados, setPerguntados] = useState<ParametroDoTipo[]>([]);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [pdf, setPdf] = useState<string | null>(null);
  const quadro = useRef<HTMLIFrameElement>(null);

  // O PDF é um object URL: liberado ao fechar e ao desmontar.
  useEffect(() => () => {
    if (pdf) URL.revokeObjectURL(pdf);
  }, [pdf]);

  const tela = () => ({ parametros: atuais.current.parametros, valoresIniciais: atuais.current.valoresIniciais });

  function fechar() {
    setFase('ocioso');
    setPdf(null);
    setMensagem(null);
    setErros({});
  }

  function falhar(texto: string) {
    setMensagem(texto);
    setFase('erro');
  }

  async function carregarTipo(): Promise<TipoComModelos | null> {
    if (tipo && tipo.codigo === atuais.current.tipo) return tipo;
    const r = await api(`/documentos/${encodeURIComponent(atuais.current.tipo)}`);
    if (!r.ok) {
      const corpo = (await r.json().catch(() => ({}))) as ErroDoServico;
      falhar((corpo.codigo && MENSAGENS[corpo.codigo]) ?? corpo.mensagem ?? `falha ao carregar o documento (HTTP ${r.status})`);
      return null;
    }
    const t = (await r.json()) as TipoComModelos;
    setTipo(t);
    return t;
  }

  async function aoClicar() {
    setMensagem(null);
    setFase('carregando');
    try {
      const t = await carregarTipo();
      if (!t) return;
      const usaveis = modelosUsaveis(t);
      const pedido = atuais.current.modelo;
      if (pedido) {
        const m = t.modelos.find((x) => x.codename === pedido);
        if (!m) return falhar(MENSAGENS.MODELO_NAO_VINCULADO!);
        if (!m.valido) return falhar(MENSAGENS.VINCULO_INCOMPATIVEL!);
        return iniciar(t, m);
      }
      if (usaveis.length === 0) return falhar(t.modelos.length === 0 ? MENSAGENS.SEM_MODELO! : MENSAGENS.VINCULO_INCOMPATIVEL!);
      if (usaveis.length === 1) return iniciar(t, usaveis[0]!);
      setFase('menu');
    } catch (e) {
      falhar(e instanceof Error ? e.message : String(e));
    }
  }

  function iniciar(t: TipoComModelos, m: ModeloVinculado) {
    setModelo(m);
    const v = resolver(t, m, tela());
    const pergunta = aPerguntar(t, m, tela(), v);
    setValores(v);
    setPerguntados(pergunta);
    setErros({});
    if (pergunta.length > 0) {
      setFase('formulario');
      return;
    }
    void executar(t, m, v, pergunta);
  }

  async function executar(t: TipoComModelos, m: ModeloVinculado, v: Valores, pergunta: ParametroDoTipo[]) {
    const locais = violacoesLocais(pergunta, v);
    if (Object.keys(locais).length > 0) {
      setErros(locais);
      return;
    }
    setMensagem(null);
    let enviar = paraEnviar(v, m);
    const antes = atuais.current.onAntesDeExecutar;
    if (antes) {
      try {
        const decisao = await antes({
          tipo: t.codigo,
          modelo: m.codename,
          parametros: { ...v },
          definicoes: t.parametros,
          executar: (p) => ({ acao: 'executar', parametros: p ?? { ...v } }),
          cancelar: (motivo) => ({ acao: 'cancelar', ...(motivo !== undefined ? { motivo } : {}) }),
        });
        if (decisao.acao === 'cancelar') {
          const texto = decisao.motivo ?? 'Impressão cancelada.';
          if (pergunta.length > 0) {
            setMensagem(texto);
            setFase('formulario');
          } else {
            falhar(texto);
          }
          return;
        }
        enviar = paraEnviar(decisao.parametros, m);
      } catch (e) {
        return falhar(e instanceof Error ? e.message : String(e));
      }
    }

    setFase('executando');
    try {
      const r = await api(`/documentos/${encodeURIComponent(t.codigo)}/pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelo: m.codename, parametros: enviar }),
      });
      if (!r.ok) {
        const corpo = (await r.json().catch(() => ({}))) as ErroDoServico;
        if (r.status === 422 && corpo.violacoes) {
          const porCampo: Record<string, string> = {};
          const gerais: string[] = [];
          const podeCorrigir = new Set(editaveis(t, m, tela()).map((p) => p.nome));
          for (const x of corpo.violacoes) {
            if (x.parametro && podeCorrigir.has(x.parametro)) porCampo[x.parametro] = x.mensagem;
            else gerais.push(x.parametro ? `${x.parametro}: ${x.mensagem}` : x.mensagem);
          }
          if (Object.keys(porCampo).length > 0) {
            // Abre (ou mantém) o formulário com os campos que o usuário pode corrigir.
            const nomes = new Set([...pergunta.map((p) => p.nome), ...Object.keys(porCampo)]);
            setPerguntados(t.parametros.filter((p) => nomes.has(p.nome)));
            setValores(v);
            setErros(porCampo);
            setMensagem(gerais.length > 0 ? gerais.join('; ') : null);
            setFase('formulario');
            return;
          }
          return falhar(gerais.join('; ') || corpo.mensagem || 'parâmetros inválidos');
        }
        const detalhe = corpo.problemas && corpo.problemas.length > 0 ? ` (${corpo.problemas.join('; ')})` : '';
        return falhar(((corpo.codigo && MENSAGENS[corpo.codigo]) ?? corpo.mensagem ?? `falha na impressão (HTTP ${r.status})`) + detalhe);
      }
      const blob = await r.blob();
      setPdf(URL.createObjectURL(blob));
      setFase('pdf');
      atuais.current.onExecutado?.({
        tipo: t.codigo,
        modelo: r.headers.get('X-ReportLenz-Modelo') ?? m.codename,
        versao: Number(r.headers.get('X-ReportLenz-Versao') ?? m.versao ?? 0),
      });
    } catch (e) {
      falhar(e instanceof Error ? e.message : String(e));
    }
  }

  const ocupado = fase === 'carregando' || (fase === 'executando' && perguntados.length === 0);
  const botao = (
    <Button {...props.botao} loading={ocupado} disabled={props.disabled} onClick={() => void aoClicar()} data-testid="imprimir">
      {props.rotulo ?? 'Imprimir'}
    </Button>
  );

  const fixasDoModelo = modelo && tipo
    ? Object.entries(fixas(modelo)).flatMap(([nome, valor]) => {
        const parametro = tipo.parametros.find((p) => p.nome === nome);
        return parametro ? [{ parametro, valor }] : [];
      })
    : [];

  return (
    <>
      {fase === 'menu' && tipo ? (
        <Menu opened onChange={(aberto) => !aberto && setFase('ocioso')} transitionProps={{ duration: 0 }}>
          <Menu.Target>{botao}</Menu.Target>
          <Menu.Dropdown data-testid="menu-de-modelos">
            {modelosUsaveis(tipo).map((m) => (
              <Menu.Item key={m.codename} onClick={() => iniciar(tipo, m)} data-testid={`modelo-${m.codename}`}>
                {m.codename}
                {m.padrao ? ' (padrão)' : ''}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      ) : (
        botao
      )}

      <Modal
        opened={fase === 'formulario' || (fase === 'executando' && perguntados.length > 0)}
        onClose={fechar}
        title={tipo?.descricao ?? 'Imprimir'}
        transitionProps={{ duration: 0 }}
      >
        {tipo && modelo && (
          <Stack gap="sm">
            {mensagem && (
              <Alert color="orange" data-testid="mensagem-de-impressao">
                {mensagem}
              </Alert>
            )}
            <FormularioDeParametros
              api={api}
              tipo={tipo.codigo}
              perguntados={perguntados}
              fixas={fixasDoModelo}
              valores={valores}
              erros={erros}
              onChange={(nome, valor) => {
                setValores((atual) => ({ ...atual, [nome]: valor }));
                setErros((atual) => {
                  const resto = { ...atual };
                  delete resto[nome];
                  return resto;
                });
              }}
            />
            <Group justify="flex-end">
              <Button variant="default" onClick={fechar}>
                Cancelar
              </Button>
              <Button loading={fase === 'executando'} onClick={() => void executar(tipo, modelo, valores, perguntados)} data-testid="gerar">
                Gerar
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>

      <Modal opened={fase === 'pdf'} onClose={fechar} title={tipo?.descricao ?? 'Documento'} size="xl" transitionProps={{ duration: 0 }}>
        {pdf && (
          <Stack gap="sm">
            <iframe ref={quadro} src={pdf} title="documento" style={{ width: '100%', height: '70vh', border: 0 }} data-testid="pdf" />
            <Group justify="flex-end">
              <Button variant="default" onClick={() => quadro.current?.contentWindow?.print()} data-testid="imprimir-pdf">
                Imprimir
              </Button>
              <Button component="a" href={pdf} download={`${props.tipo}.pdf`} variant="light" data-testid="baixar-pdf">
                Baixar
              </Button>
              <Button onClick={fechar}>Fechar</Button>
            </Group>
          </Stack>
        )}
      </Modal>

      <Modal opened={fase === 'erro'} onClose={fechar} title="Imprimir" transitionProps={{ duration: 0 }}>
        <Stack gap="sm">
          <Text size="sm" data-testid="erro-de-impressao">
            {mensagem}
          </Text>
          <Group justify="flex-end">
            <Button onClick={fechar}>Fechar</Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
