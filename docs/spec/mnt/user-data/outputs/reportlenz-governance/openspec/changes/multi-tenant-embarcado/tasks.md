# Tasks — multi-tenant-embarcado

## 1. Tenant no starter
- [x] 1.1 SPI `ProvedorDeTenant` (default global), `TenantAusente` (400), `TenantDoReportLenz` (fixação no worker)
- [x] 1.2 Registro por tenant: codename único por tenant, queda no global, gravação só no próprio escopo (403)
- [x] 1.3 Batch por tenant: job com tenant, idempotencyKey por tenant, consulta isolada, worker no tenant do job

## 2. Subreport no tenant do fill
- [x] 2.1 `FonteDeSubreports.fixar()` + `ContextoJasperRestrito.porFill/paraOFill` (contexto por fill)
- [x] 2.2 `ResolvedorDeSubreports` preso ao tenant do chamador; motor e pipeline usam o contexto do fill

## 3. Persistência
- [x] 3.1 V3 por banco (`migration-sqlite`, `migration-postgresql`); banco não suportado falha no boot
- [x] 3.2 Dados existentes vão para o escopo global (SQLite no `MigracoesTest`; PostgreSQL 16 com banco legado)

## 4. Componente React
- [x] 4.1 `getHeaders` no cliente, no `<ReportLenzDesigner>` e no `<ReportLenzPreview>`; README do pacote

## 5. Validação
- [x] 5.1 `MultiTenantTest` (registro, subreport aninhado na thread do pool, motor, batch); mutação sem
      contexto por fill reprova 3 cenários
- [x] 5.2 Suíte completa no SQLite e no PostgreSQL 16
