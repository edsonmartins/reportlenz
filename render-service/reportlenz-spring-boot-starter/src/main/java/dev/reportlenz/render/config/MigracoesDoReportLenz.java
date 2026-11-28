package dev.reportlenz.render.config;

import javax.sql.DataSource;

import org.flywaydb.core.Flyway;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Migrações do ReportLenz numa instância Flyway PRÓPRIA (ADR-026 §3): tabela
 * de histórico {@code reportlenz_schema_history} e scripts em
 * {@code classpath:reportlenz/db/migration} — o Flyway da aplicação
 * hospedeira (V1, V2… em {@code flyway_schema_history}) não é tocado.
 *
 * Baseline 0: bancos que já tinham as tabelas (render-service antes do
 * ADR-026, histórico na tabela padrão) recebem o V1/V2, que são idempotentes
 * (IF NOT EXISTS).
 *
 * A partir do V3 (ADR-027) há scripts por banco, em
 * {@code reportlenz/db/migration-sqlite} e {@code reportlenz/db/migration-postgresql}:
 * o SQLite não remove UNIQUE com ALTER TABLE. Outro banco falha no boot com a
 * lista dos suportados.
 *
 * ORDEM: roda como SmartLifecycle na fase mais baixa — DEPOIS de todos os
 * beans (inclusive o Flyway da aplicação, que espera encontrar a base vazia
 * na primeira execução; nossas tabelas antes dele o fariam recusar a
 * migração) e ANTES do worker do batch, da purga e do servidor web.
 */
@Component(MigracoesDoReportLenz.NOME)
@org.springframework.boot.autoconfigure.condition.ConditionalOnExpression("${reportlenz.registro.habilitado:true} or ${reportlenz.batch.habilitado:true}")
public class MigracoesDoReportLenz implements SmartLifecycle {

    public static final String NOME = "migracoesDoReportLenz";

    private static final Logger log = LoggerFactory.getLogger(MigracoesDoReportLenz.class);

    private final DataSource dataSource;
    private final String tabela;

    public MigracoesDoReportLenz(DataSource dataSource,
            @Value("${reportlenz.migracoes.tabela:reportlenz_schema_history}") String tabela) {
        this.dataSource = dataSource;
        this.tabela = tabela;
    }

    private volatile boolean migrado;

    @Override
    public void start() {
        if (!migrado) {
            migrar();
            migrado = true;
        }
    }

    @Override
    public void stop() {
        // nada a desfazer
    }

    @Override
    public boolean isRunning() {
        return migrado;
    }

    @Override
    public int getPhase() {
        return Integer.MIN_VALUE;
    }

    /** Pasta dos scripts específicos do banco (ADR-027). */
    String banco() {
        String produto;
        try (var conexao = dataSource.getConnection()) {
            produto = conexao.getMetaData().getDatabaseProductName();
        } catch (java.sql.SQLException e) {
            throw new IllegalStateException("[MIGRACOES] não foi possível identificar o banco do ReportLenz", e);
        }
        String nome = produto == null ? "" : produto.toLowerCase(java.util.Locale.ROOT);
        if (nome.contains("sqlite")) {
            return "sqlite";
        }
        if (nome.contains("postgresql")) {
            return "postgresql";
        }
        throw new IllegalStateException("[MIGRACOES] banco \"" + produto
                + "\" não é suportado pelo registro do ReportLenz (suportados: SQLite e PostgreSQL)");
    }

    /** @return quantas migrações foram aplicadas */
    public int migrar() {
        var resultado = Flyway.configure()
                .dataSource(dataSource)
                .table(tabela)
                .locations("classpath:reportlenz/db/migration", "classpath:reportlenz/db/migration-" + banco())
                .baselineOnMigrate(true)
                .baselineVersion("0")
                .load()
                .migrate();
        log.info("[MIGRACOES] ReportLenz em {}: {} migração(ões) aplicada(s), versão {}", tabela,
                resultado.migrationsExecuted, resultado.targetSchemaVersion);
        return resultado.migrationsExecuted;
    }
}
