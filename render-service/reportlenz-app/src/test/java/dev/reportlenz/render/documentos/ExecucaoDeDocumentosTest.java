package dev.reportlenz.render.documentos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import tools.jackson.databind.json.JsonMapper;

/** Execução de documento por tipo (ADR-028 §3, §6 e §7; bloco 3). */
@SpringBootTest
@AutoConfigureMockMvc
@Import(ExecucaoDeDocumentosTest.Config.class)
class ExecucaoDeDocumentosTest {

    record Item(String descricao, BigDecimal quantidade) {}

    record Pedido(@Obrigatorio String numero, LocalDate emissao, List<Item> itens, BigDecimal total) {}

    static final String TIPO = "teste.copia-pedido";
    static final String TIPO_SEM_MODELO = "teste.sem-modelo";

    /** O que a fonte recebeu em cada {@code montar}. */
    static final List<Map<String, Object>> RECEBIDOS = new CopyOnWriteArrayList<>();

    @TestConfiguration
    static class Config {

        @Bean
        FonteDeDocumento copiaDoPedido() {
            return new FonteDeDocumento() {
                @Override
                public TipoDeDocumento tipo() {
                    return TipoDeDocumento.de(TIPO).contrato(Pedido.class)
                            .parametro(Parametro.selecao("id", String.class).obrigatorio())
                            .parametro(Parametro.apresentacao("mostrarPrecos", Boolean.class).padrao(true))
                            .parametro(Parametro.apresentacao("observacao", String.class).tamanhoMaximo(50))
                            .build();
                }

                @Override
                public Object montar(ParametrosDoDocumento selecao) {
                    RECEBIDOS.add(selecao.comoMapa());
                    String id = selecao.exigir("id", String.class);
                    if (id.equals("OCULTO")) {
                        throw new DocumentoNaoEncontrado("pedido " + id);
                    }
                    if (id.equals("SEM_VALORES")) {
                        // Campos nulos do record (o pedido ainda sem preço): viram campo ausente (0.2.1).
                        return new Pedido(id, null, List.of(new Item("Arroz 5 kg", null)), null);
                    }
                    return new Pedido(id, LocalDate.of(2026, 11, 28),
                            List.of(new Item("Arroz 5 kg", new BigDecimal("2.000"))), new BigDecimal("10.50"));
                }
            };
        }

        @Bean
        FonteDeDocumento semModelo() {
            return new FonteDeDocumento() {
                @Override
                public TipoDeDocumento tipo() {
                    return TipoDeDocumento.de(TIPO_SEM_MODELO).contrato(Pedido.class).build();
                }

                @Override
                public Object montar(ParametrosDoDocumento selecao) {
                    return Map.of("numero", "1");
                }
            };
        }
    }

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RepositorioDeImpressoes impressoes;

    @Autowired
    private RepositorioDeVinculos vinculos;

    private final JsonMapper json = JsonMapper.builder().build();

    private static final String JRXML = """
            <?xml version="1.0" encoding="UTF-8"?>
            <jasperReport name="copia" pageWidth="595" pageHeight="842" columnWidth="555" \
            leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
            \t<parameter name="mostrarPrecos" class="java.lang.Boolean"/>
            \t<parameter name="observacao" class="java.lang.String"/>
            \t<field name="numero" class="java.lang.String"/>
            \t<field name="emissao" class="java.sql.Date"/>
            \t<field name="total" class="java.math.BigDecimal"/>
            \t<title height="60">
            \t\t<element kind="textField" x="0" y="0" width="555" height="15">
            \t\t\t<expression><![CDATA["Pedido " + $F{numero}]]></expression>
            \t\t</element>
            \t\t<element kind="textField" x="0" y="15" width="555" height="15" pattern="dd/MM/yyyy">
            \t\t\t<expression><![CDATA[$F{emissao}]]></expression>
            \t\t</element>
            \t\t<element kind="textField" x="0" y="30" width="555" height="15">
            \t\t\t<expression><![CDATA[Boolean.TRUE.equals($P{mostrarPrecos}) ? "Total " + $F{total} : "sem precos"]]></expression>
            \t\t</element>
            \t\t<element kind="textField" x="0" y="45" width="555" height="15">
            \t\t\t<expression><![CDATA[$P{observacao} == null ? "-" : "Obs " + $P{observacao}]]></expression>
            \t\t</element>
            \t</title>
            </jasperReport>
            """;

    private static final Map<String, Object> SCHEMA = Map.of(
            "$schema", "https://json-schema.org/draft/2020-12/schema", "type", "object", "required", List.of("numero"),
            "properties", Map.of(
                    "mostrarPrecos", Map.of("type", "boolean"),
                    "observacao", Map.of("type", "string"),
                    "numero", Map.of("type", "string"),
                    "emissao", Map.of("type", "string", "format", "date"),
                    "total", Map.of("type", "number")));

    private String codename;

