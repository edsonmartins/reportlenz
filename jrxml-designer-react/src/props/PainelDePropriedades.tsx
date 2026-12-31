/**
 * Painel de propriedades (RFC-004 §4, tarefas phase-2/3.1-3.3).
 *
 * - 3.1: atributos JR do elemento selecionado (bounds, aparência, específicos
 *   por kind, styleRef, printWhenExpression);
 * - 3.2: HERANÇA VISUAL — valor herdado/calculado em cinza-claro, sobrescrito
 *   em preto; o × remove a sobrescrita e volta a herdar (padrão Jaspersoft);
 * - 3.3: filtro de propriedades por nome.
 */
import {
  ActionIcon,
  Autocomplete,
  Button,
  Checkbox,
  Divider,
  Group,
  NumberInput,
  ScrollArea,
  Select,
  Stack,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import type {
  Avaliacao,
  BarcodeElement,
  BarcodeType,
  ChartElement,
  Element,
  EvaluationTime,
  HyperlinkTarget,
  HyperlinkType,
  LineSpacing,
  Link,
  ListElement,
  Markup,
  PositionType,
  StretchType,
  StyleProps,
  SubreportReturnValue,
  TextoRico,
  VariableCalculation,
} from '@archbase/reportlenz-jrxml-core';
import { BARCODES, BARCODES_LINEARES, BUILTIN_PARAMETERS, BUILTIN_VARIABLES, GRAFICOS, GRAFICOS_COM_ROTULOS } from '@archbase/reportlenz-jrxml-core';
import { ROTULO_DO_GRAFICO } from '../canvas/ElementoCanvas';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { ExpressionEditor } from '../expression/ExpressionEditor';
import { AvisoDoGuardado } from './AvisoDoGuardado';
import { EditorDeCrosstab } from './EditorDeCrosstab';
import { EditorDeTabela } from './EditorDeTabela';
import { GerenciadorDeEstilos } from './GerenciadorDeEstilos';
import { GerenciadorDeGrupos } from './GerenciadorDeGrupos';
import { PainelDaPagina } from './PainelDaPagina';
import { escopoMaster } from '../expression/sugestoes';
import { useDocumentoStore, obterBanda } from '../store/documentoStore';
import {
  adicionarSerieDoGrafico,
  atualizarBoundsDoElemento,
  comElemento,
  definirAvaliacao,
  definirCorDaSerie,
  definirOrigemDoGrafico,
  definirSerieDoGrafico,
  definirTipoDoGrafico,
  removerSerieDoGrafico,
  definirEstiloDoElemento, definirLayout, definirLink, definirMarkup, definirParagrafo, definirRetornosDoSubreport } from '../store/mutacoes';
import { comCampoNaLista } from '../palette/inserir';
import { resolverPropDeEstilo } from './heranca';

const LARGURA_DO_PAINEL = 300;

/** Momentos de avaliação do JR 7 (REP-11), com o rótulo que o usuário lê. */
const MOMENTOS_DE_AVALIACAO: Array<{ value: EvaluationTime; label: string }> = [
  { value: 'Now', label: 'Na impressão (padrão)' },
  { value: 'Report', label: 'Fim do relatório' },
  { value: 'Page', label: 'Fim da página' },
  { value: 'Column', label: 'Fim da coluna' },
  { value: 'Group', label: 'Fim do grupo' },
  { value: 'Band', label: 'Fim da banda' },
  { value: 'Auto', label: 'Automático (cada variável no seu reset)' },
  { value: 'Master', label: 'Fim do relatório mestre' },
];

/** Cálculos do retorno do sub-relatório (REP-15), com o rótulo do painel. */
const CALCULOS_DO_RETORNO: Array<{ value: VariableCalculation; label: string }> = [
  { value: 'Nothing', label: 'Último' },
  { value: 'Sum', label: 'Soma' },
  { value: 'Count', label: 'Contagem' },
  { value: 'DistinctCount', label: 'Distintos' },
  { value: 'Average', label: 'Média' },
  { value: 'Lowest', label: 'Menor' },
  { value: 'Highest', label: 'Maior' },
  { value: 'StandardDeviation', label: 'Desvio padrão' },
  { value: 'Variance', label: 'Variância' },
  { value: 'System', label: 'Sistema' },
  { value: 'First', label: 'Primeiro' },
];

/** Marcação do texto (REP-21). */
const MARCACOES: Array<{ value: Markup; label: string }> = [
  { value: 'none', label: 'Nenhuma (texto puro)' },
  { value: 'styled', label: 'Styled (<style>)' },
  { value: 'html', label: 'HTML (<b>, <i>, <br>…)' },
  { value: 'rtf', label: 'RTF' },
];

/** Entrelinha do parágrafo (REP-21). */
const ENTRELINHAS: Array<{ value: LineSpacing; label: string }> = [
  { value: 'Single', label: 'Simples (padrão)' },
  { value: '1_1_2', label: 'Uma e meia' },
  { value: 'Double', label: 'Dupla' },
  { value: 'AtLeast', label: 'No mínimo (pt)' },
  { value: 'Fixed', label: 'Fixa (pt)' },
  { value: 'Proportional', label: 'Proporcional (fator)' },
];

/** Tipos de hyperlink (REP-21). */
const TIPOS_DE_LINK: Array<{ value: HyperlinkType; label: string }> = [
  { value: 'None', label: 'Sem link' },
  { value: 'Reference', label: 'URL' },
  { value: 'LocalAnchor', label: 'Âncora deste relatório' },
  { value: 'LocalPage', label: 'Página deste relatório' },
  { value: 'RemoteAnchor', label: 'Âncora de outro documento' },
  { value: 'RemotePage', label: 'Página de outro documento' },
];

/** Expressões de destino que cada tipo de link usa (o painel mostra só estas). */
const DESTINOS_DO_LINK_NO_PAINEL: Record<Exclude<HyperlinkType, 'None'>, ReadonlyArray<keyof Link>> = {
  Reference: ['hyperlinkReferenceExpression'],
  LocalAnchor: ['hyperlinkAnchorExpression'],
  LocalPage: ['hyperlinkPageExpression'],
  RemoteAnchor: ['hyperlinkReferenceExpression', 'hyperlinkAnchorExpression'],
  RemotePage: ['hyperlinkReferenceExpression', 'hyperlinkPageExpression'],
};

const DESTINOS_DE_JANELA: Array<{ value: HyperlinkTarget; label: string }> = [
  { value: 'Self', label: 'Mesma janela (padrão)' },
  { value: 'Blank', label: 'Nova janela' },
  { value: 'Parent', label: 'Janela mãe' },
  { value: 'Top', label: 'Janela de topo' },
];

/** O tipo do elemento como a pessoa o vê; o `kind` do modelo não aparece na tela (ADR-034). */
const ROTULO_DO_ELEMENTO: Record<Element['kind'], string> = {
  staticText: 'Texto fixo',
  textField: 'Campo',
  line: 'Linha',
  rectangle: 'Retângulo',
  ellipse: 'Elipse',
  break: 'Quebra de página',
  image: 'Imagem',
  barcode: 'Código de barras',
  subreport: 'Sub-relatório',
  frame: 'Moldura',
  table: 'Tabela',
  list: 'Lista',
  chart: 'Gráfico',
  crosstab: 'Tabela cruzada',
};

/** Nomes legíveis das simbologias (REP-22 trouxe UPC, Codabar, EAN-128 e as postais). */
const ROTULOS_DE_BARCODE: Record<BarcodeType, string> = {
  Code128: 'Code 128',
  Code39: 'Code 39',
  EAN13: 'EAN-13',
  EAN8: 'EAN-8',
  Interleaved2Of5: 'Interleaved 2 of 5 (ITF)',
  UPCA: 'UPC-A',
  UPCE: 'UPC-E',
  Codabar: 'Codabar',
  EAN128: 'EAN-128 (GS1-128)',
  RoyalMailCustomer: 'Royal Mail (postal UK)',
  USPSIntelligentMail: 'USPS Intelligent Mail',
  POSTNET: 'POSTNET (postal EUA)',
  QRCode: 'QR Code',
  DataMatrix: 'DataMatrix',
  PDF417: 'PDF417',
};

/** `positionType` do JR 7 (REP-12): o que acontece quando algo acima estica. */
const POSICOES: Array<{ value: PositionType; label: string }> = [
  { value: 'FixRelativeToTop', label: 'Fixa no topo (padrão)' },
  { value: 'Float', label: 'Desce junto (flutua)' },
  { value: 'FixRelativeToBottom', label: 'Fixa no fim da banda' },
];

/** `stretchType` do JR 7 (REP-12). */
const ESTICAMENTOS: Array<{ value: StretchType; label: string }> = [
  { value: 'NoStretch', label: 'Não estica (padrão)' },
  { value: 'ContainerHeight', label: 'Altura da banda' },
  { value: 'ContainerBottom', label: 'Até o fim da banda' },
  { value: 'ElementGroupHeight', label: 'Altura do grupo de elementos' },
  { value: 'ElementGroupBottom', label: 'Até o fim do grupo de elementos' },
];

function normalizar(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Linha de propriedade com a marcação de herança (3.2). */
function Linha({
  id,
  rotulo,
  herdado,
  origem,
  onLimpar,
  children,
}: {
  id: string;
  rotulo: string;
  herdado?: boolean;
  origem?: string;
  onLimpar?: () => void;
  children: ReactNode;
}) {
  return (
    <Group gap={6} wrap="nowrap" data-testid={`prop-${id}`} data-herdado={herdado || undefined}>
      <Text size="xs" w={92} style={{ flexShrink: 0 }} c={herdado ? 'gray.5' : 'dark.9'} title={origem}>
        {rotulo}
      </Text>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
      {herdado === false && onLimpar && (
        <Tooltip label="Remover sobrescrita (voltar a herdar)">
          <ActionIcon size="xs" variant="subtle" aria-label={`limpar ${rotulo}`} onClick={onLimpar}>
            ×
          </ActionIcon>
        </Tooltip>
      )}
    </Group>
  );
}

/** Texto com commit no blur/Enter (não polui o histórico a cada tecla). */
function CampoTexto({
  valor,
  herdado,
  onCommit,
  ...props
}: {
  valor: string;
  herdado?: boolean;
  onCommit: (v: string) => void;
  placeholder?: string;
  'aria-label'?: string;
}) {
  const [local, setLocal] = useState(valor);
  useEffect(() => {
    setLocal(valor);
  }, [valor]);
  return (
    <TextInput
      size="xs"
      value={local}
      onChange={(e) => setLocal(e.currentTarget.value)}
      onBlur={() => local !== valor && onCommit(local)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      styles={herdado ? { input: { color: 'var(--mantine-color-gray-5)' } } : undefined}
      {...props}
    />
  );
}

/** Padrões pt-BR prontos (Fase 3, 6.1) — Autocomplete aceita texto livre. */
const PATTERNS_PT_BR = [
  '¤ #,##0.00',
  '#,##0.00',
  '#,##0.###',
  '#,##0',
  '0.00%',
  'dd/MM/yyyy',
  'dd/MM/yyyy HH:mm',
  'HH:mm',
];

function CampoPattern({ valor, onCommit }: { valor: string; onCommit: (v: string) => void }) {
  const [local, setLocal] = useState(valor);
  useEffect(() => {
    setLocal(valor);
  }, [valor]);
  return (
    <Autocomplete
      size="xs"
      aria-label="Padrão (pattern)"
      placeholder="¤ #,##0.00 · dd/MM/yyyy…"
      data={PATTERNS_PT_BR}
      value={local}
      onChange={setLocal}
      onOptionSubmit={(v) => onCommit(v)}
      onBlur={() => local !== valor && onCommit(local)}
      comboboxProps={{ transitionProps: { duration: 0 } }}
    />
  );
}

export function PainelDePropriedades() {
  const template = useDocumentoStore((s) => s.template);
  const selecao = useDocumentoStore((s) => s.selecao);
  const mutarTemplate = useDocumentoStore((s) => s.mutarTemplate);
  const [filtro, setFiltro] = useState('');

  if (!template) return null;

  const moldura = (conteudo: ReactNode) => (
    <aside
      data-testid="painel-propriedades"
      style={{
        width: LARGURA_DO_PAINEL,
        borderLeft: '1px solid var(--mantine-color-gray-3)',
        background: 'var(--mantine-color-gray-0)',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      {conteudo}
    </aside>
  );

  if (selecao.length === 0) {
    // Sem seleção: propriedades do DOCUMENTO — estilos (bloco 4) e grupos (bloco 5).
    return moldura(
      <Tabs defaultValue="estilos" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <Tabs.List>
          <Tabs.Tab value="estilos">Estilos</Tabs.Tab>
          <Tabs.Tab value="grupos">Grupos</Tabs.Tab>
          <Tabs.Tab value="pagina">Página</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="estilos" style={{ overflow: 'auto' }}>
          <GerenciadorDeEstilos />
        </Tabs.Panel>
        <Tabs.Panel value="grupos" p="sm" style={{ overflow: 'auto' }}>
          <GerenciadorDeGrupos />
        </Tabs.Panel>
        <Tabs.Panel value="pagina" p="sm" style={{ overflow: 'auto' }}>
          <PainelDaPagina />
        </Tabs.Panel>
      </Tabs>,
    );
  }
  if (selecao.length !== 1) {
    return moldura(
      <Text size="sm" c="dimmed" p="md">
        {`${selecao.length} elementos selecionados.`}
      </Text>,
    );
  }

  const caminho = selecao[0]!;
  const banda = obterBanda(template, caminho.banda);
  const elemento = banda?.elements[caminho.indice];
  if (!elemento) return moldura(null);

  const b = elemento.bounds;
  const mudarBounds = (patch: Partial<typeof b>) =>
    mutarTemplate(atualizarBoundsDoElemento(caminho, { ...b, ...patch }));

  const mudarElemento = (atualizar: (el: Element) => Element) =>
    mutarTemplate((t) => comElemento(t, caminho, atualizar));

  const estilo =
    <K extends keyof StyleProps>(prop: K, rotulo: string, controle: (r: ReturnType<typeof resolverPropDeEstilo<K>>) => ReactNode) => {
      const r = resolverPropDeEstilo(template, elemento, prop);
      const herdado = r.origem !== 'local';
      return {
        id: String(prop),
        rotulo,
        no: (
          <Linha
            key={String(prop)}
            id={String(prop)}
            rotulo={rotulo}
            herdado={herdado}
            origem={r.origem === 'local' ? 'sobrescrito' : `herdado (${r.estilo ?? 'engine'})`}
            onLimpar={() => mutarTemplate(definirEstiloDoElemento(caminho, prop, undefined))}
          >
            {controle(r)}
          </Linha>
        ),
      };
    };

  const defEstilo = <K extends keyof StyleProps>(prop: K, valor: StyleProps[K] | undefined) =>
    mutarTemplate(definirEstiloDoElemento(caminho, prop, valor));

  const numero = (id: string, rotulo: string, valor: number, onChange: (v: number) => void) => ({
    id,
    rotulo,
    no: (
      <Linha key={id} id={id} rotulo={rotulo}>
        <NumberInput size="xs" value={valor} aria-label={rotulo} onChange={(v) => typeof v === 'number' && onChange(v)} />
      </Linha>
    ),
  });

  const texto = (id: string, rotulo: string, valor: string, onCommit: (v: string) => void) => ({
    id,
    rotulo,
    no: (
      <Linha key={id} id={id} rotulo={rotulo}>
        <CampoTexto valor={valor} onCommit={onCommit} aria-label={rotulo} />
      </Linha>
    ),
  });

  // Expression editor (phase-3/1.x): autocomplete sobre o contrato + inline.
  const escopo = escopoMaster(template.dataContract, template.bands.groups.map((g) => g.name));
  const expressao = (id: string, rotulo: string, valor: string, onCommit: (v: string) => void) => ({
    id,
    rotulo,
    no: (
      <Linha key={id} id={id} rotulo={rotulo}>
        <ExpressionEditor valor={valor} escopo={escopo} onCommit={onCommit} aria-label={rotulo} />
      </Linha>
    ),
  });

  // REP-15: variáveis do sub-relatório devolvidas a variáveis deste relatório.
  const retornosDoSubreport = (retornos: SubreportReturnValue[]) => {
    const variaveis = template.dataContract.variables.map((v) => v.name);
    const gravar = (novos: SubreportReturnValue[]) => mutarTemplate(definirRetornosDoSubreport(caminho, novos));
    const trocar = (i: number, patch: Partial<SubreportReturnValue>) =>
      gravar(
        retornos.map((r, j) => {
          if (j !== i) return r;
          const novo = { ...r, ...patch };
          if (novo.calculation === undefined || novo.calculation === 'Nothing') delete novo.calculation;
          return novo;
        }),
      );
    return {
      id: 'subreportRetornos',
      rotulo: 'Retornos do sub-relatório',
      no: (
        <Stack key="subreportRetornos" gap={4} data-testid="retornos-subreport">
          <Text size="xs" fw={600}>
            Retornos do sub-relatório
          </Text>
          {retornos.map((r, i) => (
            <Group key={i} gap={4} wrap="nowrap">
              <CampoTexto
                valor={r.subreportVariable}
                onCommit={(v) => v && trocar(i, { subreportVariable: v })}
                aria-label={`variável do sub-relatório ${i + 1}`}
                placeholder="variável do filho"
              />
              <Select
                size="xs"
                w={110}
                aria-label={`variável que recebe ${i + 1}`}
                data={variaveis.includes(r.toVariable) ? variaveis : [...variaveis, r.toVariable]}
                value={r.toVariable}
                onChange={(v) => v && trocar(i, { toVariable: v })}
                allowDeselect={false}
              />
              <Select
                size="xs"
                w={96}
                aria-label={`cálculo do retorno ${i + 1}`}
                data={CALCULOS_DO_RETORNO}
                value={r.calculation ?? 'Nothing'}
                onChange={(v) => trocar(i, { calculation: CALCULOS_DO_RETORNO.find((c) => c.value === v)?.value })}
                allowDeselect={false}
              />
              <ActionIcon
                size="xs"
                variant="subtle"
                color="red"
                aria-label={`remover retorno ${i + 1}`}
                onClick={() => gravar(retornos.filter((_, j) => j !== i))}
              >
                ×
              </ActionIcon>
            </Group>
          ))}
          <Button
            size="compact-xs"
            variant="default"
            disabled={variaveis.length === 0}
            onClick={() => gravar([...retornos, { subreportVariable: 'total', toVariable: variaveis[0]!, calculation: 'Sum' }])}
          >
            + retorno
          </Button>
          {variaveis.length === 0 && (
            <Text size="xs" c="dimmed">
              Declare no contrato uma variável com cálculo System para receber o valor.
            </Text>
          )}
        </Stack>
      ),
    };
  };

  // REP-11: quando a expressão é avaliada (textField e image).
  const avaliacao = (el: Avaliacao) => {
    const grupos = template.bands.groups.map((g) => g.name);
    const linhasDaAvaliacao = [
      {
        id: 'evaluationTime',
        rotulo: 'Avaliar em',
        no: (
          <Linha key="evaluationTime" id="evaluationTime" rotulo="Avaliar em">
            <Select
              size="xs"
              aria-label="Avaliar em"
              data={MOMENTOS_DE_AVALIACAO.map((m) => ({ ...m, disabled: m.value === 'Group' && grupos.length === 0 }))}
              value={el.evaluationTime ?? 'Now'}
              onChange={(v) => mutarTemplate(definirAvaliacao(caminho, v ?? undefined))}
              allowDeselect={false}
            />
          </Linha>
        ),
      },
    ];
    if (el.evaluationTime === 'Group') {
      linhasDaAvaliacao.push({
        id: 'evaluationGroup',
        rotulo: 'Grupo da avaliação',
        no: (
          <Linha key="evaluationGroup" id="evaluationGroup" rotulo="Grupo da avaliação">
            <Select
              size="xs"
              aria-label="Grupo da avaliação"
              data={grupos}
              value={el.evaluationGroup ?? null}
              onChange={(v) => v && mutarTemplate(definirAvaliacao(caminho, 'Group', v))}
              allowDeselect={false}
            />
          </Linha>
        ),
      });
    }
    return linhasDaAvaliacao;
  };

  // REP-21: marcação e parágrafo (staticText e textField).
  const textoRico = (el: TextoRico) => {
    const p = el.paragraph ?? {};
    const linhasDoTexto = [
      {
        id: 'markup',
        rotulo: 'Marcação',
        no: (
          <Linha key="markup" id="markup" rotulo="Marcação">
            <Select
              size="xs"
              aria-label="Marcação"
              data={MARCACOES}
              value={el.markup ?? 'none'}
              onChange={(v) => mutarTemplate(definirMarkup(caminho, v ?? 'none'))}
              allowDeselect={false}
            />
          </Linha>
        ),
      },
      {
        id: 'lineSpacing',
        rotulo: 'Entrelinha',
        no: (
          <Linha key="lineSpacing" id="lineSpacing" rotulo="Entrelinha">
            <Select
              size="xs"
              aria-label="Entrelinha"
              data={ENTRELINHAS}
              value={p.lineSpacing ?? 'Single'}
              onChange={(v) =>
                mutarTemplate(
                  definirParagrafo(caminho, {
                    lineSpacing: v === 'Single' || !v ? undefined : v,
                    // O tamanho só vale nas entrelinhas medidas.
                    ...(v === 'AtLeast' || v === 'Fixed' || v === 'Proportional' ? {} : { lineSpacingSize: undefined }),
                  }),
                )
              }
              allowDeselect={false}
            />
          </Linha>
        ),
      },
    ];
    if (p.lineSpacing === 'AtLeast' || p.lineSpacing === 'Fixed' || p.lineSpacing === 'Proportional') {
      linhasDoTexto.push(
        numero('lineSpacingSize', p.lineSpacing === 'Proportional' ? 'Fator da entrelinha' : 'Entrelinha (pt)', p.lineSpacingSize ?? 1, (v) =>
          mutarTemplate(definirParagrafo(caminho, { lineSpacingSize: v })),
        ),
      );
    }
    linhasDoTexto.push(
      numero('firstLineIndent', 'Recuo da 1ª linha (pt)', p.firstLineIndent ?? 0, (v) =>
        mutarTemplate(definirParagrafo(caminho, { firstLineIndent: v === 0 ? undefined : v })),
      ),
      numero('leftIndent', 'Recuo à esquerda (pt)', p.leftIndent ?? 0, (v) =>
        mutarTemplate(definirParagrafo(caminho, { leftIndent: v === 0 ? undefined : v })),
      ),
    );
    return linhasDoTexto;
  };

  // REP-21: hyperlink, âncora e marcador do PDF (textField e image).
  const link = (el: Link) => {
    const tipo = el.linkType ?? 'None';
    const usa = (nome: keyof Link) => (tipo === 'None' ? false : DESTINOS_DO_LINK_NO_PAINEL[tipo].includes(nome));
    const expressaoDoLink = (nome: keyof Link & `${string}Expression`, rotulo: string) =>
      expressao(nome, rotulo, el[nome] ?? '', (v) => mutarTemplate(definirLink(caminho, { [nome]: v.trim() ? v : undefined })));
    const linhasDoLink = [
      {
        id: 'linkType',
        rotulo: 'Link',
        no: (
          <Linha key="linkType" id="linkType" rotulo="Link">
            <Select
              size="xs"
              aria-label="Link"
              data={TIPOS_DE_LINK}
              value={tipo}
              onChange={(v) => mutarTemplate(definirLink(caminho, { linkType: v ?? 'None' }))}
              allowDeselect={false}
            />
          </Linha>
        ),
      },
    ];
    if (usa('hyperlinkReferenceExpression')) linhasDoLink.push(expressaoDoLink('hyperlinkReferenceExpression', tipo === 'Reference' ? 'URL do link' : 'Documento de destino'));
    if (usa('hyperlinkAnchorExpression')) linhasDoLink.push(expressaoDoLink('hyperlinkAnchorExpression', 'Âncora de destino'));
    if (usa('hyperlinkPageExpression')) linhasDoLink.push(expressaoDoLink('hyperlinkPageExpression', 'Página de destino'));
    if (tipo !== 'None') {
      if (usa('hyperlinkReferenceExpression')) {
        linhasDoLink.push({
          id: 'linkTarget',
          rotulo: 'Abrir em',
          no: (
            <Linha key="linkTarget" id="linkTarget" rotulo="Abrir em">
              <Select
                size="xs"
                aria-label="Abrir em"
                data={DESTINOS_DE_JANELA}
                value={el.linkTarget ?? 'Self'}
                onChange={(v) => mutarTemplate(definirLink(caminho, { linkTarget: v === 'Self' || !v ? undefined : v }))}
                allowDeselect={false}
              />
            </Linha>
          ),
        });
      }
      linhasDoLink.push(expressaoDoLink('hyperlinkTooltipExpression', 'Dica do link'));
    }
    linhasDoLink.push(expressaoDoLink('anchorNameExpression', 'Âncora (nome)'));
    if (el.anchorNameExpression !== undefined) {
      linhasDoLink.push(
        numero('bookmarkLevel', 'Nível no sumário do PDF', el.bookmarkLevel ?? 0, (v) =>
          mutarTemplate(definirLink(caminho, { bookmarkLevel: v > 0 ? v : undefined })),
        ),
      );
    }
    return linhasDoLink;
  };

  const linhas: Array<{ id: string; rotulo: string; no: ReactNode }> = [
    // ---- posição e tamanho (sempre locais)
    numero('x', 'X (pt)', b.x, (v) => mudarBounds({ x: v })),
    numero('y', 'Y (pt)', b.y, (v) => mudarBounds({ y: v })),
    numero('width', 'Largura (pt)', b.width, (v) => mudarBounds({ width: v })),
    numero('height', 'Altura (pt)', b.height, (v) => mudarBounds({ height: v })),

    // ---- estilo com herança visual (3.2)
    {
      id: 'styleRef',
      rotulo: 'Estilo',
      no: (
        <Linha key="styleRef" id="styleRef" rotulo="Estilo">
          <Select
            size="xs"
            aria-label="Estilo"
            data={[{ value: '', label: '(nenhum)' }, ...template.styles.map((s) => ({ value: s.name, label: s.name }))]}
            value={elemento.styleRef ?? ''}
            onChange={(v) =>
              mudarElemento((el) => {
                if (!v) {
                  const copia = { ...el };
                  delete copia.styleRef;
                  return copia;
                }
                return { ...el, styleRef: v };
              })
            }
          />
        </Linha>
      ),
    },
    estilo('fontName', 'Fonte', (r) => (
      <CampoTexto valor={r.valor ?? ''} herdado={r.origem !== 'local'} onCommit={(v) => defEstilo('fontName', v || undefined)} aria-label="Fonte" />
    )),
    estilo('fontSize', 'Tamanho fonte', (r) => (
      <NumberInput
        size="xs"
        aria-label="Tamanho fonte"
        value={r.valor ?? ''}
        onChange={(v) => defEstilo('fontSize', typeof v === 'number' ? v : undefined)}
        styles={r.origem !== 'local' ? { input: { color: 'var(--mantine-color-gray-5)' } } : undefined}
      />
    )),
    estilo('bold', 'Negrito', (r) => (
      <Checkbox size="xs" aria-label="Negrito" checked={r.valor ?? false} onChange={(e) => defEstilo('bold', e.currentTarget.checked)} />
    )),
    estilo('italic', 'Itálico', (r) => (
      <Checkbox size="xs" aria-label="Itálico" checked={r.valor ?? false} onChange={(e) => defEstilo('italic', e.currentTarget.checked)} />
    )),
    estilo('hAlign', 'Alinh. horizontal', (r) => (
      <Select
        size="xs"
        aria-label="Alinh. horizontal"
        data={['Left', 'Center', 'Right', 'Justified']}
        value={r.valor ?? null}
        onChange={(v) => defEstilo('hAlign', (v as StyleProps['hAlign']) ?? undefined)}
        clearable
      />
    )),
    estilo('vAlign', 'Alinh. vertical', (r) => (
      <Select
        size="xs"
        aria-label="Alinh. vertical"
        data={['Top', 'Middle', 'Bottom']}
        value={r.valor ?? null}
        onChange={(v) => defEstilo('vAlign', (v as StyleProps['vAlign']) ?? undefined)}
        clearable
      />
    )),
    estilo('forecolor', 'Cor do texto', (r) => (
      <CampoTexto valor={r.valor ?? ''} herdado={r.origem !== 'local'} onCommit={(v) => defEstilo('forecolor', v || undefined)} placeholder="#000000" aria-label="Cor do texto" />
    )),
    estilo('backcolor', 'Cor de fundo', (r) => (
      <CampoTexto valor={r.valor ?? ''} herdado={r.origem !== 'local'} onCommit={(v) => defEstilo('backcolor', v || undefined)} placeholder="#FFFFFF" aria-label="Cor de fundo" />
    )),

    // ---- comum
    expressao('printWhen', 'Imprimir quando', elemento.printWhenExpression ?? '', (v) =>
      mudarElemento((el) => {
        if (!v) {
          const copia = { ...el };
          delete copia.printWhenExpression;
          return copia;
        }
        return { ...el, printWhenExpression: v };
      }),
    ),

    // ---- posição e esticamento (REP-12)
    {
      id: 'positionType',
      rotulo: 'Posição ao esticar',
      no: (
        <Linha key="positionType" id="positionType" rotulo="Posição ao esticar">
          <Select
            size="xs"
            aria-label="Posição ao esticar"
            data={POSICOES}
            value={elemento.positionType ?? 'FixRelativeToTop'}
            onChange={(v) => mutarTemplate(definirLayout(caminho, 'positionType', POSICOES.find((p) => p.value === v)?.value))}
            allowDeselect={false}
          />
        </Linha>
      ),
    },
    {
      id: 'stretchType',
      rotulo: 'Esticar',
      no: (
        <Linha key="stretchType" id="stretchType" rotulo="Esticar">
          <Select
            size="xs"
            aria-label="Esticar"
            data={ESTICAMENTOS}
            value={elemento.stretchType ?? 'NoStretch'}
            onChange={(v) => mutarTemplate(definirLayout(caminho, 'stretchType', ESTICAMENTOS.find((p) => p.value === v)?.value))}
            allowDeselect={false}
          />
        </Linha>
      ),
    },
    {
      id: 'removeLineWhenBlank',
      rotulo: 'Remover linha se vazio',
      no: (
        <Linha key="removeLineWhenBlank" id="removeLineWhenBlank" rotulo="Remover linha se vazio">
          <Checkbox
            size="xs"
            aria-label="Remover linha se vazio"
            checked={elemento.removeLineWhenBlank ?? false}
            onChange={(e) => mutarTemplate(definirLayout(caminho, 'removeLineWhenBlank', e.currentTarget.checked))}
          />
        </Linha>
      ),
    },
    {
      id: 'printRepeatedValues',
      rotulo: 'Repetir valores iguais',
      no: (
        <Linha key="printRepeatedValues" id="printRepeatedValues" rotulo="Repetir valores iguais">
          <Checkbox
            size="xs"
            aria-label="Repetir valores iguais"
            checked={elemento.printRepeatedValues ?? true}
            onChange={(e) => mutarTemplate(definirLayout(caminho, 'printRepeatedValues', e.currentTarget.checked))}
          />
        </Linha>
      ),
    },
  ];

  // ---- específicos por kind (3.1)
  switch (elemento.kind) {
    case 'staticText':
      linhas.push(texto('text', 'Texto', elemento.text, (v) => mudarElemento((el) => ({ ...el, text: v }) as Element)), ...textoRico(elemento));
      break;
    case 'textField':
      linhas.push(
        expressao('expression', 'Expressão', elemento.expression, (v) => mudarElemento((el) => ({ ...el, expression: v }) as Element)),
        {
          id: 'pattern',
          rotulo: 'Padrão (pattern)',
          no: (
            <Linha key="pattern" id="pattern" rotulo="Padrão (pattern)">
              <CampoPattern
                valor={elemento.pattern ?? ''}
                onCommit={(v) =>
                  mudarElemento((el) => {
                    const tf = el as Extract<Element, { kind: 'textField' }>;
                    if (!v) {
                      const copia = { ...tf };
                      delete copia.pattern;
                      return copia;
                    }
                    return { ...tf, pattern: v };
                  })
                }
              />
            </Linha>
          ),
        },
        {
          id: 'blankWhenNull',
          rotulo: 'Vazio se nulo',
          no: (
            <Linha key="blankWhenNull" id="blankWhenNull" rotulo="Vazio se nulo">
              <Checkbox
                size="xs"
                aria-label="Vazio se nulo"
                checked={elemento.blankWhenNull ?? false}
                onChange={(e) => mudarElemento((el) => ({ ...el, blankWhenNull: e.currentTarget.checked }) as Element)}
              />
            </Linha>
          ),
        },
        ...avaliacao(elemento),
        ...textoRico(elemento),
        ...link(elemento),
      );
      break;
    case 'image':
      linhas.push(
        expressao('expression', 'Expressão', elemento.expression, (v) => mudarElemento((el) => ({ ...el, expression: v }) as Element)),
        {
          id: 'scaleImage',
          rotulo: 'Escala',
          no: (
            <Linha key="scaleImage" id="scaleImage" rotulo="Escala">
              <Select
                size="xs"
                aria-label="Escala"
                data={['Clip', 'FillFrame', 'RetainShape', 'RealHeight', 'RealSize']}
                value={elemento.scaleImage ?? null}
                onChange={(v) => mudarElemento((el) => ({ ...el, scaleImage: v ?? undefined }) as Element)}
                clearable
              />
            </Linha>
          ),
        },
        ...avaliacao(elemento),
        ...link(elemento),
      );
      break;
    case 'barcode':
      linhas.push(
        {
          id: 'barcodeType',
          rotulo: 'Tipo de barcode',
          no: (
            <Linha key="barcodeType" id="barcodeType" rotulo="Tipo de barcode">
              <Select
                size="xs"
                aria-label="Tipo de barcode"
                data={BARCODES.map((b) => ({ value: b, label: ROTULOS_DE_BARCODE[b] }))}
                value={elemento.barcodeType}
                onChange={(v) => {
                  if (!v) return;
                  mudarElemento((el) => {
                    // 2D não tem texto legível (ADR-023): trocar para QR/DataMatrix/PDF417 remove o atributo.
                    const barcode: BarcodeElement = { ...(el as BarcodeElement), barcodeType: v };
                    if (!BARCODES_LINEARES.includes(v)) delete barcode.textPosition;
                    return barcode;
                  });
                }}
              />
            </Linha>
          ),
        },
        expressao('expression', 'Expressão', elemento.expression, (v) => mudarElemento((el) => ({ ...el, expression: v }) as Element)),
      );
      if (BARCODES_LINEARES.includes(elemento.barcodeType)) {
        linhas.push({
          id: 'textPosition',
          rotulo: 'Texto legível',
          no: (
            <Linha key="textPosition" id="textPosition" rotulo="Texto legível">
              <Select
                size="xs"
                aria-label="Texto legível"
                data={[
                  { value: 'bottom', label: 'Abaixo das barras (padrão)' },
                  { value: 'top', label: 'Acima das barras' },
                  { value: 'none', label: 'Sem texto' },
                ]}
                value={elemento.textPosition ?? 'bottom'}
                onChange={(v) =>
                  mudarElemento((el) => {
                    // "Abaixo" é o default do engine: sem atributo no JRXML.
                    const barcode: BarcodeElement = { ...(el as BarcodeElement) };
                    if (v === 'none' || v === 'top') barcode.textPosition = v;
                    else delete barcode.textPosition;
                    return barcode;
                  })
                }
              />
            </Linha>
          ),
        });
      }
      break;
    case 'rectangle':
      linhas.push(numero('radius', 'Raio (pt)', elemento.radius ?? 0, (v) => mudarElemento((el) => ({ ...el, radius: v }) as Element)));
      break;
    case 'subreport':
      linhas.push(
        expressao('templateExpression', 'Template ("repo:codename" ou "repo:codename@versão")', elemento.templateExpression, (v) =>
          mudarElemento((el) => ({ ...el, templateExpression: v }) as Element),
        ),
        expressao('dataSourceExpression', 'Datasource', elemento.dataSourceExpression ?? '', (v) =>
          mudarElemento((el) => ({ ...el, dataSourceExpression: v || undefined }) as Element),
        ),
        {
          id: 'subreportParams',
          rotulo: 'Parâmetros do sub-relatório',
          no: (
            <Stack key="subreportParams" gap={4} data-testid="params-subreport">
              <Text size="xs" fw={600}>
                Parâmetros do sub-relatório (contrato do filho)
              </Text>
              {elemento.parameters.map((p, i) => (
                <Group key={i} gap={4} wrap="nowrap">
                  <Text size="xs" w={80} truncate title={p.name}>
                    {p.name}
                  </Text>
                  <div style={{ flex: 1 }}>
                    <ExpressionEditor
                      valor={p.expression}
                      escopo={escopo}
                      aria-label={`expressão do parâmetro ${p.name}`}
                      onCommit={(v) =>
                        mudarElemento((el) => {
                          const sub = el as Extract<Element, { kind: 'subreport' }>;
                          return {
                            ...sub,
                            parameters: sub.parameters.map((x, j) => (j === i ? { ...x, expression: v } : x)),
                          };
                        })
                      }
                    />
                  </div>
                  <ActionIcon
                    size="xs"
                    variant="subtle"
                    color="red"
                    aria-label={`remover parâmetro ${p.name}`}
                    onClick={() =>
                      mudarElemento((el) => {
                        const sub = el as Extract<Element, { kind: 'subreport' }>;
                        return { ...sub, parameters: sub.parameters.filter((_, j) => j !== i) };
                      })
                    }
                  >
                    ×
                  </ActionIcon>
                </Group>
              ))}
              <Button
                size="compact-xs"
                variant="default"
                onClick={() =>
                  mudarElemento((el) => {
                    const sub = el as Extract<Element, { kind: 'subreport' }>;
                    return {
                      ...sub,
                      parameters: [...sub.parameters, { name: `param${sub.parameters.length + 1}`, expression: '""' }],
                    };
                  })
                }
              >
                + parâmetro
              </Button>
            </Stack>
          ),
        },
        retornosDoSubreport(elemento.returnValues ?? []),
      );
      break;
    case 'table':
      linhas.push({
        id: 'tabela',
        rotulo: 'Tabela',
        no: <EditorDeTabela key="tabela" caminho={caminho} tabela={elemento} />,
      });
      break;
    case 'crosstab':
      // REP-20 (ADR-033 §4): origem, grupos, medidas e células.
      linhas.push({
        id: 'crosstab',
        rotulo: 'Tabela cruzada',
        no: <EditorDeCrosstab key="crosstab" caminho={caminho} crosstab={elemento} />,
      });
      break;
    case 'list': {
      // REP-18: coleção, ordem, tamanho da repetição e campos do item.
      const lista = elemento;
      const colecoes = template.dataContract.fields.filter((f) => f.type === 'collection');
      const itemFields = colecoes.find((c) => c.name === lista.datasetField)?.itemFields ?? [];
      const mudarLista = (atualizar: (l: ListElement) => ListElement) => mudarElemento((el) => (el.kind === 'list' ? atualizar(el) : el));
      linhas.push(
        {
          id: 'datasetField',
          rotulo: 'Coleção',
          no: (
            <Linha key="datasetField" id="datasetField" rotulo="Coleção">
              <Select
                size="xs"
                aria-label="Coleção da lista"
                data={colecoes.map((c) => ({ value: c.name, label: `$F{${c.name}}` }))}
                value={lista.datasetField}
                onChange={(v) => v && mudarLista((l) => ({ ...l, datasetField: v }))}
                allowDeselect={false}
              />
            </Linha>
          ),
        },
        {
          id: 'printOrder',
          rotulo: 'Ordem',
          no: (
            <Linha key="printOrder" id="printOrder" rotulo="Ordem">
              <Select
                size="xs"
                aria-label="Ordem da lista"
                data={[
                  { value: 'Vertical', label: 'Um abaixo do outro (padrão)' },
                  { value: 'Horizontal', label: 'Lado a lado' },
                ]}
                value={lista.printOrder ?? 'Vertical'}
                onChange={(v) =>
                  mudarLista((l) => {
                    const copia = { ...l };
                    delete copia.printOrder;
                    // ignoreWidth só vale no Horizontal.
                    delete copia.ignoreWidth;
                    return v === 'Horizontal' ? { ...copia, printOrder: 'Horizontal', ...(l.ignoreWidth !== undefined ? { ignoreWidth: l.ignoreWidth } : {}) } : copia;
                  })
                }
                allowDeselect={false}
              />
            </Linha>
          ),
        },
        numero('contentsHeight', 'Altura da repetição', lista.contentsHeight, (v) => mudarLista((l) => ({ ...l, contentsHeight: v }))),
        numero('contentsWidth', 'Largura da repetição', lista.contentsWidth ?? lista.bounds.width, (v) => mudarLista((l) => ({ ...l, contentsWidth: v }))),
      );
      if (lista.printOrder === 'Horizontal') {
        linhas.push({
          id: 'ignoreWidth',
          rotulo: 'Usar a largura da página',
          no: (
            <Linha key="ignoreWidth" id="ignoreWidth" rotulo="Usar a largura da página">
              <Checkbox
                size="xs"
                aria-label="Usar a largura da página"
                checked={lista.ignoreWidth ?? false}
                onChange={(e) => {
                  const marcado = e.currentTarget.checked;
                  mudarLista((l) => {
                    const copia = { ...l };
                    delete copia.ignoreWidth;
                    return marcado ? { ...copia, ignoreWidth: true } : copia;
                  });
                }}
              />
            </Linha>
          ),
        });
      }
      linhas.push({
        id: 'camposDaLista',
        rotulo: 'Campos do item',
        no: (
          <Linha key="camposDaLista" id="camposDaLista" rotulo="Campos do item">
            <Stack gap={4}>
              <Text size="xs" c="dimmed" data-testid="campos-da-lista">
                {lista.elements.length === 0 ? 'Nenhum campo no bloco repetido' : `${lista.elements.length} elemento(s) no bloco repetido`}
              </Text>
              <Select
                size="xs"
                aria-label="Adicionar campo do item"
                placeholder={itemFields.length ? '+ campo do item' : 'Coleção sem campos de item'}
                disabled={itemFields.length === 0}
                data={itemFields.map((f) => ({ value: f.name, label: `$F{${f.name}}` }))}
                value={null}
                onChange={(v) => {
                  const campo = itemFields.find((f) => f.name === v);
                  if (campo) mudarLista((l) => comCampoNaLista(l, campo));
                }}
              />
            </Stack>
          </Linha>
        ),
      });
      break;
    }
    case 'chart': {
      // REP-19 (ADR-032): tipo, origem dos dados, séries e aparência.
      const grafico = elemento;
      const pizza = grafico.chartType === 'pie';
      const colecoes = template.dataContract.fields.filter((f) => f.type === 'collection');
      const grupos = template.bands.groups.map((g) => g.name);
      const itemFields = colecoes.find((c) => c.name === grafico.datasetField)?.itemFields ?? [];
      // As séries de um gráfico de coleção leem os campos do item.
      const escopoDasSeries = grafico.datasetField
        ? { fields: itemFields.map((f) => f.name), parameters: [...BUILTIN_PARAMETERS], variables: [...BUILTIN_VARIABLES] }
        : escopo;
      const mudarGrafico = (patch: Partial<ChartElement>) =>
        mudarElemento((el) => {
          if (el.kind !== 'chart') return el;
          const copia: Record<string, unknown> = { ...el };
          for (const [k, v] of Object.entries(patch)) {
            if (v === undefined) delete copia[k];
            else copia[k] = v;
          }
          return copia as unknown as ChartElement;
        });
      linhas.push(
        {
          id: 'chartType',
          rotulo: 'Tipo de gráfico',
          no: (
            <Linha key="chartType" id="chartType" rotulo="Tipo de gráfico">
              <Select
                size="xs"
                aria-label="Tipo de gráfico"
                data={GRAFICOS.map((g) => ({ value: g, label: ROTULO_DO_GRAFICO[g] }))}
                value={grafico.chartType}
                onChange={(v) => {
                  const tipo = GRAFICOS.find((g) => g === v);
                  if (tipo) mutarTemplate(definirTipoDoGrafico(caminho, tipo));
                }}
                allowDeselect={false}
              />
            </Linha>
          ),
        },
        {
          id: 'datasetField',
          rotulo: 'Dados',
          no: (
            <Linha key="datasetField" id="datasetField" rotulo="Dados">
              <Select
                size="xs"
                aria-label="Dados do gráfico"
                data={[{ value: '', label: 'Linhas do relatório' }, ...colecoes.map((c) => ({ value: c.name, label: `$F{${c.name}}` }))]}
                value={grafico.datasetField ?? ''}
                onChange={(v) => mutarTemplate(definirOrigemDoGrafico(caminho, v || undefined))}
                allowDeselect={false}
              />
            </Linha>
          ),
        },
      );
      if (!grafico.datasetField) {
        linhas.push({
          id: 'resetGroup',
          rotulo: 'Acumular até',
          no: (
            <Linha key="resetGroup" id="resetGroup" rotulo="Acumular até">
              <Select
                size="xs"
                aria-label="Acumular até"
                data={[{ value: '', label: 'O fim do relatório' }, ...grupos.map((g) => ({ value: g, label: `O fim do grupo ${g}` }))]}
                value={grafico.resetType === 'Group' ? grafico.resetGroup ?? '' : ''}
                onChange={(v) => mudarGrafico(v ? { resetType: 'Group', resetGroup: v } : { resetType: undefined, resetGroup: undefined })}
                allowDeselect={false}
              />
            </Linha>
          ),
        });
      }
      linhas.push(
        expressao('titleExpression', 'Título do gráfico', grafico.titleExpression ?? '', (v) => mudarGrafico({ titleExpression: v.trim() ? v : undefined })),
        expressao('subtitleExpression', 'Subtítulo do gráfico', grafico.subtitleExpression ?? '', (v) =>
          mudarGrafico({ subtitleExpression: v.trim() ? v : undefined }),
        ),
        {
          id: 'showLegend',
          rotulo: 'Legenda',
          no: (
            <Linha key="showLegend" id="showLegend" rotulo="Legenda">
              <Checkbox
                size="xs"
                aria-label="Legenda"
                checked={grafico.showLegend ?? true}
                onChange={(e) => mudarGrafico({ showLegend: e.currentTarget.checked ? undefined : false })}
              />
            </Linha>
          ),
        },
      );
      if (GRAFICOS_COM_ROTULOS.includes(grafico.chartType)) {
        linhas.push({
          id: 'showLabels',
          rotulo: 'Valores no gráfico',
          no: (
            <Linha key="showLabels" id="showLabels" rotulo="Valores no gráfico">
              <Checkbox
                size="xs"
                aria-label="Valores no gráfico"
                checked={grafico.showLabels ?? false}
                onChange={(e) => mudarGrafico({ showLabels: e.currentTarget.checked ? true : undefined })}
              />
            </Linha>
          ),
        });
      }
      if (!pizza) {
        linhas.push({
          id: 'orientation',
          rotulo: 'Orientação',
          no: (
            <Linha key="orientation" id="orientation" rotulo="Orientação">
              <Select
                size="xs"
                aria-label="Orientação do gráfico"
                data={[
                  { value: 'Vertical', label: 'Vertical (padrão)' },
                  { value: 'Horizontal', label: 'Horizontal' },
                ]}
                value={grafico.orientation ?? 'Vertical'}
                onChange={(v) => mudarGrafico({ orientation: v === 'Horizontal' ? 'Horizontal' : undefined })}
                allowDeselect={false}
              />
            </Linha>
          ),
        });
      }
      const expressaoDaSerie = (i: number, nome: 'seriesExpression' | 'categoryExpression' | 'keyExpression' | 'valueExpression', rotulo: string) => {
        const id = `serie-${i}-${nome}`;
        return {
          id,
          rotulo,
          no: (
            <Linha key={id} id={id} rotulo={rotulo}>
              <ExpressionEditor
                valor={grafico.series[i]?.[nome] ?? ''}
                escopo={escopoDasSeries}
                onCommit={(v) => mutarTemplate(definirSerieDoGrafico(caminho, i, { [nome]: v.trim() ? v : undefined }))}
                aria-label={rotulo}
              />
            </Linha>
          ),
        };
      };
      grafico.series.forEach((_, i) => {
        const n = grafico.series.length > 1 ? ` ${i + 1}` : '';
        if (!pizza) linhas.push(expressaoDaSerie(i, 'seriesExpression', `Nome da série${n}`));
        linhas.push(
          expressaoDaSerie(i, pizza ? 'keyExpression' : 'categoryExpression', pizza ? `Fatia${n}` : `Categoria${n}`),
          expressaoDaSerie(i, 'valueExpression', `Valor${n}`),
          {
            id: `serie-${i}-cor`,
            rotulo: `Cor${n}`,
            no: (
              <Linha key={`serie-${i}-cor`} id={`serie-${i}-cor`} rotulo={`Cor${n}`}>
                <CampoTexto
                  valor={grafico.seriesColors?.find((c) => c.order === i)?.color ?? ''}
                  onCommit={(v) => mutarTemplate(definirCorDaSerie(caminho, i, v.trim() || undefined))}
                  placeholder="automática (#RRGGBB)"
                  aria-label={`Cor${n}`}
                />
              </Linha>
            ),
          },
        );
      });
      linhas.push({
        id: 'series',
        rotulo: 'Séries',
        no: (
          <Linha key="series" id="series" rotulo="Séries">
            <Group gap={4}>
              <Button size="compact-xs" variant="light" onClick={() => mutarTemplate(adicionarSerieDoGrafico(caminho))}>
                + série
              </Button>
              {grafico.series.length > 1 && (
                <Button size="compact-xs" variant="subtle" color="red" onClick={() => mutarTemplate(removerSerieDoGrafico(caminho, grafico.series.length - 1))}>
                  − última
                </Button>
              )}
            </Group>
          </Linha>
        ),
      });
      linhas.push(...avaliacao(grafico));
      break;
    }
    case 'break':
      linhas.push({
        id: 'breakType',
        rotulo: 'Tipo de quebra',
        no: (
          <Linha key="breakType" id="breakType" rotulo="Tipo de quebra">
            <Select
              size="xs"
              aria-label="Tipo de quebra"
              data={[
                { value: 'Page', label: 'Página' },
                { value: 'Column', label: 'Coluna' },
              ]}
              value={elemento.breakType ?? 'Page'}
              onChange={(v) =>
                mudarElemento((el) => {
                  if (el.kind !== 'break') return el;
                  const copia = { ...el };
                  delete copia.breakType;
                  return v === 'Column' ? { ...copia, breakType: 'Column' } : copia;
                })
              }
              allowDeselect={false}
            />
          </Linha>
        ),
      });
      break;
    case 'line':
    case 'ellipse':
    case 'frame':
      break;
  }

  const filtroNorm = normalizar(filtro);
  const visiveis = filtroNorm ? linhas.filter((l) => normalizar(l.rotulo).includes(filtroNorm)) : linhas;

  return moldura(
    <>
      <Stack gap={4} p="sm" pb={4}>
        <Text size="sm" fw={600}>
          {ROTULO_DO_ELEMENTO[elemento.kind]}
        </Text>
        <TextInput
          size="xs"
          placeholder="Filtrar propriedades…"
          aria-label="filtrar propriedades"
          value={filtro}
          onChange={(e) => setFiltro(e.currentTarget.value)}
        />
        <Divider />
        <AvisoDoGuardado
          partes={[elemento.preservado, 'preservadoDoComponente' in elemento ? elemento.preservadoDoComponente : undefined]}
        />
      </Stack>
      <ScrollArea style={{ flex: 1 }} px="sm" pb="sm">
        <Stack gap={6}>{visiveis.map((l) => l.no)}</Stack>
      </ScrollArea>
    </>,
  );
}
