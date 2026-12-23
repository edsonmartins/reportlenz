<img src="https://raw.githubusercontent.com/edsonmartins/reportlenz/main/docs/imagens/icone.png" alt="ReportLenz" width="72" align="right">

# @archbase/reportlenz-designer-react

Designer e preview de relatórios **JRXML 7 contract-first** como componentes React. O render é real,
feito pelo engine JasperReports no ReportLenz render-service. Os dados chegam por **Push**: o relatório
declara os campos que espera e nunca leva SQL embutido.

## Requisitos

- React 19 e **Mantine 9**, com `MantineProvider` e o CSS do `@mantine/core` na aplicação. Os dois são
  peerDependencies, e o componente usa o tema da aplicação.
- Um **ReportLenz render-service** acessível.
  - Mesma origem, via proxy: nada a configurar.
  - Outra origem: liste a origem da aplicação em `REPORTLENZ_CORS_ORIGENS` no serviço.
- Um token de acesso (Keycloak/OIDC) com os papéis do ReportLenz: `reportlenz-designer` para editar e
  pré-visualizar, `reportlenz-publicador` para publicar.

```bash
npm install @archbase/reportlenz-designer-react @archbase/reportlenz-jrxml-core
# peers: react react-dom @mantine/core @mantine/hooks
```

## `<ReportLenzDesigner>`

O componente ocupa 100% do contêiner, então defina a altura no elemento pai. Cada instância é
independente.

### Modo registro (padrão)

Abre, salva e publica templates no registro do serviço, com versões e os gates G1–G8:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { ReportLenzDesigner } from '@archbase/reportlenz-designer-react';

<MantineProvider>
  <div style={{ height: '80vh' }}>
    <ReportLenzDesigner
      apiBaseUrl="https://relatorios.empresa.com.br"
      getAccessToken={() => auth.token()}          // pedido a cada chamada; nunca guardado
      onNaoAutorizado={() => auth.renovar()}
      codename="danfe_retrato"                      // ausente = galeria de modelos
      onSalvo={({ codename, versao }) => console.log('salvo', codename, versao)}
      onPublicado={({ versao, pacoteDeIntegracao }) => console.log('publicado', versao, pacoteDeIntegracao)}
    />
  </div>
</MantineProvider>
```

### Modo controlado

A aplicação guarda o template e decide onde persistir:

```tsx
const [jrxml, setJrxml] = useState(jrxmlInicial);

<ReportLenzDesigner
  apiBaseUrl="https://relatorios.empresa.com.br"
  getAccessToken={() => auth.token()}
  template={jrxml}                                   // JRXML 7 ou modelo do @archbase/reportlenz-jrxml-core
  onChange={(modelo, novoJrxml) => setJrxml(novoJrxml)}
/>
```

### Recursos

`recursos` liga e desliga partes da interface: `galeria`, `assistente`, `salvar` e `publicar`. Os
valores padrão dependem do modo:

| Recurso | Modo registro | Modo controlado |
|---|---|---|
| `galeria` | ligado se não houver `codename` | desligado |
| `assistente` | ligado | ligado |
| `salvar` | ligado | desligado |
| `publicar` | ligado | desligado |

`acoesExtras` coloca conteúdo da aplicação na barra do designer.

### Copiloto de IA

Com `recursos.assistente` ligado, a barra mostra o botão **💬 Copiloto**. Ele abre um painel de conversa
ao lado do canvas (ADR-029):

- **Pedidos em português:** "põe um subtotal por categoria no rodapé do grupo". A IA edita o documento
  aberto por ferramentas, e você vê o canvas mudar enquanto ela trabalha. As ferramentas inserem, alteram
  e removem elementos, mexem em bandas, grupos, colunas de tabela, contrato, estilos e página, e validam
  o relatório. Rodam no navegador, sobre o mesmo modelo do editor, e recusam elemento, propriedade ou
  referência fora do catálogo e do contrato.
- **Um turno, um passo de desfazer:** ao fim, o painel lista o que foi aplicado e oferece **Manter** ou
  **Desfazer o turno**. O Ctrl+Z do editor também desfaz o turno inteiro de uma vez.
- **Ações rápidas:**

  | Ação | O que faz | Limite garantido no navegador |
  |---|---|---|
  | Corrigir problemas | corrige o que o painel Problemas aponta | — |
  | Sugerir propriedades | preenche o elemento selecionado | só o selecionado e só propriedades **vazias** |
  | Explicar o relatório | explica dados, bandas e riscos | não edita nada |
  | Gerar expressão | escreve a expressão a partir de uma descrição | só a `expression` do selecionado |

- **Gerar do zero…:** fica dentro do painel. Gera um relatório inteiro a partir de uma descrição, como
  rascunho para revisar antes de carregar (`/assist/gerar-template`).

**O que vai ao provedor de IA:** a mensagem, a estrutura do relatório (bandas, elementos, expressões e
estilos) e o contrato (nomes e tipos). Nunca vão dados. O conteúdo do relatório vai cercado, como dado e
não como instrução. Nada é salvo nem publicado pela IA: salvar e publicar continuam com você, com os
mesmos gates.

**O que o serviço precisa:**
- A rota `POST /assist/conversa` (SSE), com o papel `reportlenz-designer`.
- Um modelo com function calling. O padrão é `google/gemini-3.8-flash` no OpenRouter.

Sem chave ou com o provedor fora, o painel avisa e o editor segue funcionando.

## `<ReportLenzPreview>`

Mostra o render de um template **publicado** com os dados da aplicação, só leitura, com zoom e paginação:

```tsx
import { ReportLenzPreview } from '@archbase/reportlenz-designer-react';

