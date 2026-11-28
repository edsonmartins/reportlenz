package dev.reportlenz.render.documentos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.hamcrest.Matchers;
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

import dev.reportlenz.render.tenant.ProvedorDeTenant;
import tools.jackson.databind.json.JsonMapper;

/** Vínculo tipo → modelos e compatibilidade (ADR-028 §2, bloco 2). */
@SpringBootTest
@AutoConfigureMockMvc
@Import(VinculosDeDocumentosTest.Config.class)
class VinculosDeDocumentosTest {

    record Cliente(String nome) {}

    record Pedido(@Obrigatorio String numero, Cliente cliente, BigDecimal total) {}

    enum Via { CLIENTE, VENDEDOR }

    static final String TIPO = "teste.pedido";

    @TestConfiguration
    static class Config {

        @Bean
        ProvedorDeTenant provedorPorCabecalho() {
            return () -> RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes a
                    && a.getRequest().getHeader("X-TENANT-ID") != null
                    ? a.getRequest().getHeader("X-TENANT-ID")
                    : ProvedorDeTenant.GLOBAL;
        }

        @Bean
        FonteDeDocumento fonteDoPedido() {
            return new FonteDeDocumento() {
                @Override
                public TipoDeDocumento tipo() {
                    return TipoDeDocumento.de(TIPO).contrato(Pedido.class)
                            .parametro(Parametro.selecao("id", String.class).obrigatorio())
                            .parametro(Parametro.apresentacao("mostrarPrecos", Boolean.class).padrao(true))
                            .parametro(Parametro.apresentacao("via", Via.class))
                            .build();
                }

                @Override
                public Map<String, Object> montar(ParametrosDoDocumento selecao) {
                    return Map.of("numero", "1");
                }
            };
        }
    }

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RepositorioDeVinculos repositorio;

    @Autowired
    private VinculosDeDocumentos servico;

    private final JsonMapper json = JsonMapper.builder().build();

