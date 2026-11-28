# ADR-027 — Multi-tenant no registro embarcado

- **Status:** Accepted (pedido do usuário em 2026-11-28)
- **Data:** 2026-11-28
- **Relacionado:** ADR-009 (repositório de templates), ADR-020 (subreport por codename), ADR-025
  (componente React), ADR-026 (backend embarcável)
- **Implementa:** `openspec/changes/multi-tenant-embarcado`

## Contexto

O primeiro hospedeiro do starter (ADR-026) é um ERP multi-tenant. O ERP isola tudo por tenant, e o
tenant chega em cada requisição (cabeçalho `X-TENANT-ID`). O registro de templates e o batch do
ReportLenz não conhecem tenant: o codename e a `idempotencyKey` são únicos no banco inteiro, e um job é
consultável por qualquer um que saiba o id. Embarcado assim, um tenant veria e publicaria os templates do
outro.

O ERP também quer distribuir modelos prontos (DANFE, pedido) que cada tenant usa e, se quiser,
personaliza.

Duas restrições do engine moldam o desenho:

1. **Subreports preenchem em threads do pool da JasperReports** (`ThreadPoolSubreportRunnerFactory`, o
   padrão da 7.0.7). Um subreport dentro de outro é resolvido nessa thread, onde a requisição e qualquer
   ThreadLocal do chamador não existem.
2. **O worker do batch não tem requisição.**

## Decisão

1. **SPI `ProvedorDeTenant`** no starter (`dev.reportlenz.render.tenant`). A aplicação registra um bean;
   sem ele, tudo vive no escopo global (`""`) e o ReportLenz se comporta como antes. Sem tenant
   resolvível, o provedor lança `TenantAusente` (400 `TENANT_AUSENTE`).
2. **Escopo global + escopo do tenant** no registro:
   - o codename é único por tenant; `""` guarda os modelos da plataforma;
   - leitura: o template do tenant, se existir, encobre o global por inteiro; senão vale o global
     (resposta com `global: true`);
   - published para o batch e para subreport: a do tenant; sem ela, a global. Um tenant que começou a
     personalizar (só draft) continua imprimindo o global;
   - gravação só no próprio escopo: salvar sobre um codename global cria a cópia do tenant; publicar ou
     deprecar a versão global por um tenant dá 403 `TEMPLATE_DE_OUTRO_ESCOPO`.
3. **Batch por tenant:** o job grava o tenant; a `idempotencyKey` é única por tenant; consultar o job de
   outro tenant dá 404. O worker fixa o tenant do job enquanto processa.
4. **Subreport no tenant do fill:** `FonteDeSubreports.fixar()` é chamado uma vez, no thread de quem pediu
   o render, e a fonte devolvida vale para o fill inteiro. O pipeline monta um contexto JasperReports por
   fill (`ContextoJasperRestrito.paraOFill()`), que delega tudo ao contexto base, menos o serviço de
   repositório. Os caches do engine continuam no contexto base. O cache de compilação é por sha256 do
   JRXML e não precisa de tenant.
5. **Migração V3 por banco** (`reportlenz/db/migration-sqlite` e `-postgresql`): o SQLite não remove
   UNIQUE com ALTER TABLE e refaz as tabelas; o PostgreSQL troca as constraints. Os dados existentes vão
   para o escopo global. Outros bancos falham no boot com a lista dos suportados.
6. **Componente React:** `getHeaders`, pedido a cada chamada, leva os cabeçalhos da aplicação (ex.:
   `X-TENANT-ID`). Não substitui o `Authorization`.

## Fora do escopo

- **Saídas do batch no storage** continuam em `<jobId>/`. O jobId é um UUID aleatório e o acesso às
  saídas passa pela consulta do job, que já é por tenant.
- **Quem pode gravar no escopo global** é decisão da aplicação: o provedor devolve `""` para quem age como
  plataforma.
- **Auditoria:** continua por versão, que pertence a um escopo; não ganhou coluna própria.

## Consequências

- O standalone e as aplicações sem provedor não mudam de comportamento; a V3 só acrescenta a coluna.
- API Java: `RepositorioDeJobs.criarSeNovo/consultar` recebem o tenant; `RepositorioDeTemplates.Versao`
  ganhou `tenant`. Quebra binária para quem usava essas classes diretamente; entra na 0.2.0.
- Teste de regressão: `MultiTenantTest` cobre o subreport aninhado na thread do pool, o motor chamado
  pela aplicação e o worker do batch. Com o contexto por fill desligado, os três falham.
