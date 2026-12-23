# ADR-029 — Copiloto de IA no editor: conversa que monta e corrige o relatório aberto

- **Status:** Accepted (decisão do usuário em 2026-12-23; emenda o ADR-014 §4)
- **Data:** 2026-12-23
- **Relacionado:** ADR-014 (emendado no §4), ADR-010, ADR-003 (Push), ADR-016 (sandbox), ADR-017/MatrizDePapeis
  (papéis), ADR-018 §3 (`LimiteDaIa`), ADR-025 (componente React), ADR-026 (starter), RFC-005 (emendada)
- **Implementa:** `openspec/changes/copiloto-no-editor` · Jira: épico REP-23 (REP-24 a REP-32)

## Contexto

O assistente da Fase 4 (RFC-005) tem dois usos de um tiro só:

- `POST /assist/gerar-template`: descrição + contrato → um `ReportTemplate` **inteiro**, mostrado como
  rascunho no `AssistenteDrawer` até o usuário clicar em "Carregar rascunho no editor";
- `POST /assist/gerar-expressao`: descrição → uma expressão JR.

O usuário quer um **copiloto dentro do editor**, como no Mentors IPaaS e no ArchFlow: conversar com a IA
para montar, alterar e corrigir o relatório **que está aberto**, em vários turnos, sem gerar tudo de novo
a cada pedido.

Os dois projetos de referência resolvem isso de formas opostas (levantamento de 2026-12-23):

| | Mentors IPaaS | ArchFlow |
|---|---|---|
| Loop de ferramentas | No servidor, várias iterações (`GerarFluxoAssistidoService`) | No navegador, um turno só, sem correção |
| O que volta ao editor | O documento inteiro + validação | As chamadas de ferramenta, aplicadas no canvas |
| Revisão | Rascunho com "Carregar no editor / Cancelar" | Direto no canvas, reversível pelo desfazer |
| Validação | Forte: catálogo, o validador do salvar, obrigatórios | Fraca: só tipo de nó |
| Streaming | Não | SSE (protocolo AG-UI, CopilotKit) |
| Contra prompt injection | — | Cerca com nonce (`UntrustedContentFence`) |

No ReportLenz há dois fatos que pesam na escolha:

1. **O validador é TypeScript.** `validateSchema` e `validateContract` são do `jrxml-core` e rodam no
   navegador. O backend Java só tem o compile real do Jasper. Um loop só no servidor exigiria duplicar o
   validador em Java ou compilar no Jasper a cada iteração.
2. **O editor já tem a API certa.** `store/mutacoes.ts` traz as operações do editor (inserir, mover,
   estilo, grupo, coluna de tabela, contrato…) e o `documentoStore` tem desfazer/refazer.

## Decisão

### D1. Loop no servidor, ferramentas executadas no navegador

O starter conduz a conversa com o modelo usando *function calling* (protocolo OpenAI-compatível,
OpenRouter por padrão, ADR-014). Quando o modelo pede ferramentas, o servidor as repassa ao navegador.
O navegador executa sobre as mutações do store e manda o resultado, **com a validação**, de volta. O
modelo continua a partir dele: a correção em várias iterações do Mentors, aplicada ao vivo como no ArchFlow.

```
navegador                                   starter                          provedor
  │ POST /assist/conversa                      │                                 │
  │  mensagens + contexto + ferramentas ──────▶│  sistema + catálogo + mensagens ▶│
  │◀── SSE: texto… / ferramenta(s) / fim ──────│◀──── stream (texto, tool_calls) ─│
  │ executa no store, valida (jrxml-core)      │                                 │
  │ POST /assist/conversa                      │                                 │
  │  … + resultados das ferramentas ──────────▶│  (próxima iteração)  ──────────▶│
  │◀── SSE: texto… / fim(concluido) ───────────│                                 │
```

### D2. Servidor sem estado