    private static String unico(String prefixo) {
        return prefixo + "_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }

    private static MockHttpServletRequestBuilder no(MockHttpServletRequestBuilder pedido, String tenant) {
        return tenant == null ? pedido : pedido.header("X-TENANT-ID", tenant);
    }

    /** Template com campos e parâmetros dados; o inputSchema vai como o designer o geraria. */
    private static String jrxml(String nome, Map<String, String> campos, Map<String, String> parametros) {
        StringBuilder sb = new StringBuilder("""
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="%s" pageWidth="595" pageHeight="842" columnWidth="555" \
                leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
                """.formatted(nome));
        parametros.forEach((n, c) -> sb.append("\t<parameter name=\"").append(n).append("\" class=\"").append(c).append("\"/>\n"));
        campos.forEach((n, c) -> sb.append("\t<field name=\"").append(n).append("\" class=\"").append(c).append("\"/>\n"));
        sb.append("""
                \t<title height="20">
                \t\t<element kind="staticText" x="0" y="0" width="200" height="20"><text><![CDATA[Pedido]]></text></element>
                \t</title>
                </jasperReport>
                """);
        return sb.toString();
    }

    private void publicar(String tenant, String codename, String jrxml, Map<String, Object> schema) throws Exception {
        String corpo = mvc.perform(no(post("/templates/{c}/versoes", codename), tenant).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("jrxml", jrxml, "inputSchema", schema))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        int v = json.readTree(corpo).get("version").asInt();
        mvc.perform(no(post("/templates/{c}/versoes/{v}/publicar", codename, v), tenant)).andExpect(status().isOk());
    }

    private static Map<String, Object> schema(Map<String, Object> propriedades, List<String> exigidos) {
        return Map.of("$schema", "https://json-schema.org/draft/2020-12/schema", "type", "object",
                "required", exigidos, "properties", propriedades);
    }

    private static final Map<String, Object> SCHEMA_COMPATIVEL = schema(Map.of(
            "mostrarPrecos", Map.of("type", "boolean"),
            "numero", Map.of("type", "string"),
            "cliente", Map.of("type", "object", "properties", Map.of("nome", Map.of("type", "string"))),
            "total", Map.of("type", "number")), List.of("numero"));

    private String publicarCompativel(String tenant) throws Exception {
        String codename = unico("pedido");
        publicar(tenant, codename, jrxml("pedido",
                        Map.of("numero", "java.lang.String", "cliente.nome", "java.lang.String", "total", "java.math.BigDecimal"),
                        Map.of("mostrarPrecos", "java.lang.Boolean")),
                SCHEMA_COMPATIVEL);
        return codename;
    }

    private String vincular(String tenant, Object modelos, int statusEsperado) throws Exception {
        return mvc.perform(no(put("/documentos/{t}/vinculos", TIPO), tenant).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("modelos", modelos))))
                .andExpect(status().is(statusEsperado)).andReturn().getResponse().getContentAsString();
    }

    private static Map<String, Object> modelo(String codename, boolean padrao) {
        return Map.of("codename", codename, "padrao", padrao);
    }

    // ------------------------------------------------------------- cenários

    @Test
    void vinculoCompativelComConstantes() throws Exception {
        String codename = publicarCompativel(null);
        vincular(null, List.of(Map.of("codename", codename, "padrao", true,
                "constantes", Map.of("mostrarPrecos", Map.of("valor", false, "fixa", true),
                        "via", Map.of("valor", "CLIENTE", "fixa", false)))), 200);

        mvc.perform(get("/documentos/{t}", TIPO))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.codigo").value(TIPO))
                .andExpect(jsonPath("$.modelos[0].codename").value(codename))
                .andExpect(jsonPath("$.modelos[0].padrao").value(true))
                .andExpect(jsonPath("$.modelos[0].global").value(true))
                .andExpect(jsonPath("$.modelos[0].versao").value(1))
                .andExpect(jsonPath("$.modelos[0].valido").value(true))
                .andExpect(jsonPath("$.modelos[0].constantes[0].parametro").value("mostrarPrecos"))
                .andExpect(jsonPath("$.modelos[0].constantes[0].valor").value(false))
                .andExpect(jsonPath("$.modelos[0].constantes[0].fixa").value(true))
                .andExpect(jsonPath("$.modelos[0].constantes[1].valor").value("CLIENTE"));
    }

    @Test
    void cenarioDoSpec_modeloIncompativelListaOsProblemas() throws Exception {
        String codename = unico("incompativel");
        publicar(null, codename, jrxml("incompativel",
                        Map.of("numero", "java.lang.Integer", "desconto", "java.math.BigDecimal"),
                        Map.of("logo", "java.lang.String")),
                schema(Map.of("logo", Map.of("type", "string"), "numero", Map.of("type", "integer"),
                        "desconto", Map.of("type", "number")), List.of("numero")));

        String corpo = vincular(null, List.of(modelo(codename, true)), 422);
        assertThat(corpo).contains("VINCULOS_INVALIDOS")
                .contains("$P{logo} não é parâmetro de apresentação")
                .contains("campo \\\"desconto\\\" não existe no contrato")
                .contains("campo \\\"numero\\\": o modelo espera integer e o contrato tem string");
    }

    @Test
    void regrasDoPedidoDeVinculo() throws Exception {
        String a = publicarCompativel(null);
        String b = publicarCompativel(null);
        assertThat(vincular(null, List.of(modelo(a, false), modelo(b, false)), 422)).contains("exatamente um modelo padrão");
        assertThat(vincular(null, List.of(modelo(a, true), modelo(b, true)), 422)).contains("exatamente um modelo padrão");
        assertThat(vincular(null, List.of(modelo(a, true), modelo(a, false)), 422)).contains("modelo repetido");
        assertThat(vincular(null, List.of(modelo(unico("nao_publicado"), true)), 422)).contains("não tem versão publicada");
        assertThat(vincular(null, List.of(Map.of("codename", a, "padrao", true,
                "constantes", Map.of("inexistente", Map.of("valor", 1, "fixa", true)))), 422)).contains("parâmetro desconhecido");
        assertThat(vincular(null, List.of(Map.of("codename", a, "padrao", true,
                "constantes", Map.of("via", Map.of("valor", "BALCAO", "fixa", true)))), 422)).contains("constante \\\"via\\\"");
        mvc.perform(put("/documentos/nao.existe/vinculos").contentType(MediaType.APPLICATION_JSON).content("{\"modelos\":[]}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void cenarioDoSpec_vinculoDoTenantSobreOGlobal() throws Exception {
        String global = publicarCompativel(null);
        String daAcme = publicarCompativel("acme");
        vincular(null, List.of(modelo(global, true)), 200);

        // Sem vínculos próprios, o tenant vê os globais.
        mvc.perform(get("/documentos/{t}", TIPO).header("X-TENANT-ID", "acme"))
                .andExpect(jsonPath("$.modelos[0].codename").value(global))
                .andExpect(jsonPath("$.modelos[0].global").value(true));
        // Com vínculos próprios, só os dele (o modelo global continua usável se ele o listar).
        vincular("acme", List.of(modelo(daAcme, true), modelo(global, false)), 200);
        mvc.perform(get("/documentos/{t}", TIPO).header("X-TENANT-ID", "acme"))
                .andExpect(jsonPath("$.modelos.length()").value(2))
                .andExpect(jsonPath("$.modelos[0].codename").value(daAcme))
                .andExpect(jsonPath("$.modelos[0].global").value(false));
        mvc.perform(get("/documentos/{t}", TIPO).header("X-TENANT-ID", "outra"))
                .andExpect(jsonPath("$.modelos.length()").value(1))
                .andExpect(jsonPath("$.modelos[0].codename").value(global));
        // O modelo do tenant não existe para outro tenant.
        assertThat(vincular("outra", List.of(modelo(daAcme, true)), 422)).contains("não tem versão publicada");
        // Lista vazia: volta a valer o global.
        vincular("acme", List.of(), 200);
        mvc.perform(get("/documentos/{t}", TIPO).header("X-TENANT-ID", "acme"))
                .andExpect(jsonPath("$.modelos[0].codename").value(global));
    }

    @Test
    void publicarVersaoIncompativelDeModeloVinculadoEhBloqueado() throws Exception {
        String codename = publicarCompativel(null);
        vincular(null, List.of(modelo(codename, true)), 200);

        String v2 = jrxml("pedido", Map.of("numero", "java.lang.String", "frete", "java.math.BigDecimal"), Map.of());
        String corpo = mvc.perform(post("/templates/{c}/versoes", codename).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("jrxml", v2, "inputSchema", schema(Map.of(
                                "numero", Map.of("type", "string"), "frete", Map.of("type", "number")), List.of("numero"))))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        int versao = json.readTree(corpo).get("version").asInt();
        mvc.perform(post("/templates/{c}/versoes/{v}/publicar", codename, versao))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.codigo").value("VINCULO_INCOMPATIVEL"))
                .andExpect(jsonPath("$.problemas[0]").value(Matchers.containsString("frete")));
        // A published anterior continua valendo.
        mvc.perform(get("/documentos/{t}", TIPO)).andExpect(jsonPath("$.modelos[0].versao").value(1));
    }

    @Test
    void cenarioDoSpec_contratoMudouDepoisDoVinculo() throws Exception {
        // Simula o vínculo gravado antes de o contrato mudar: direto no repositório, sem a conferência.
        String codename = unico("antigo");
        publicar(null, codename, jrxml("antigo", Map.of("numero", "java.lang.String", "peso", "java.math.BigDecimal"), Map.of()),
                schema(Map.of("numero", Map.of("type", "string"), "peso", Map.of("type", "number")), List.of("numero")));
        repositorio.substituir(TIPO, List.of(new RepositorioDeVinculos.Vinculo("", TIPO, codename, true, 0, Map.of())), "teste");

        mvc.perform(get("/documentos/{t}", TIPO))
                .andExpect(jsonPath("$.modelos[0].valido").value(false))
                .andExpect(jsonPath("$.modelos[0].problemas[0]").value(Matchers.containsString("peso")));
        // A conferência do boot só registra no log; não falha.
        servico.conferirNoBoot();
    }
}
