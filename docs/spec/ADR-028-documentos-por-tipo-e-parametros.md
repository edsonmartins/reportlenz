# ADR-028 — Documentos por tipo: vínculo a telas e parâmetros

- **Status:** Accepted (pedido do usuário em 2026-11-28)
- **Data:** 2026-11-28
- **Relacionado:** RFC-002 (contrato), ADR-003 (Push), ADR-016 (G7), ADR-025 (componente React),
  ADR-026 (starter), ADR-027 (multi-tenant)
- **Implementa:** `openspec/changes/documentos-por-tipo`

## Contexto

As aplicações que embarcam o ReportLenz precisam imprimir a partir das próprias telas. Por exemplo, na
tela do pedido, imprimir a cópia com o modelo desenhado no designer, ou numa listagem, imprimir as vendas
do período filtrado.

Hoje a aplicação só tem duas saídas, e as duas são ruins:

1. Chamar o `MotorReportLenz` à mão em cada tela.
2. Mandar ao preview os dados que a tela já tem. Isso contraria o Push (ADR-003): a cópia sairia com o
   que está no navegador, e não com o que o registro é, e passaria por cima das permissões e do tenant
   da aplicação.

A tela também precisa passar parâmetros, e eles vêm de lugares diferentes:
- **valores fixos do modelo** (ex.: "Pedido sem preços" sempre com `mostrarPrecos=false`);
- **dados da tela** (o id do pedido, o filtro da listagem);
- **o que o usuário informa na hora** (uma observação, "2ª via?").

Antes de executar, a aplicação precisa de um momento para completar, conferir ou cancelar.

## Decisão

### 1. Tipo de documento (backend)

A aplicação registra beans `FonteDeDocumento`, um por coisa imprimível. Cada tipo declara:

- **código** estável (`vendas.pedido`, `vendas.pedidos-por-periodo`) e descrição;
- **contrato** dos dados: o `inputSchema` (RFC-002), gerado de um `record` Java ou dado em JSON Schema;
- **parâmetros**, cada um com nome, tipo (texto, número, inteiro, booleano, data, data-hora, enumeração),
  obrigatório, padrão, rótulo, tamanho máximo (texto) e **papel**:
  - **seleção:** chega ao `montar(...)` da fonte e decide QUAIS dados vêm (id, período, vendedor). Não vai
    ao template;
  - **apresentação:** decide COMO mostrar e vira `$P{...}` do template (preços, 2ª via, observação);
- `montar(parametrosDeSelecao)` → payload. A fonte busca pela camada de aplicação, com as permissões e o
  tenant da requisição. Registro inexistente ou fora do alcance do usuário lança `DocumentoNaoEncontrado`
  (404, sem distinguir "não existe" de "não pode ver").

O nome de um parâmetro de apresentação não pode coincidir com um campo do contrato: o boot falha. Assim,
um parâmetro nunca sobrescreve dado (ninguém manda `total=0`).

### 2. Vínculo tipo → modelos (registro)

Uma tabela do starter guarda, por tenant e com queda no escopo global (mesma regra do ADR-027), quais
templates servem a um tipo, qual é o padrão e as **constantes** de cada vínculo:

- o vínculo aponta o **codename**; no render vale a published visível ao tenant (ADR-027);
- **compatibilidade**, conferida ao vincular e de novo ao publicar uma versão de template vinculado:
  - todo campo do template precisa existir no contrato do tipo, com o mesmo tipo JSON;
  - todo `$P` do template precisa ser parâmetro de apresentação do tipo;
  - incompatível → 422 com a lista;
- **constante:** valor fixado no vínculo para um parâmetro. Constante marcada como **fixa** não é
  sobrescrita pela tela nem pelo usuário: o servidor a impõe;
- vincular exige `reportlenz-publicador`.

### 3. Resolução dos parâmetros

A ordem é esta, e a última camada que tiver o valor vence:

| # | Origem | Onde |
|---|---|---|
| 1 | padrão do tipo | servidor |
| 2 | constante não fixa do vínculo | servidor |
| 3 | valor da tela (`valoresIniciais` e `parametros` do componente; os travados vencem) | cliente |
| 4 | input do usuário (formulário do diálogo) | cliente |
| 5 | `onAntesDeExecutar` | cliente |
| 6 | constante **fixa** do vínculo | servidor, por cima de tudo |

Depois da camada 6, o servidor valida o conjunto contra o schema do tipo: parâmetro desconhecido, tipo
errado ou obrigatório ausente → 422 `PARAMETROS_INVALIDOS`. O valor é só valor tipado, nunca expressão,
SQL ou nome de campo.

**N parâmetros, parte conhecida, parte informada.** Um tipo pode ter quantos parâmetros precisar. A tela
passa os que já conhece de duas formas:
- **`parametros`: travados.** Valem para esta execução e não aparecem como campo editável (o `id` do
  pedido aberto, o estabelecimento da tela);
- **`valoresIniciais`: sugeridos.** Preenchem o formulário, e o usuário pode trocar (o período do filtro
  atual).

O restante o usuário informa no diálogo. Para isso o tipo declara:
- **ordem e grupo** de cada parâmetro (ex.: grupo "Período" com início e fim, grupo "Opções" com as de
  apresentação). O formulário segue essa ordem;
