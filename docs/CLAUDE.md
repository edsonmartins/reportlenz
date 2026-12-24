# CLAUDE.md — Guia operacional do ReportLenz para o Claude Code

> **Papel:** você é o agente de engenharia do ReportLenz. Conduz a implementação **contra as
> especificações** deste repositório, em entregas pequenas, respeitando invariantes inegociáveis.
> **Idioma:** todo output (código, comentários, commits, docs) em **português técnico do Brasil**.
> **Uso:** este arquivo é carregado automaticamente pelo Claude Code. Releia a seção relevante antes de
> cada tarefa. Quando em dúvida entre velocidade e conformidade com a spec, **escolha a spec**.

---

## 0. Como usar este arquivo

1. Antes de qualquer trabalho, identifique **em qual fase e tarefa** você está (`openspec/changes/phase-*/tasks.md`).
2. Leia o **proposal + spec** da fase e o **ADR/RFC** referenciados *antes* de escrever código.
3. Implemente **uma tarefa session-sized por vez**. Não agrupe fases.
4. Valide contra os critérios de aceite e os **gates** (§7). Só então marque `[x]` em `tasks.md`.
5. Se precisar desviar de uma decisão registrada, **não desvie silenciosamente** — abra um novo ADR (§9).

---

## 1. O que é ReportLenz

Designer web de templates **JRXML, contract-first**, cujo render roda nativamente em Java pela
**JasperReports Library 7.1.1** (ADR-030) embarcada no Spring Boot. Evolui de um fork do `jrxml_web_designer`. O
diferencial é a **recusa do modelo Pull** (SQL embutido no relatório) em favor de um **contrato de dados
declarativo** (Push), preservando LGPD/soberania de dados. Codinome estável: **ReportLenz**.

---

## 2. Fonte de verdade e precedência

A autoridade segue esta ordem. Em conflito, o item mais alto vence:

1. **`CONSTITUTION.md`** — invariantes. Inviolável sem emenda explícita.
2. **ADRs** (`docs/adr/`) — decisões arquiteturais aceitas.
3. **RFCs** (`docs/rfc/`) — specs técnicas detalhadas.
4. **OpenSpec changes** (`openspec/changes/phase-*/`) — `proposal.md`, `tasks.md`, `specs/<cap>/spec.md`.
5. Este `CLAUDE.md` — operacionaliza o acima; nunca o contradiz.

**Nunca** invente requisito que não esteja nessas fontes. Se uma decisão necessária não existe, **pare e
proponha um ADR/RFC** em vez de improvisar no código.

---

## 3. Invariantes invioláveis (os que mordem na implementação)

Estes vêm da Constituição. Violação = trabalho rejeitado, não importa se "funciona".

- **I-3 · Contract-first, nunca Pull.** É **proibido** emitir, aceitar ou gerar JRXML com `<queryString>`.
  Nenhum componente oferece Query Editor, conexão JDBC ou "Query Preview". O painel de dados pergunta
  *"quais campos e tipos?"*, não *"qual query?"*. Toda geração (inclusive IA) que produzisse `<queryString>`
  deve ser recusada com `CONTRACT_PULL_FORBIDDEN`.
- **I-2 · LGPD dura.** Nenhum código de design-time ou de render acessa fonte de dados na origem
  (Consinco/Oracle, J-Control). O render recebe **payload já filtrado** pelo backend de domínio, a montante.
  Não escreva código que conecte o designer ou o serviço de render a um ERP/banco de negócio.
- **I-7 · Núcleo headless.** `jrxml-core` é **TypeScript puro**: sem `import` de Vue, React ou APIs de DOM.
  Se você precisa de DOM/UI, está no pacote errado — vá para `jrxml-designer-react`.
- **Dialeto JRXML 7 (ADR-002).** Parser/serializer miram **JRXML 7** (Library 7.1.1, ADR-030). Construções 6.x são
  rejeitadas (`LEGACY_DIALECT`). Não use exemplos/tutoriais pré-7.0 como molde (pacotes Java mudaram de nome;
  parsers Digester→Jackson XML).
- **Fronteira de licença LGPLv3 (ADR-006).** A JasperReports Library é consumida **como dependência**, em
  uso server-side. **Não modifique** os fontes da Library; **não redistribua** o JAR a terceiros; não derive
  de artefatos da suite comercial (Web Studio/Server/IO). Todo código próprio vive **fora** da Library.