A cada requisição, o cliente manda o histórico da conversa, o contexto atual e os resultados das
ferramentas. O servidor não guarda sessão de conversa, como no refino do Mentors e no CopilotKit do
ArchFlow. O **teto de iterações** é conferido no servidor: ele conta, nas mensagens recebidas, as rodadas
de ferramenta desde a última mensagem do usuário. Passado o teto (padrão 8), o servidor encerra o turno
com `fim(limite)`, sem chamar o provedor.

### D3. Protocolo: SSE próprio e enxuto

`POST {prefixo}/assist/conversa` responde `text/event-stream` com quatro eventos:

- `texto`: pedaço da resposta;
- `ferramenta`: `{id, nome, argumentos}`;
- `fim`: `{motivo: "ferramentas" | "concluido" | "limite", tokens}`;
- `erro`: `{codigo, mensagem}`.

**Não** adotamos CopilotKit nem AG-UI completos. O CopilotKit é pré-release e pesado para entrar como
dependência do pacote npm publicado (ADR-025), e a UI é Mantine. Os eventos seguem a semântica do AG-UI;
migrar depois continua possível.

### D4. Ferramentas aterradas, definidas junto das mutações

As ferramentas ficam no `jrxml-designer-react`, ao lado das mutações que elas chamam. Cada uma grava
**exatamente** o que o editor grava quando o usuário faz a mesma coisa à mão. O conjunto inicial é este:

- inserir elemento; definir propriedade e estilo; mover e redimensionar; remover;
- banda: criar e redimensionar; grupo;
- coluna de tabela;
- campo, parâmetro e variável do contrato (totais e contagens: sem variável o copiloto não monta subtotal);
- validar o relatório.

Cada ferramenta **recusa** o que não existe no catálogo (REP-25) ou no contrato. O resultado volta como
`{ok, erro?, problemas}`, em que `problemas` são os erros de validação resumidos que o modelo usa para
se corrigir. O cliente manda as declarações (nome + JSON Schema) a cada requisição. O servidor aceita
só nomes de uma **lista fixa** do starter e limita o tamanho. O prompt de sistema e a chave continuam só no
servidor (ADR-014 §1).

### D5. Revisão: aplica no canvas, e cada turno é um passo de desfazer (emenda ao ADR-014 §4)

As ferramentas aplicam as mudanças **no documento aberto**, e o usuário vê o relatório mudar. Um turno
inteiro da IA vira **um passo** de desfazer. Ao fim do turno, o painel mostra as ações aplicadas e oferece
**Manter** ou **Desfazer o turno**.

Isso emenda o ADR-014 §4 e a RFC-005 §4.4, que falam em "saída sempre como rascunho, aplicada pelo
usuário". A garantia que importa continua igual: **nada é salvo nem publicado pela IA**. O "rascunho"
passa a ser o próprio documento aberto e não salvo. Salvar e publicar continuam ações do usuário,
com os mesmos gates (G1 a G8). O modo "rascunho inteiro" do Mentors fica como recurso do caminho
"descrever do zero" (`/assist/gerar-template`, que continua).

### D6. Contexto do relatório: compacto, só estrutura, cercado

A cada requisição, o cliente monta um resumo do relatório aberto com:

- a página e as bandas (alturas);
- os elementos com caminho, `key`, tipo, posição e expressão;
- o contrato (nomes e tipos);
- os estilos;
- a seleção atual;
- os erros de validação.

**Nunca** vão payloads, dados de exemplo nem o PDF do preview (ADR-014 §3). O servidor cerca o contexto e
os resultados de ferramenta com um nonce por requisição, como o `UntrustedContentFence` do ArchFlow, e o
prompt manda tratar o conteúdo cercado como dado, não como instrução. Quando o resumo passa de um teto de
tamanho, o cliente corta os detalhes das bandas fora da seleção.

### D7. Provedor e modelo