    private static String unico(String prefixo) {
        return prefixo + "_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }

    @BeforeEach
    void publicarEVincular() throws Exception {
        RECEBIDOS.clear();
        codename = unico("copia");
        String corpo = mvc.perform(post("/templates/{c}/versoes", codename).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("jrxml", JRXML, "inputSchema", SCHEMA))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        int v = json.readTree(corpo).get("version").asInt();
        mvc.perform(post("/templates/{c}/versoes/{v}/publicar", codename, v)).andExpect(status().isOk());
        vincular(Map.of());
    }

    private void vincular(Map<String, Object> constantes) throws Exception {
        mvc.perform(put("/documentos/{t}/vinculos", TIPO).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("modelos", List.of(
                                Map.of("codename", codename, "padrao", true, "constantes", constantes))))))
                .andExpect(status().isOk());
    }

    private ResultActions executar(String tipo, Map<String, Object> corpo) throws Exception {
        return mvc.perform(post("/documentos/{t}/pdf", tipo).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(corpo)));
    }

    private String texto(Map<String, Object> parametros) throws Exception {
        byte[] pdf = executar(TIPO, Map.of("parametros", parametros))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            return new PDFTextStripper().getText(doc);
        }
    }

    // ------------------------------------------------------------- cenários

    @Test
    void executaOPadraoComDadosDaFonteEParametrosDeApresentacao() throws Exception {
        executar(TIPO, Map.of("parametros", Map.of("id", "P1")))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"))
                .andExpect(header().string("X-ReportLenz-Modelo", codename))
                .andExpect(header().string("X-ReportLenz-Versao", "1"));
        String t = texto(Map.of("id", "P1", "observacao", "entregar cedo"));
        assertThat(t).contains("Pedido P1").contains("28/11/2026").contains("Total 10.50").contains("Obs entregar cedo");
    }

    @Test
    void camposNulosDaFonteSaoAusentesNoPayload() throws Exception {
        // Sem 422: o total nulo virou campo ausente e o template o recebe como nulo.
        assertThat(texto(Map.of("id", "SEM_VALORES"))).contains("Pedido SEM_VALORES");
    }

    @Test
    void cenarioDoSpec_constanteFixaVencePorCimaDaTela() throws Exception {
        vincular(Map.of("mostrarPrecos", Map.of("valor", false, "fixa", true)));
        assertThat(texto(Map.of("id", "P1", "mostrarPrecos", true))).contains("sem precos").doesNotContain("Total");
    }

    @Test
    void constanteNaoFixaEhSobrescritaPeloCliente() throws Exception {
        vincular(Map.of("observacao", Map.of("valor", "da constante", "fixa", false)));
        assertThat(texto(Map.of("id", "P1"))).contains("Obs da constante");
        assertThat(texto(Map.of("id", "P1", "observacao", "do cliente"))).contains("Obs do cliente");
    }

    @Test
    void cenarioDoSpec_campoDeDadoEnviadoPeloClienteNaoChegaAoTemplate() throws Exception {
        executar(TIPO, Map.of("parametros", Map.of("id", "P1", "total", 0)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.codigo").value("PARAMETROS_INVALIDOS"))
                .andExpect(jsonPath("$.violacoes[0].parametro").value("total"));
        assertThat(RECEBIDOS).isEmpty();
    }

    @Test
    void cenarioDoSpec_obrigatorioAusente() throws Exception {
        executar(TIPO, Map.of("parametros", Map.of()))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.violacoes[0].parametro").value("id"))
                .andExpect(jsonPath("$.violacoes[0].mensagem").value("obrigatório"));
    }

    @Test
    void cenarioDoSpec_parametroDeSelecaoNaoVaiAoTemplate() throws Exception {
        texto(Map.of("id", "P1", "observacao", "x"));
        // A fonte recebe SÓ a seleção; a apresentação entra depois, como $P.
        assertThat(RECEBIDOS).singleElement().satisfies(m -> assertThat(m.keySet()).containsExactly("id"));
    }

    @Test
    void cenarioDoSpec_registroForaDoAlcanceResponde404() throws Exception {
        executar(TIPO, Map.of("parametros", Map.of("id", "OCULTO")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.codigo").value("DOCUMENTO_NAO_ENCONTRADO"));
    }

    @Test
    void modeloNaoVinculadoSemModeloEVinculoInvalido() throws Exception {
        executar(TIPO, Map.of("modelo", unico("outro"), "parametros", Map.of("id", "P1")))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.codigo").value("MODELO_NAO_VINCULADO"));
        // O banco de teste sobrevive entre rodadas: começa sem vínculo para o tipo.
        vinculos.substituir(TIPO_SEM_MODELO, List.of(), "t");
        executar(TIPO_SEM_MODELO, Map.of("parametros", Map.of()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.codigo").value("SEM_MODELO"));
        executar("nao.existe", Map.of())
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.codigo").value("TIPO_INEXISTENTE"));
        // Vínculo gravado com modelo que não serve (contrato mudou): 409 na execução.
        vinculos.substituir(TIPO_SEM_MODELO, List.of(new RepositorioDeVinculos.Vinculo("", TIPO_SEM_MODELO, codename, true, 0, Map.of())), "t");
        executar(TIPO_SEM_MODELO, Map.of("parametros", Map.of()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.codigo").value("VINCULO_INCOMPATIVEL"));
    }

    @Test
    void cenarioDoSpec_auditoriaGuardaSelecaoENaoOTextoDigitado() throws Exception {
        texto(Map.of("id", "P7", "observacao", "telefone do cliente 99999"));
        var ultima = impressoes.doTipo("", TIPO).get(0);
        assertThat(ultima.codename()).isEqualTo(codename);
        assertThat(ultima.versao()).isEqualTo(1);
        assertThat(ultima.selecaoJson()).isEqualTo("{\"id\":\"P7\"}");
        assertThat(ultima.apresentacaoNomesJson()).contains("observacao").doesNotContain("99999");
        assertThat(ultima.ator()).isNotBlank();
    }
}