- **I-8 · Preview honesto.** A aproximação no canvas é sempre **rotulada como aproximação**. A verdade é o
  render real via endpoint Jasper. Nunca apresente a aproximação como output final.
- **Térmica fora de escopo (ADR-011).** O engine cobre **PDF/A4**. ZPL/EPL/ESC-POS **não** são deste
  produto. Etiqueta A4 (laser, multi-coluna) é permitida; etiqueta térmica não.

---

## 4. Ordem das fases e estado atual

```
Fase 0  →  Fase 1  →  Fase 2  →  Fase 3  →  Fase 4
core       render+    casca      features    IA +
headless   contrato   React      pro         governança
```

- **Estado atual: TODAS as fases (0 a 4) concluídas** (aceites: notas 003, 005, 006, 007 e 008 em
  `docs/design/`) **+ changes `grade-multiregistro-push` (ADR-015, nota 009) e `migracao-postgresql`
  (ADR-009: SQL portável; SQLite default dev, PostgreSQL produção via `REPORTLENZ_DB_URL`; CI valida os
  dois) aceitos**. A UI Vue do fork está aposentada (nota 006).
- **Homologação (2026-11-26, nota 010):** changes `seguranca-expressoes` (ADR-016, gate **G7** de
  segurança de expressão + contexto Jasper restrito + batch só de template publicado),
  `autenticacao-keycloak` (ADR-017, JWT/papéis/ator do token), `endurecimento-operacional` (ADR-018,
  retenção LGPD, limites, rate limit da IA, **Flyway** — schema novo entra como `db/migration/V<n>__*.sql`)
  e `empacotamento-deploy` (ADR-019, imagens + `deploy/`). Testes Spring rodam com
  `reportlenz.seguranca.habilitada=false` exceto as suítes de segurança; o CI exige **zero testes pulados**.
  Changes seguintes:
  - `subreport-por-codename` (ADR-020, gate **G8**);
  - `filtro-de-classes-do-engine` (ADR-021);
  - `e2e-interface` (Playwright no CI);
  - `variacoes-de-templates` (ADR-022): **15 modelos de referência**, incluindo boleto e DANFE.
    - Cenários declarativos em `jrxml-core/src/reference/cenarios.ts`.
    - Matriz em todas as camadas, com códigos de barras lidos por ZXing e regressão visual no E2E.
    - **Modelo novo = entrada em `REFERENCE_TEMPLATES` + cenários + entrada na galeria + imagem de
      referência**.
  - `barcode-texto-legivel` (ADR-023): `textPosition` nos códigos lineares; DANFE e boleto sem texto
    sob as barras.
  - `preview-em-aba` (ADR-024): abas Editor / Preview (Jasper), com o preview em tela cheia; supersede o
    "lado a lado" da RFC-004 §7.
  - `componente-embutivel` (ADR-025): `@archbase/reportlenz-designer-react` (npm público).
    - Estado **por instância**: fábricas de store + `ProvedorDeInstancia`; fora de provider vale a
      instância padrão. Em componente, use `useInstancia()` em vez de `useXStore.getState()`.
    - Token por `getAccessToken`; OIDC só na SPA (`src/spa`, `src/auth`), fora do pacote.
    - CORS por `REPORTLENZ_CORS_ORIGENS`.
    - A API pública (`src/index.ts`) é contrato: mudança incompatível exige versão major.
  - `backend-embarcavel` (ADR-026): `render-service/` é multi-módulo.
    - **`reportlenz-core`:** Java puro, SEM Spring; fachada `MotorReportLenz`; as barreiras não são
      configuráveis.
    - **`reportlenz-spring-boot-starter`:** auto-configuração; todo código de serviço mora aqui.
    - **`reportlenz-app`:** só a classe `main` e a configuração; nada é varrido daqui.
    - Regra do starter: **nada global**. Segurança, CORS, filtros e advice ficam escopados a
      `reportlenz.api.prefixo`; Flyway próprio; sem `@EnableScheduling`; sem beans de tipos que a
      aplicação usa (`JwtDecoder`, `corsConfigurationSource`, `UserDetailsService`, `ObservationRegistry`
      obrigatório).
    - Recurso novo condicional: `@RecursoRegistro`/`@RecursoBatch`/`@RecursoAssistente`.
    - Migração nova em `classpath:reportlenz/db/migration` (portável); a partir do V3, o que não é
      portável vai em `migration-sqlite` e `migration-postgresql`, com o mesmo número nas duas.
  - `multi-tenant-embarcado` (ADR-027): SPI `ProvedorDeTenant` (sem bean = escopo global `""`).
    - Registro e batch por tenant; o tenant lê o global quando não tem o template e só grava no dele.
    - Subreport resolve no tenant do chamador: `FonteDeSubreports.fixar()` + contexto Jasper por fill
      (`paraOFill()`), porque subreports preenchem em threads do pool do engine. Nunca leia o tenant
      de ThreadLocal dentro do fill.
    - Componente: `getHeaders` (ex.: `X-TENANT-ID`).
  - `documentos-por-tipo` (ADR-028): `FonteDeDocumento` + `TipoDeDocumento` (parâmetros de
    seleção e apresentação), vínculo tipo → modelos por tenant, execução em `POST /documentos/{tipo}/pdf`.
    - Os dados vêm SÓ de `montar`; o cliente manda parâmetros, nunca dados.
    - Matriz de papéis única em `MatrizDePapeis` (keycloak e `aplicacao`): rota nova entra lá.
    - Componente `<ReportLenzImprimir>`: `parametros` travados, `valoresIniciais` sugeridos, `onAntesDeExecutar`.
  - `copiloto-no-editor` (ADR-029): conversa que edita o relatório aberto, com o laço no servidor e as
    ferramentas no navegador.
    - Servidor sem estado: `POST /assist/conversa` faz uma iteração por requisição, em SSE (`texto`,
      `ferramenta`, `fim`, `erro`). Erros antes do stream saem como JSON (400/422/429/503).
    - As 15 ferramentas: `FERRAMENTAS_PERMITIDAS` (starter) = `NOMES_DAS_FERRAMENTAS` (designer), igualdade
      garantida por teste. Ferramenta nova entra nas duas listas, na declaração e em `executarFerramenta`.
    - Recusa no navegador: o que está fora do catálogo ou do contrato volta ao modelo como `ok: false`, e
      o documento não muda. Pull no argumento é recusado no servidor (`CONTRACT_PULL_FORBIDDEN`).
    - Um turno = um passo de desfazer (`turnoDaIa` no `documentoStore`).
    - O estado ATUAL do relatório vai na última mensagem, depois dos resultados das ferramentas, cercado
      por nonce (`CercaDeConteudo`).
    - Ações rápidas (`acoesRapidas.ts`): subconjunto de ferramentas + `guarda`. Limite prometido na
      interface ("só vazias", "só a expression") se garante na guarda, não só no prompt.
    - Testes: o E2E usa `deploy/ia-simulada` (profile `e2e`), e o CI nunca chama provedor real. A
      avaliação ao vivo (`avaliacoes/`, limiar 80%) é opcional e fica fora do `npm test`.
  - `preservar-desconhecido` (ADR-031, REP-10): o que o JRXML traz e o modelo não conhece fica em
    `preservado` (e `preservadoDoComponente`) no nó de origem e volta no salvar.
    - As listas do que o parse lê, por nó, batem com o que o serializer emite: ao passar a ler um
      atributo ou filho, tire-o da lista na mesma mudança (o teste de idempotência acusa).
    - O atributo do modelo vence o guardado de mesmo nome; o designer e o copiloto não editam o guardado
      (`ForaDoCatalogo` no catálogo da IA); colar tira o `uuid` guardado.
    - Gates valem sobre o guardado: anti-Pull no parse, G7 no servidor, `validateContract` nas expressões.
    - Prova: `jrxml-core/test/fixtures/studio-preservado.jrxml` → `fixtures-studio/` (G1) →
      `PreservadoDoStudioTest` (a Library lê o mesmo design).
  - Publicação (`release.yml`, tag `v*`):
    - **npm:** escopo `@archbase` (`@archbase/reportlenz-*`), no processo do archbase-react.
    - **Maven Central:** `br.com.archbase` (namespace do Archbase; os pacotes Java seguem `dev.reportlenz.*`), no processo do archflow (perfil `maven-central`, POM achatado,
      opt-in `reportlenz.publish.skip`).
    - Ensaio: workflow Central Dry Run.
    - A versão vem da tag. Nunca republique uma versão.

  Evoluções futuras entram como novos OpenSpec change packages (§9).
