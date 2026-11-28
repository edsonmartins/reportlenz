-- V3 (ADR-027): escopo por tenant no registro de templates e no batch.
-- O codename e a idempotencyKey passam a ser únicos POR tenant; '' é o escopo
-- global (o standalone e os dados anteriores ficam todos nele).
--
-- SQLite não remove UNIQUE com ALTER TABLE: as duas tabelas são refeitas pelo
-- procedimento da documentação (cria a nova, copia, apaga a antiga, renomeia).
-- report_template_version referencia report_template pelo NOME, que volta a
-- existir no fim; as foreign keys do SQLite ficam desligadas (padrão do driver).

CREATE TABLE report_template_v3 (
    id        TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT '',
    codename  TEXT NOT NULL,
    criado_em TEXT NOT NULL,
    UNIQUE (tenant_id, codename)
);
INSERT INTO report_template_v3 (id, tenant_id, codename, criado_em)
    SELECT id, '', codename, criado_em FROM report_template;
DROP TABLE report_template;
ALTER TABLE report_template_v3 RENAME TO report_template;

CREATE TABLE render_job_v3 (
    id              TEXT PRIMARY KEY,
    tenant_id       TEXT NOT NULL DEFAULT '',
    idempotency_key TEXT NOT NULL,
    status          TEXT NOT NULL,
    total           INTEGER NOT NULL,
    concluidos      INTEGER NOT NULL DEFAULT 0,
    falhas          INTEGER NOT NULL DEFAULT 0,
    jrxml           TEXT NOT NULL,
    input_schema    TEXT,
    payloads        TEXT NOT NULL,
    criado_em       TEXT NOT NULL,
    atualizado_em   TEXT NOT NULL,
    UNIQUE (tenant_id, idempotency_key)
);
INSERT INTO render_job_v3 (id, tenant_id, idempotency_key, status, total, concluidos, falhas, jrxml, input_schema,
                           payloads, criado_em, atualizado_em)
    SELECT id, '', idempotency_key, status, total, concluidos, falhas, jrxml, input_schema,
           payloads, criado_em, atualizado_em FROM render_job;
DROP TABLE render_job;
ALTER TABLE render_job_v3 RENAME TO render_job;
CREATE INDEX IF NOT EXISTS idx_render_job_retencao ON render_job (status, atualizado_em);
