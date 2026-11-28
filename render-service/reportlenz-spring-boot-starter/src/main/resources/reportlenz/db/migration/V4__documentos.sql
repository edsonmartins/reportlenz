-- V4 (ADR-028): documentos por tipo. SQL portável SQLite/PostgreSQL.

-- Vínculo tipo de documento → modelo (codename do registro), por tenant ('' = global).
-- O tenant que tem vínculos próprios para um tipo encobre os globais por inteiro.
-- constantes: JSON {"<parametro>": {"valor": <json>, "fixa": true|false}}.
CREATE TABLE IF NOT EXISTS report_document_link (
    id         TEXT PRIMARY KEY,
    tenant_id  TEXT NOT NULL DEFAULT '',
    tipo       TEXT NOT NULL,
    codename   TEXT NOT NULL,
    padrao     INTEGER NOT NULL DEFAULT 0,      -- 1 = modelo padrão do tipo no escopo
    ordem      INTEGER NOT NULL,
    constantes TEXT NOT NULL DEFAULT '{}',
    criado_em  TEXT NOT NULL,
    criado_por TEXT,
    UNIQUE (tenant_id, tipo, codename)
);

-- Auditoria de execução (ADR-028 §7): parâmetros de SELEÇÃO com valor; de
-- apresentação, só os nomes (texto digitado pelo usuário não é guardado).
CREATE TABLE IF NOT EXISTS report_document_print (
    id                    TEXT PRIMARY KEY,
    tenant_id             TEXT NOT NULL DEFAULT '',
    tipo                  TEXT NOT NULL,
    codename              TEXT NOT NULL,
    version               INTEGER NOT NULL,
    actor                 TEXT,
    at                    TEXT NOT NULL,
    selecao               TEXT NOT NULL,          -- JSON {nome: valor}
    apresentacao_nomes    TEXT NOT NULL           -- JSON [nome, ...]
);
CREATE INDEX IF NOT EXISTS idx_report_document_print_tipo ON report_document_print (tenant_id, tipo, at);