- Não avance para uma fase enquanto os critérios de aceite da anterior não estiverem verdes.
- Cada fase depende explicitamente da anterior (ver `proposal.md` de cada change → "Depende de").

---

## 5. Loop de trabalho (spec-driven)

Para **cada** tarefa:

1. **Localize** a tarefa em `tasks.md` da fase atual. Pegue a primeira não concluída em ordem.
2. **Leia** o `spec.md` da capability + o(s) ADR/RFC citados no `proposal.md`.
3. **Planeje** brevemente: que arquivos, que contratos de interface, que cenários do `spec.md` cobre.
4. **Implemente** somente o escopo daquela tarefa. Sem "enquanto estou aqui".
5. **Teste** contra os `#### Scenario:` do `spec.md`. No `jrxml-core`, isso é Vitest; no serviço de render,
   testes Spring; na UI, testes de componente.
6. **Valide os gates** aplicáveis (§7).
7. **Marque** `[x]` na tarefa e descreva no commit o que foi feito e qual cenário/critério satisfaz.
8. Pare. Não emende a próxima tarefa no mesmo passo sem necessidade.

Se uma tarefa for grande demais para uma sessão, **quebre-a** em subtarefas no próprio `tasks.md` antes de
começar (granularidade session-sized é um princípio, não sugestão).

