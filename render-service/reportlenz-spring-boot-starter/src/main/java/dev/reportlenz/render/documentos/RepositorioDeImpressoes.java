package dev.reportlenz.render.documentos;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import dev.reportlenz.render.config.RecursoRegistro;
import tools.jackson.databind.json.JsonMapper;

/**
 * Auditoria de execução (ADR-028 §7): parâmetros de seleção com valor (para
 * reproduzir a impressão); de apresentação, só os nomes — texto digitado pelo
 * usuário não é guardado (LGPD).
 */
@Repository
@RecursoRegistro
@org.springframework.context.annotation.DependsOn(dev.reportlenz.render.config.MigracoesDoReportLenz.NOME)
public class RepositorioDeImpressoes {

    public record Impressao(String tenant, String tipo, String codename, int versao, String ator, String em,
            String selecaoJson, String apresentacaoNomesJson) {}

    private final JdbcClient jdbc;
    private final JsonMapper json = JsonMapper.builder().build();

    public RepositorioDeImpressoes(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void registrar(String tenant, String tipo, String codename, int versao, String ator,
            Map<String, Object> selecao, List<String> nomesDeApresentacao) {
        jdbc.sql("""
                        INSERT INTO report_document_print (id, tenant_id, tipo, codename, version, actor, at, selecao, apresentacao_nomes)
                        VALUES (:id, :tenant, :tipo, :codename, :versao, :ator, :em, :selecao, :nomes)
                        """)
                .param("id", UUID.randomUUID().toString()).param("tenant", tenant).param("tipo", tipo)
                .param("codename", codename).param("versao", versao).param("ator", ator)
                .param("em", Instant.now().toString())
                .param("selecao", json.writeValueAsString(selecao))
                .param("nomes", json.writeValueAsString(nomesDeApresentacao))
                .update();
    }

    /** As execuções de um tipo no tenant, da mais recente para a mais antiga. */
    public List<Impressao> doTipo(String tenant, String tipo) {
        return jdbc.sql("""
                        SELECT tenant_id, tipo, codename, version, actor, at, selecao, apresentacao_nomes
                        FROM report_document_print WHERE tenant_id = :tenant AND tipo = :tipo ORDER BY at DESC, id
                        """)
                .param("tenant", tenant).param("tipo", tipo)
                .query((rs, i) -> new Impressao(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4),
                        rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8)))
                .list();
    }
}
