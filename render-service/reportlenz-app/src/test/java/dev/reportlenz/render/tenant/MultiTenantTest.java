package dev.reportlenz.render.tenant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import dev.reportlenz.render.motor.MotorReportLenz;
import tools.jackson.databind.json.JsonMapper;

/**
 * Multi-tenant no registro embarcado (ADR-027, change multi-tenant-embarcado).
 * O provedor de teste lê o tenant do cabeçalho {@code X-TENANT-ID} (sem
 * cabeçalho = escopo global; {@code ausente} = {@link TenantAusente}) e, fora
 * de requisição, de {@link TenantPorCabecalho#FORA}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(MultiTenantTest.TenantPorCabecalho.class)
class MultiTenantTest {

    @TestConfiguration
    static class TenantPorCabecalho {

        static final ThreadLocal<String> FORA = new ThreadLocal<>();

        @Bean
        ProvedorDeTenant provedorDeTenantDoTeste() {
            return () -> {
                // Antes da requisição: o ServletTestExecutionListener põe um request
                // falso (sem cabeçalho) no thread do teste.
                String fora = FORA.get();
                if (fora != null) {
                    return fora;
                }
                if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes atributos) {
                    String cabecalho = atributos.getRequest().getHeader("X-TENANT-ID");
                    if ("ausente".equals(cabecalho)) {
                        throw new TenantAusente("requisição sem X-TENANT-ID");
                    }
                    return cabecalho == null ? ProvedorDeTenant.GLOBAL : cabecalho;
                }
                return ProvedorDeTenant.GLOBAL;
            };
        }
    }

    @Autowired
    private MockMvc mvc;

    @Autowired
    private MotorReportLenz motor;

    private final JsonMapper json = JsonMapper.builder().build();

    private static final Map<String, Object> SCHEMA = Map.of(
            "$schema", "https://json-schema.org/draft/2020-12/schema", "type", "object");

    private static String unico(String prefixo) {
        return prefixo + "_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }

    private static MockHttpServletRequestBuilder noTenant(MockHttpServletRequestBuilder pedido, String tenant) {
        return tenant == null ? pedido : pedido.header("X-TENANT-ID", tenant);
    }

    // ------------------------------------------------------------ templates

    /** Folha: imprime a marca do escopo que a resolveu. */
    private static String filho(String marca) {
        return """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="filho" pageWidth="555" pageHeight="842" columnWidth="555" \
                leftMargin="0" rightMargin="0" topMargin="0" bottomMargin="0">
                \t<field name="endereco" class="java.lang.String"/>
                \t<title height="14">
                \t\t<element kind="textField" x="0" y="0" width="555" height="12">
                \t\t\t<expression><![CDATA["marca %s"]]></expression>
                \t\t</element>
                \t</title>
                \t<detail>
                \t\t<band height="12">
                \t\t\t<element kind="textField" x="0" y="0" width="555" height="12">
                \t\t\t\t<expression><![CDATA["Entrega em " + $F{endereco}]]></expression>
                \t\t\t</element>
                \t\t</band>
                \t</detail>
                </jasperReport>
                """.formatted(marca);
    }

    /** Relatório com um subreport por grupo (uma linha por item de `campo`). */
    private static String comSubreport(String nome, String campo, String codenameDoFilho) {
        return """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="%s" pageWidth="555" pageHeight="842" columnWidth="555" \
                leftMargin="0" rightMargin="0" topMargin="0" bottomMargin="0">
                \t<field name="%s" class="java.util.List"/>
                \t<detail>
                \t\t<band height="40">
                \t\t\t<element kind="subreport" x="0" y="0" width="555" height="40">
                \t\t\t\t<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{%s})]]></dataSourceExpression>
                \t\t\t\t<expression><![CDATA["repo:%s"]]></expression>
                \t\t\t</element>
                \t\t</band>
                \t</detail>
                </jasperReport>
                """.formatted(nome, campo, campo, codenameDoFilho);
    }

    private static final Map<String, Object> PAYLOAD_ANINHADO = Map.of("grupos", List.of(
            Map.of("entregas", List.of(Map.of("endereco", "Rua A, 1")))));

    private int salvar(String tenant, String codename, String jrxml) throws Exception {
        String corpo = mvc.perform(noTenant(post("/templates/{c}/versoes", codename), tenant)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("jrxml", jrxml, "inputSchema", SCHEMA))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(corpo).get("version").asInt();
    }

    private void publicar(String tenant, String codename, String jrxml) throws Exception {
        int v = salvar(tenant, codename, jrxml);
        mvc.perform(noTenant(post("/templates/{c}/versoes/{v}/publicar", codename, v), tenant))
                .andExpect(status().isOk());
    }

    private static String texto(byte[] pdf) throws Exception {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            return new PDFTextStripper().getText(doc);
        }
    }

    private String textoDoPreview(String tenant, String jrxml, Map<String, Object> payload) throws Exception {
        String corpo = json.writeValueAsString(Map.of("jrxml", jrxml, "format", "pdf", "sampleData", payload));
        byte[] pdf = mvc.perform(noTenant(post("/render/preview"), tenant)
                        .contentType(MediaType.APPLICATION_JSON).content(corpo))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        return texto(pdf);
    }

    // --------------------------------------------------------------- registro

    @Test
    void tenantVeOModeloGlobalSoParaLeituraEPersonalizaComCopiaPropria() throws Exception {
        String codename = unico("modelo");
        publicar(null, codename, filho("G"));

        // O tenant enxerga o global…
        mvc.perform(get("/templates/{c}", codename).header("X-TENANT-ID", "acme"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].global").value(true));
        // …mas não publica nem depreca o global.
        mvc.perform(post("/templates/{c}/versoes/1/deprecar", codename).header("X-TENANT-ID", "acme"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.codigo").value("TEMPLATE_DE_OUTRO_ESCOPO"));

        // Salvar cria a cópia do tenant (versão 1 dele), que encobre o global para ele.
        assertThat(salvar("acme", codename, filho("ACME"))).isEqualTo(1);
        mvc.perform(get("/templates/{c}/versoes/1", codename).header("X-TENANT-ID", "acme"))
                .andExpect(jsonPath("$.global").value(false))
                .andExpect(jsonPath("$.status").value("draft"));
        // O global e os outros tenants não mudam.
        mvc.perform(get("/templates/{c}/versoes/1", codename))
                .andExpect(jsonPath("$.status").value("published"));
        mvc.perform(get("/templates/{c}/versoes/1", codename).header("X-TENANT-ID", "outra"))
                .andExpect(jsonPath("$.global").value(true));
    }

    @Test
    void templateDeUmTenantNaoExisteParaOutro() throws Exception {
        String codename = unico("privado");
        publicar("acme", codename, filho("ACME"));

        mvc.perform(get("/templates/{c}", codename).header("X-TENANT-ID", "outra"))
                .andExpect(status().isNotFound());
        mvc.perform(get("/templates/{c}", codename))
                .andExpect(status().isNotFound());
        // O mesmo codename é livre no outro tenant.
        assertThat(salvar("outra", codename, filho("OUTRA"))).isEqualTo(1);
    }

    @Test
    void requisicaoSemTenantResponde400() throws Exception {
        mvc.perform(get("/templates/{c}", "qualquer").header("X-TENANT-ID", "ausente"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.codigo").value("TENANT_AUSENTE"));
    }

    // ------------------------------------------------------------ subreports

    @Test
    void subreportResolveNoTenantDoFillInclusiveAninhadoEmThreadDoPool() throws Exception {
        String folha = unico("folha");
        String meio = unico("meio");
        publicar(null, folha, filho("G"));
        publicar("acme", folha, filho("ACME"));
        // O nível do meio é global e referencia a folha: ela é resolvida DENTRO do
        // fill do meio, numa thread do pool da JasperReports.
        publicar(null, meio, comSubreport("meio", "entregas", folha));
        String mestre = comSubreport("mestre", "grupos", meio);

        assertThat(textoDoPreview("acme", mestre, PAYLOAD_ANINHADO)).contains("marca ACME").doesNotContain("marca G");
        assertThat(textoDoPreview("outra", mestre, PAYLOAD_ANINHADO)).contains("marca G").doesNotContain("marca ACME");
        assertThat(textoDoPreview(null, mestre, PAYLOAD_ANINHADO)).contains("marca G");
    }

    @Test
    void motorDaAplicacaoResolveSubreportNoTenantDoChamador() throws Exception {
        String folha = unico("folha");
        String meio = unico("meio");
        publicar(null, folha, filho("G"));
        publicar("acme", folha, filho("ACME"));
        publicar(null, meio, comSubreport("meio", "entregas", folha));
        String mestre = comSubreport("mestre", "grupos", meio);

        TenantPorCabecalho.FORA.set("acme");
        try {
            assertThat(texto(motor.renderizarPdf(mestre, PAYLOAD_ANINHADO))).contains("marca ACME");
        } finally {
            TenantPorCabecalho.FORA.remove();
        }
        assertThat(texto(motor.renderizarPdf(mestre, PAYLOAD_ANINHADO))).contains("marca G");
    }

    // ------------------------------------------------------------------ batch

    private String submeter(String tenant, String codename, String chave) throws Exception {
        String corpo = json.writeValueAsString(Map.of(
                "templateCodename", codename, "idempotencyKey", chave, "payloads", List.of(PAYLOAD_ANINHADO)));
        String resposta = mvc.perform(noTenant(post("/render/batch"), tenant)
                        .contentType(MediaType.APPLICATION_JSON).content(corpo))
                .andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString();
        return json.readTree(resposta).get("jobId").asString();
    }

    private String aguardar(String tenant, String jobId) throws Exception {
        await().atMost(Duration.ofSeconds(30)).pollInterval(Duration.ofMillis(200)).untilAsserted(() ->
                mvc.perform(noTenant(get("/render/batch/" + jobId), tenant)).andExpect(jsonPath("$.status").value("done")));
        return mvc.perform(noTenant(get("/render/batch/" + jobId), tenant)).andReturn().getResponse().getContentAsString();
    }

    @Test
    void loteIsoladoPorTenantEComSubreportsDoTenantNoWorker() throws Exception {
        String folha = unico("folha");
        String meio = unico("meio");
        String mestre = unico("mestre");
        publicar(null, folha, filho("G"));
        publicar("acme", folha, filho("ACME"));
        publicar(null, meio, comSubreport("meio", "entregas", folha));
        publicar(null, mestre, comSubreport("mestre", "grupos", meio));

        String chave = "lote-" + UUID.randomUUID();
        String daAcme = submeter("acme", mestre, chave);
        String daOutra = submeter("outra", mestre, chave);
        // A mesma idempotencyKey em tenants diferentes são lotes diferentes.
        assertThat(daOutra).isNotEqualTo(daAcme);
        // Reenvio no mesmo tenant devolve o mesmo job.
        assertThat(submeter("acme", mestre, chave)).isEqualTo(daAcme);

        String estado = aguardar("acme", daAcme);
        aguardar("outra", daOutra);
        // O job de um tenant não existe para o outro.
        mvc.perform(get("/render/batch/" + daAcme).header("X-TENANT-ID", "outra")).andExpect(status().isNotFound());

        // O worker (sem requisição) resolveu a folha no tenant que submeteu o lote.
        Matcher m = Pattern.compile("\"([^\"]+\\.pdf)\"").matcher(estado);
        assertThat(m.find()).isTrue();
        assertThat(texto(Files.readAllBytes(Path.of(m.group(1))))).contains("marca ACME");
    }
}