<ReportLenzPreview
  apiBaseUrl="https://relatorios.empresa.com.br"
  getAccessToken={() => auth.token()}
  codename="danfe_retrato"                           // sem `versao` = a publicada mais recente
  payload={nota}                                     // validado pelo serviço contra o contrato (422)
/>
```

## `<ReportLenzImprimir>`

Imprime um documento a partir da tela da aplicação (ADR-028). A tela diz qual documento (`tipo`, registrado
no backend com `FonteDeDocumento`) e passa o que já sabe. Os dados nunca saem do navegador: o backend os
monta.

```tsx
import { ReportLenzImprimir } from '@archbase/reportlenz-designer-react';

<ReportLenzImprimir
  apiBaseUrl="/api/v1/reportlenz"
  getAccessToken={() => auth.token()}
  getHeaders={() => ({ 'X-TENANT-ID': sessao.tenantId })}
  tipo="vendas.pedidos-por-periodo"
  parametros={{ estabelecimentoId }}                              // travados: não aparecem como campo
  valoresIniciais={{ inicio: filtro.inicio, fim: filtro.fim }}    // sugeridos: o usuário pode trocar
  onAntesDeExecutar={async (ctx) =>
    ctx.parametros.fim > hoje ? ctx.cancelar('Período no futuro') : ctx.executar(ctx.parametros)}
  onExecutado={({ modelo, versao }) => console.log('impresso', modelo, versao)}
/>
```

- **Modelos:** com mais de um modelo vinculado, o botão abre o menu, com o padrão primeiro. `modelo` fixa um.
- **Formulário:** pergunta só o que falta, o que a tela sugeriu e o que o tipo marca como `solicitar`.
  - Segue os grupos e a ordem do tipo.
  - A lista de valores busca no serviço, levando os parâmetros já informados.
  - Uma constante fixa do modelo aparece só como informação.
- **`onAntesDeExecutar(ctx)`:** roda antes de pedir o PDF. Pode abrir a sua própria UI, conferir ou
  completar os parâmetros. Devolve `ctx.executar(parametros)` ou `ctx.cancelar(motivo)`.
- **Saída:** modal com o PDF, *Imprimir* e *Baixar*.
- **Erros:** 422 aparece junto ao campo, 404 vira "documento não encontrado", e 401 chama `onNaoAutorizado`.

### Backend multi-tenant

`getHeaders` devolve cabeçalhos extras, pedidos a cada chamada. O caso típico é o tenant num backend com o
starter embarcado (ADR-027):

```tsx
<ReportLenzDesigner
  apiBaseUrl="/api/v1/reportlenz"
  getAccessToken={() => auth.token()}
  getHeaders={() => ({ 'X-TENANT-ID': sessao.tenantId })}
/>
```

`getHeaders` não substitui o `Authorization` nem os cabeçalhos que o componente já põe (`Content-Type`).
Os modelos da plataforma chegam com `global: true`: o tenant os abre, e salvar cria a cópia dele.

## Segurança

- O componente não faz login: o token vem de `getAccessToken`.
- Nada é gravado em `localStorage` nem em `sessionStorage`.
- A autorização é sempre do serviço. Papéis insuficientes aparecem como 403 na interface.

## Licença

MIT. O engine JasperReports (LGPLv3) roda só no render-service e **não** faz parte deste pacote.