- **opções** de um parâmetro: uma enumeração fixa ou uma **lista de valores** fornecida pela fonte
  (`opcoes(nome, busca, parametrosJaInformados)`), servida por
  `GET /documentos/{tipo}/parametros/{nome}/opcoes?busca=`. A lista usa as permissões e o tenant da
  requisição, e pode depender de outro parâmetro (os vendedores do estabelecimento escolhido). Valor fora
  da lista dá 422;
- **validação cruzada** na fonte (`validar(parametros)` → violações por parâmetro), executada no servidor
  depois da validação por schema. Exemplos: início ≤ fim, período de no máximo 90 dias.

**Quando o diálogo pergunta:**
- quando falta um parâmetro obrigatório;
- quando o parâmetro está marcado como `solicitar` (pergunta sempre, com o valor resolvido preenchido);
- constante fixa nunca é perguntada, e o diálogo a mostra só como informação.

### 4. Componente `<ReportLenzImprimir>`

```tsx
<ReportLenzImprimir
  tipo="vendas.pedido"
  parametros={{ id: pedido.id }}                 // camada 3, travado
  valoresIniciais={{ copias: 1 }}                // camada 3, sugerido (o usuário pode trocar)
  modelo="pedido_a4"                             // opcional; sem ele, o padrão do vínculo
  onAntesDeExecutar={async (ctx) => {            // camada 5
    if (pedido.situacao === 'CANCELADO') {
      return ctx.cancelar('Pedido cancelado não é impresso');
    }
    return ctx.executar({ ...ctx.parametros, viaCliente: true });
  }}
  onExecutado={({ modelo, versao }) => … }
/>
```

- **Botão com menu** dos modelos vinculados, com o padrão em destaque. Com um modelo só, o menu não
  aparece.
- **`onAntesDeExecutar(ctx)`** é assíncrono e roda depois do formulário e antes do pedido ao servidor.
  - O `ctx` traz `tipo`, `modelo`, `parametros` (já resolvidos até a camada 4) e a definição dos
    parâmetros.
  - A função devolve `ctx.executar(parametros)` ou `ctx.cancelar(motivo?)`.
  - Ela pode abrir a UI própria da aplicação, consultar algo ou pedir confirmação.
  - Se lançar exceção, nada executa e o erro aparece no diálogo.
- **Saída:** um modal com o PDF, *Imprimir* e *Baixar*.
- **Erros:**
  - 422 mostra as violações no formulário;
  - 404 mostra "documento não encontrado";
  - 401 chama `onNaoAutorizado`.
- **Conexão:** `apiBaseUrl`, `getAccessToken` e `getHeaders`, os mesmos do designer.

### 5. Designer: "Novo modelo para…"

O designer mostra uma galeria por tipo. Escolhido o tipo, o template nasce em branco com o contrato
carregado:
- os campos vêm do `inputSchema` do tipo;
- os `$P` vêm dos parâmetros de apresentação.

Assim ele é compatível com o vínculo desde o primeiro save. O core ganha a conversão inversa da RFC-002:
`inputSchema` → `DataContract`.

### 6. Endpoints (sob `reportlenz.api.prefixo`)

| Método e rota | Papel | O quê |
|---|---|---|
| `GET /documentos/tipos` | designer | tipos, contrato e parâmetros (galeria "Novo modelo para…") |
| `GET /documentos/{tipo}` | impressor | parâmetros e modelos vinculados (padrão, constantes) |
| `GET /documentos/{tipo}/parametros/{nome}/opcoes` | impressor | lista de valores de um parâmetro (`busca`, parâmetros já informados) |
| `PUT /documentos/{tipo}/vinculos` | publicador | modelos, padrão e constantes, com a compatibilidade conferida |
| `POST /documentos/{tipo}/pdf` | impressor | `{ modelo?, parametros }` → PDF |

O papel novo é **`reportlenz-impressor`**. No modo `aplicacao` (ADR-026), a aplicação o concede a quem
pode imprimir.

### 7. Auditoria

Cada execução grava:
- tenant, tipo, codename e versão do modelo, e o ator do token;
- os parâmetros de **seleção**, que permitem reproduzir a impressão;
- só os **nomes** dos parâmetros de apresentação, sem os valores.

O texto livre digitado pelo usuário não é guardado (LGPD).

## Decisões provisórias (revisáveis)

- **Modelo padrão por tenant**, sem granularidade por estabelecimento. Se cada filial precisar do próprio
  padrão, entra uma chave de escopo no vínculo.
- **Saída:** só imprimir e baixar. E-mail e envio por integração ficam para depois.
- **Um documento por execução:** impressão em lote fica para o batch, que exige Redis.

## Fora do escopo

- Documento fiscal com regra de layout própria (DANFE): pode usar o mecanismo, mas a decisão é da
  aplicação. No ERP é do ADR-0010.
- Agendamento e envio automático.

## Consequências

- Uma tela imprime com uma linha, e o dado sempre vem do backend (Push). O modelo pode ser trocado pela
  plataforma ou pelo tenant sem mudar a tela.
- Contrato do tipo e template ficam ligados por verificação explícita. Se o contrato de um tipo mudar e um
  modelo vinculado ficar incompatível, o boot registra no log a lista do que quebrou e o vínculo fica
  inválido: aparece assim em `GET /documentos/{tipo}` e a execução dá 409 `VINCULO_INCOMPATIVEL`. O boot
  da aplicação não falha, porque templates são dados.
- Nova capability no starter: tabelas `report_document_link*` e `report_document_print` (migração V4).