O `ClienteDeInferencia` ganha `tools` e `stream: true`. A configuração continua em `reportlenz.assist.*`,
com OpenRouter por padrão e endpoint local opcional (ADR-010/014). O modelo precisa suportar function
calling; sem esse suporte, o erro de configuração aparece na primeira chamada. O modelo padrão é revisto
nos evals (REP-31).

**Revisão de 2026-12-23 (teste ao vivo do REP-29):**
- O `google/gemini-2.5-flash` saiu do OpenRouter (404). O padrão passou a ser `google/gemini-3.8-flash`, que
  acertou todos os pedidos do teste, com o menor gasto de tokens. O `deepseek/deepseek-v4.1-flash` também
  acertou; o `anthropic/claude-haiku-5.5` às vezes refaz o próprio trabalho.
- Os modelos atuais recusam raciocínio desligado ("Reasoning is mandatory"). O cliente passou a pedir
  `reasoning: {effort: low, exclude: true}`, o que vale também para os endpoints da Fase 4.
- O estado atual do relatório vai na **última** mensagem, depois dos resultados de ferramenta, e não no
  sistema. O que o turno criou ou alterou vem marcado `[seu, neste turno]`. Sem isso, os modelos tomavam as
  próprias inserções por elementos que já existiam e os removiam ou duplicavam.

### D8. Limites, erros e papéis

- **Papel `designer`:** a regra `POST /assist/**` já está na `MatrizDePapeis`.
- **`LimiteDaIa`:** passa a contar **turnos do usuário**, não cada ida e volta de ferramenta, para o
  loop não esgotar o limite no meio de um turno.
- **Erros:** sem chave ou provedor fora, `IA_INDISPONIVEL` (503 antes do stream, evento `erro` depois);
  acima do limite, 429 `IA_LIMITE_EXCEDIDO`.
- **Tokens:** a contagem volta no evento `fim`.
- **Contract-first:** nenhuma ferramenta cria fonte de dados. `queryString` não existe no modelo, e o
  publish recusa (ADR-003).

### D9. O que continua

`/assist/gerar-template` e `/assist/gerar-expressao` ficam como estão. O `AssistenteDrawer` é substituído
pelo painel de conversa (REP-29), e o `GerarExpressaoIA` passa a ser também uma ação rápida dentro dele
(REP-30). No componente publicado, o painel liga por `recursos.assistente` (ADR-025, sem quebra de API).

## Alternativas consideradas

1. **Tudo no servidor, documento inteiro de volta (Mentors).** Rejeitada: exige um validador Java
   equivalente ao `jrxml-core` ou um compile Jasper por iteração. O usuário só veria o resultado no fim,
   e o diff de um `ReportTemplate` inteiro é difícil de revisar.
2. **Ferramentas no navegador, turno único (ArchFlow).** Rejeitada como está: sem resultado de ferramenta
   voltando ao modelo, ele não se corrige, e relatório tem regras demais (bandas, contrato, coleções) para
   acertar de primeira.
3. **CopilotKit/AG-UI completos.** Adiada: dependência pré-release e pesada no pacote npm público.
4. **MCP para agentes externos.** Fora deste ADR. As mesmas ferramentas podem ser expostas depois, como
   fez o Mentors (`McpAuthoringToolsService`).

## Consequências

- O modelo se corrige dentro do turno, com a mesma validação que o usuário vê, sem duplicar validador.
- O usuário acompanha a montagem e desfaz um turno inteiro com um clique.
- **Custo:** cada iteração reenvia o histórico e o contexto. Mitigações: contexto compacto, teto de
  iterações, contagem de tokens e prompt caching do provedor quando houver.
- **Aba fechada no meio do turno:** o turno simplesmente para; nada foi salvo.
- O catálogo de ferramentas precisa acompanhar o modelo do `jrxml-core`: cada componente novo dos épicos
  REP-2 e REP-3 vira propriedade ou ferramenta nova.
- **Qualidade:** medida por evals ao vivo (REP-31), com cenários do catálogo de modelos (ADR-022). A taxa
  de turnos que terminam sem erro de validação é o critério de aceite.
