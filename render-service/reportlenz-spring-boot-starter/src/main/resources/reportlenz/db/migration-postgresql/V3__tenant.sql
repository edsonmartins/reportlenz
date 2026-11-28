-- V3 (ADR-027): escopo por tenant no registro de templates e no batch.
-- O codename e a idempotencyKey passam a ser únicos POR tenant; '' é o escopo
-- global (o standalone e os dados anteriores ficam todos nele).
-- As UNIQUE inline do V1 têm o nome padrão do PostgreSQL (<tabela>_<coluna>_key).

ALTER TABLE report_template ADD COLUMN tenant_id TEXT NOT NULL DEFAULT '';
ALTER TABLE report_template DROP CONSTRAINT IF EXISTS report_template_codename_key;
ALTER TABLE report_template ADD CONSTRAINT report_template_tenant_codename_key UNIQUE (tenant_id, codename);

ALTER TABLE render_job ADD COLUMN tenant_id TEXT NOT NULL DEFAULT '';
ALTER TABLE render_job DROP CONSTRAINT IF EXISTS render_job_idempotency_key_key;
ALTER TABLE render_job ADD CONSTRAINT render_job_tenant_idempotency_key_key UNIQUE (tenant_id, idempotency_key);
