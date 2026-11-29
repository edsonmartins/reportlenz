/**
 * Formulário gerado do schema do tipo (ADR-028 §3): só os parâmetros que o
 * diálogo pergunta, em grupos e na ordem declarados. Lista de valores busca no
 * serviço, com os parâmetros já informados (lista dependente).
 */
import { Checkbox, Fieldset, NumberInput, Select, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import type { ClienteDaApi } from '../api/cliente';
import type { ParametroDoTipo } from '../galeria/tiposDeDocumento';
import { agrupar, type Valores } from './resolucao';

interface Props {
  api: ClienteDaApi;
  tipo: string;
  perguntados: ParametroDoTipo[];
  /** Fixas do modelo: mostradas como informação, sem campo. */
  fixas: { parametro: ParametroDoTipo; valor: unknown }[];
  valores: Valores;
  erros: Record<string, string>;
  onChange: (nome: string, valor: unknown) => void;
}

/** Texto de um valor de parâmetro (escalar; objeto vira JSON). */
function comoTexto(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') return v.toString();
  return JSON.stringify(v) ?? '';
}

function descreverValor(p: ParametroDoTipo, valor: unknown): string {
  if (p.tipo === 'booleano') return valor === true ? 'sim' : 'não';
  const opcao = p.opcoes?.find((o) => comoTexto(o.valor) === comoTexto(valor));
  return opcao?.rotulo ?? comoTexto(valor);
}

/** Select com opções vindas do serviço (`/documentos/{tipo}/parametros/{nome}/opcoes`). */
function ListaDeValores(props: { api: ClienteDaApi; tipo: string; p: ParametroDoTipo; valores: Valores; erro?: string; onChange: (v: unknown) => void }) {
  const { api, tipo, p, valores, erro, onChange } = props;
  const [opcoes, setOpcoes] = useState<{ valor: unknown; rotulo: string }[]>([]);
  const [busca, setBusca] = useState('');
  const pedido = useRef(0);
  // Os outros parâmetros já informados alimentam a lista dependente.
  const informados = JSON.stringify(Object.entries(valores).filter(([n, v]) => n !== p.nome && v !== undefined && v !== null && v !== ''));

  useEffect(() => {
    const meu = ++pedido.current;
    const query = new URLSearchParams();
    if (busca) query.set('busca', busca);
    for (const [n, v] of JSON.parse(informados) as [string, unknown][]) query.set(`p.${n}`, comoTexto(v));
    void (async () => {
      try {
        const r = await api(`/documentos/${encodeURIComponent(tipo)}/parametros/${encodeURIComponent(p.nome)}/opcoes?${query.toString()}`);
        if (!r.ok || meu !== pedido.current) return;
        setOpcoes((await r.json()) as { valor: unknown; rotulo: string }[]);
      } catch {
        // lista indisponível: o campo fica vazio; o servidor valida na execução
      }
    })();
  }, [api, tipo, p.nome, busca, informados]);

  const selecionado = comoTexto(valores[p.nome]);
  const data = opcoes.map((o) => ({ value: comoTexto(o.valor), label: o.rotulo }));
  if (selecionado && !data.some((d) => d.value === selecionado)) data.unshift({ value: selecionado, label: selecionado });
  return (
    <Select
      label={p.rotulo}
      withAsterisk={p.obrigatorio}
      searchable
      clearable
      data={data}
      value={selecionado || null}
      searchValue={busca}
      onSearchChange={setBusca}
      filter={({ options }) => options}
      onChange={(v) => onChange(v ?? undefined)}
      error={erro}
      comboboxProps={{ transitionProps: { duration: 0 } }}
      data-testid={`parametro-${p.nome}`}
    />
  );
}

function Campo(props: { api: ClienteDaApi; tipo: string; p: ParametroDoTipo; valores: Valores; erro?: string; onChange: (v: unknown) => void }) {
  const { p, valores, erro, onChange } = props;
  const valor = valores[p.nome];
  const comum = { label: p.rotulo, withAsterisk: p.obrigatorio, error: erro, 'data-testid': `parametro-${p.nome}` };

  if (p.listaDeValores) return <ListaDeValores {...props} />;
  if (p.opcoes && p.opcoes.length > 0) {
    return (
      <Select
        {...comum}
        clearable={!p.obrigatorio}
        data={p.opcoes.map((o) => ({ value: comoTexto(o.valor), label: o.rotulo }))}
        value={valor === undefined || valor === null ? null : comoTexto(valor)}
        onChange={(v) => onChange(v ?? undefined)}
        comboboxProps={{ transitionProps: { duration: 0 } }}
      />
    );
  }
  switch (p.tipo) {
    case 'booleano':
      return (
        <Checkbox
          label={p.rotulo}
          checked={valor === true}
          onChange={(e) => onChange(e.currentTarget.checked)}
          error={erro}
          data-testid={`parametro-${p.nome}`}
        />
      );
    case 'inteiro':
    case 'numero':
      return (
        <NumberInput
          {...comum}
          allowDecimal={p.tipo === 'numero'}
          value={typeof valor === 'number' || typeof valor === 'string' ? valor : ''}
          onChange={(v) => onChange(v === '' ? undefined : v)}
        />
      );
    case 'data':
    case 'data_hora':
      return (
        <TextInput
          {...comum}
          type={p.tipo === 'data' ? 'date' : 'datetime-local'}
          value={comoTexto(valor)}
          onChange={(e) => onChange(e.currentTarget.value || undefined)}
        />
      );
    default: {
      const longo = (p.tamanhoMaximo ?? 0) > 120;
      const Componente = longo ? Textarea : TextInput;
      return (
        <Componente
          {...comum}
          maxLength={p.tamanhoMaximo}
          value={comoTexto(valor)}
          onChange={(e) => onChange(e.currentTarget.value)}
          description={p.tamanhoMaximo ? `até ${p.tamanhoMaximo} caracteres` : undefined}
        />
      );
    }
  }
}

export function FormularioDeParametros({ api, tipo, perguntados, fixas, valores, erros, onChange }: Props) {
  return (
    <Stack gap="sm" data-testid="formulario-de-parametros">
      {agrupar(perguntados).map(({ grupo, parametros }) => {
        const campos = parametros.map((p) => (
          <Campo key={p.nome} api={api} tipo={tipo} p={p} valores={valores} erro={erros[p.nome]} onChange={(v) => onChange(p.nome, v)} />
        ));
        return grupo ? (
          <Fieldset key={grupo} legend={grupo} data-testid={`grupo-${grupo}`}>
            <Stack gap="xs">{campos}</Stack>
          </Fieldset>
        ) : (
          <Stack key="" gap="xs">
            {campos}
          </Stack>
        );
      })}
      {fixas.length > 0 && (
        <Stack gap={2} data-testid="constantes-fixas">
          {fixas.map(({ parametro, valor }) => (
            <Text key={parametro.nome} size="xs" c="dimmed">
              {parametro.rotulo}: {descreverValor(parametro, valor)} (definido pelo modelo)
            </Text>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