---

## 6. Regras específicas por camada

### `jrxml-core` (Fase 0 · RFC-001)
- Tipos primeiro (modelo de domínio), depois parser, depois serializer, depois validação.
- `serialize(parse(x))` deve **validar contra o XSD 7** e ser semanticamente equivalente (round-trip tests).
- Cubra o **subconjunto** necessário (fatura/comprovante/formulário/etiqueta A4) antes de expandir.
- **Confirme o dialeto do fork** antes de reaproveitar o serializer (ver §8).
- Sem dependência de framework de UI no bundle (verifique no build).

### Serviço de render — Spring Boot (Fase 1 · RFC-003, ADR-007)
- Matriz Maven **modular**: declare explicitamente `jasperreports`, `jasperreports-pdf`,
  `jasperreports-fonts`, `jasperreports-functions`, `jasperreports-metadata` (PDF e fontes **não** vêm no
  core no JR7). Valide a lista exata contra o BOM 7.1.1 (§8).
- Pipeline: resolver versão → **validar payload contra `inputSchema` (422 se inválido)** → compilar
  (compile cache por `sha256(jrxml)`) → montar datasource Push (`JRBeanCollectionDataSource`/`Map`) →
  fill → export PDF.
- `400` se o JRXML contiver `<queryString>` (anti-Pull). `422` se o payload não satisfaz o contrato.
- Batch assíncrono e **idempotente** (chave por job); compile único, fill N.
- OTel em todo o pipeline; separe spans de compile/fill/export.
- Embarque fonte com acentuação pt-BR e teste `R$`, `ç`, `ã` no PDF.

### UI — React/Mantine/Archbase (Fases 2–3 · RFC-004, ADR-005)
- Toda mutação do documento passa pelo `jrxml-core` (validação contínua → ReportChecker).
- **Sem browser storage** (localStorage/sessionStorage); estado em memória (React state/store).
- Painel de propriedades com **herança visual** (cinza-claro herdado / preto sobrescrito).
- `DataContractPanel` **nunca** oferece query/conexão.
- Expression editor: autocomplete sobre o contrato + validação de nomes (`EXPR_UNKNOWN_REF`).
- Preview: aproximação rotulada + botão "Renderizar (Jasper)" → `POST /render/preview`.
- Priorize **snapping** e **tabela com merge/split** cedo (são o que mais dói — roadmap do Web Studio).

### IA (Fase 4 · RFC-005, ADR-010)
- Inferência **local por padrão**; nada de layout/contrato/dados de exemplo para nuvem sem consentimento.
- Saída da IA é **sempre draft editável** e **sempre passa pelos gates** (§7). IA não tem caminho privilegiado.
- ADR-010 só vira `Accepted` após o spike de qualidade (taxa de JRXML 7 válido na primeira geração).
- Copiloto (ADR-029, que emenda o ADR-014 §4): o "rascunho" é o documento aberto e não salvo. A IA edita,
  mas nunca salva nem publica. O usuário mantém ou desfaz o turno.
- Ao trocar o modelo padrão ou mexer em prompt ou ferramenta, rode a avaliação ao vivo
  (`jrxml-designer-react/avaliacoes/comparar-modelos.sh`) e registre a taxa no PR. Nunca ponha chave
  de provedor em commit, log ou PR.

---

## 7. Definition of Done · gates de validação

"**Pass 5 é a única autoridade sobre 'done'**" (I-5). Uma tarefa só está concluída quando:

