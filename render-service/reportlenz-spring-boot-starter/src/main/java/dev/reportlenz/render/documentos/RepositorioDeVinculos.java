package dev.reportlenz.render.documentos;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import dev.reportlenz.render.config.RecursoRegistro;
import dev.reportlenz.render.tenant.ProvedorDeTenant;
import dev.reportlenz.render.tenant.TenantDoReportLenz;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Vínculos tipo de documento → modelo (ADR-028 §2), por tenant com queda no
 * global (mesma regra do ADR-027): o tenant que tem vínculos próprios para um
 * tipo encobre os globais por inteiro.
 */
@Repository
@RecursoRegistro
@org.springframework.context.annotation.DependsOn(dev.reportlenz.render.config.MigracoesDoReportLenz.NOME)
public class RepositorioDeVinculos {

    /** Constante de um vínculo: {@code fixa} = imposta pelo servidor por cima da tela e do usuário. */
    public record Constante(Object valor, boolean fixa) {}

    public record Vinculo(String tenant, String tipo, String codename, boolean padrao, int ordem,
            Map<String, Constante> constantes) {

        public boolean global() {
            return ProvedorDeTenant.GLOBAL.equals(tenant);
        }
    }

    private final JdbcClient jdbc;
    private final TenantDoReportLenz tenants;
    private final JsonMapper json = JsonMapper.builder().build();

    public RepositorioDeVinculos(JdbcClient jdbc, TenantDoReportLenz tenants) {
        this.jdbc = jdbc;
        this.tenants = tenants;
    }

    /** Os vínculos que valem para o tenant: os dele; sem eles, os globais. Em ordem. */
    public List<Vinculo> visiveis(String tipo) {
        String tenant = tenants.atual();
        List<Vinculo> proprios = doEscopo(tenant, tipo);
        if (!proprios.isEmpty() || ProvedorDeTenant.GLOBAL.equals(tenant)) {
            return proprios;
        }
        return doEscopo(ProvedorDeTenant.GLOBAL, tipo);
    }

    /** Os vínculos do próprio escopo (sem queda no global). */
    public List<Vinculo> doEscopo(String tenant, String tipo) {
        return jdbc.sql("""
                        SELECT tenant_id, tipo, codename, padrao, ordem, constantes FROM report_document_link
                        WHERE tenant_id = :tenant AND tipo = :tipo ORDER BY ordem
                        """)
                .param("tenant", tenant).param("tipo", tipo)
                .query((rs, i) -> new Vinculo(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4) == 1,
                        rs.getInt(5), lerConstantes(rs.getString(6))))
                .list();
    }

    /** Todos os vínculos de todos os escopos (conferência no boot). */
    public List<Vinculo> todos() {
        return jdbc.sql("SELECT tenant_id, tipo, codename, padrao, ordem, constantes FROM report_document_link ORDER BY tenant_id, tipo, ordem")
                .query((rs, i) -> new Vinculo(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4) == 1,
                        rs.getInt(5), lerConstantes(rs.getString(6))))
                .list();
    }

    /** Os vínculos do escopo do tenant vinculados a um codename (reconferência no publish). */
    public List<Vinculo> doEscopoParaCodename(String tenant, String codename) {
        return jdbc.sql("""
                        SELECT tenant_id, tipo, codename, padrao, ordem, constantes FROM report_document_link
                        WHERE tenant_id = :tenant AND codename = :codename ORDER BY tipo
                        """)
                .param("tenant", tenant).param("codename", codename)
                .query((rs, i) -> new Vinculo(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4) == 1,
                        rs.getInt(5), lerConstantes(rs.getString(6))))
                .list();
    }

    /** Substitui os vínculos do tipo NO ESCOPO DO TENANT; lista vazia volta a valer o global. */
    @Transactional
    public void substituir(String tipo, List<Vinculo> vinculos, String ator) {
        String tenant = tenants.atual();
        jdbc.sql("DELETE FROM report_document_link WHERE tenant_id = :tenant AND tipo = :tipo")
                .param("tenant", tenant).param("tipo", tipo).update();
        String agora = Instant.now().toString();
        int ordem = 0;
        for (Vinculo v : vinculos) {
            jdbc.sql("""
                            INSERT INTO report_document_link (id, tenant_id, tipo, codename, padrao, ordem, constantes, criado_em, criado_por)
                            VALUES (:id, :tenant, :tipo, :codename, :padrao, :ordem, :constantes, :agora, :ator)
                            """)
                    .param("id", UUID.randomUUID().toString()).param("tenant", tenant).param("tipo", tipo)
                    .param("codename", v.codename()).param("padrao", v.padrao() ? 1 : 0).param("ordem", ordem++)
                    .param("constantes", escreverConstantes(v.constantes())).param("agora", agora).param("ator", ator)
                    .update();
        }
    }

    private String escreverConstantes(Map<String, Constante> constantes) {
        Map<String, Object> bruto = new LinkedHashMap<>();
        constantes.forEach((nome, c) -> bruto.put(nome, Map.of("valor", RepresentacaoDoTipo.valorJson(c.valor()), "fixa", c.fixa())));
        return json.writeValueAsString(bruto);
    }

    private Map<String, Constante> lerConstantes(String texto) {
        Map<String, Map<String, Object>> bruto = json.readValue(texto == null || texto.isBlank() ? "{}" : texto,
                new TypeReference<Map<String, Map<String, Object>>>() {});
        Map<String, Constante> constantes = new LinkedHashMap<>();
        bruto.forEach((nome, c) -> constantes.put(nome, new Constante(c.get("valor"), Boolean.TRUE.equals(c.get("fixa")))));
        return constantes;
    }
}
