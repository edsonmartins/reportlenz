# Change: multi-tenant-embarcado

## Why
O primeiro hospedeiro do starter (ADR-026) é um ERP multi-tenant. O registro de templates e o batch não
conhecem tenant: embarcado assim, um tenant veria e publicaria os templates do outro e consultaria os
lotes do outro. O ERP também quer distribuir modelos prontos que cada tenant usa e personaliza.

## What Changes
- **SPI `ProvedorDeTenant`** no starter; sem bean, tudo no escopo global `""` (comportamento atual).
- **Registro por tenant com escopo global:** codename único por tenant; leitura cai no global quando o
  tenant não tem o template; gravação só no próprio escopo (salvar sobre o global cria a cópia).
- **Batch por tenant:** job com tenant, `idempotencyKey` única por tenant, consulta isolada; o worker
  fixa o tenant do job.
- **Subreport no tenant do fill:** `FonteDeSubreports.fixar()` + contexto JasperReports por fill, porque
  os subreports preenchem em threads do pool do engine.
- **Migração V3 por banco** (SQLite refaz as tabelas; PostgreSQL troca as constraints).
- **Componente React:** prop `getHeaders` (ex.: `X-TENANT-ID`).

## Impact
- Affected specs: `multi-tenant` (nova capability)
- Affected code: `reportlenz-core` (FonteDeSubreports, ContextoJasperRestrito, PipelineDeRender,
  MotorReportLenz), `reportlenz-spring-boot-starter` (tenant/, RepositorioDeTemplates, RepositorioDeJobs,
  BatchController, ProcessadorDeLote, ResolvedorDeSubreports, TemplatesControlador, TratadorDeErros,
  MigracoesDoReportLenz, migrações V3), `jrxml-designer-react` (cliente da API, componentes).
- ADR: ADR-027.
- Retrocompatível em comportamento; API Java dos repositórios muda (0.2.0).