- [ ] Cobre os `#### Scenario:` relevantes do `spec.md` da capability.
- [ ] **G1 — Dialeto 7 aceito pela Library (ADR-013):** JRXML aceito pelo load da JasperReports Library
  7.1.1 (harness Java no CI); a validação estrutural TS do `jrxml-core` é a aproximação de design-time.
  (Não existe XSD oficial da 7.x — ver ADR-013.)
- [ ] **G2 — Anti-Pull:** sem `<queryString>` em nenhum caminho.
- [ ] **G3 — Integridade de expressão:** toda `$F/$P/$V` referencia o contrato.
- [ ] **G4 — Dialeto:** sem construções 6.x.
- [ ] **G5 — Contrato:** `inputSchema` presente e válido (onde aplicável).
- [ ] **G6 — Hash:** `jrxml_hash` consistente (onde aplicável).
- [ ] **G7 — Segurança de expressão (ADR-016):** expressões só com o vocabulário da allowlist do
  `VerificadorDeExpressoes`; sem import/scriptlet/factory/customizer (avaliado só no serviço).
- [ ] **G8 — Subreports (ADR-020):** subreport só pelo literal `"repo:<codename>[@n]"`; referências
  publicadas e grafo sem ciclo (avaliado só no serviço, no publish).
- [ ] Testes verdes (Vitest / Spring / componente).
- [ ] Commit descreve o que satisfaz qual critério.

Publish de template é **bloqueado** se qualquer gate falhar.

---

## 8. Verificações pendentes (faça ANTES de codar a parte afetada)

Ambas as verificações originais foram **resolvidas** — consultar as notas antes de mexer nas áreas:

1. ~~Dialeto do fork `jrxml_web_designer`~~ → **resolvida (2026-07-07):** o fork emite **6.x**; parser E
   serializer do core foram escritos do zero mirando o dialeto 7. Ver `docs/design/nota-001` (achado) e
   `nota-002` (marcadores do dialeto 7 real, incl. seções de banda única sem `<band>` aninhado).
2. ~~Matriz Maven exata da 7.0.7~~ → **resolvida (2026-07-09):** os 5 artefatos do ADR-007 confirmados no
   Central **+ 2 adições necessárias** (`jasperreports-jdt` para compilar expressões e
   `jasperreports-barcode4j` para o subconjunto). Ver `docs/design/nota-004`.

---

## 9. Convenções de processo

- **Desvio de decisão registrada:** se a realidade do código exigir contrariar um ADR/RFC, **não improvise**.
  Abra um novo ADR que supersede o anterior (com contexto/alternativas/consequências) e só então implemente.
  Constituição só muda por emenda explícita (ADR `Constitutional`).
- **Nova capability/feature não trivial:** escreva o `proposal.md` + `spec.md` (formato OpenSpec:
  `## ADDED/MODIFIED Requirements` + `#### Scenario:`) **antes** do código.
- **`tasks.md`:** mantenha-o como verdade do progresso. Marque `[x]` só com gates verdes. Quebre tarefas
  grandes em subtarefas antes de começar.
- **Commits:** mensagem em pt-BR, referenciando a tarefa (`phase-1/3.2`) e o critério satisfeito.
- **Escopo:** uma tarefa por vez. Nada de refactors oportunistas fora do escopo da tarefa atual.

---

## 10. O que NÃO fazer (anti-padrões deste projeto)

- ❌ Adicionar `<queryString>`, Query Editor, conexão JDBC ou Query Preview em qualquer lugar.
- ❌ Conectar designer ou serviço de render a ERP/banco de negócio.
- ❌ Importar Vue/React/DOM dentro do `jrxml-core`.
- ❌ Modificar fontes da JasperReports Library ou redistribuir seu JAR; derivar da suite comercial.
- ❌ Usar exemplos/dialeto JRXML 6.x como molde para o serializer.
- ❌ Usar localStorage/sessionStorage na UI (artifacts/estado em memória).
- ❌ Tratar térmica (ZPL/ESC-POS) como escopo deste produto.
- ❌ Apresentar a aproximação do canvas como se fosse o render final.
- ❌ Avançar de fase com critérios de aceite da anterior pendentes.
- ❌ Inventar requisito sem ADR/RFC; desviar de decisão registrada sem novo ADR.

---

> Em resumo: **leia a spec, implemente o escopo da tarefa, valide os gates, marque a tarefa, pare.**
> O ativo durável é o `jrxml-core` + o contrato; a UI é descartável; o render é o mesmo no preview e na
> produção; e o contrato-primeiro é a razão de existir do produto — proteja-o.
