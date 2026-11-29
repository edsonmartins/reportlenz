package com.empresa.pedidos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import tools.jackson.databind.json.JsonMapper;

/**
 * Documento por tipo numa aplicação hospedeira real (ADR-028, tarefa 6.2): a
 * aplicação registra o tipo, publica e vincula o modelo, e a tela imprime só
 * com o id. Modo "aplicacao": a aplicação autentica e concede os papéis.
 */
@SpringBootTest(properties = "reportlenz.seguranca.modo=aplicacao")
@AutoConfigureMockMvc
@ActiveProfiles("com-seguranca-propria")
class DocumentoPorTipoTest {

    @Autowired
    MockMvc mvc;

    private final JsonMapper json = JsonMapper.builder().build();

    private String enviar(String url, Object corpo) throws Exception {
        return mvc.perform(post(url).with(httpBasic("operador", "senha-de-teste"))
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(corpo)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    @Test
    void imprimeOComprovanteSoComOId() throws Exception {
        String jrxml;
        try (InputStream in = getClass().getResourceAsStream("/relatorios/comprovante.jrxml")) {
            jrxml = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
        String codename = "comprovante_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Map<String, Object> schema = Map.of("$schema", "https://json-schema.org/draft/2020-12/schema", "type", "object",
                "properties", Map.of("numero", Map.of("type", "string"), "cliente", Map.of("type", "string"),
                        "valor", Map.of("type", "number")));
        int versao = json.readTree(enviar("/reportlenz/templates/" + codename + "/versoes",
                Map.of("jrxml", jrxml, "inputSchema", schema))).get("version").asInt();
        enviar("/reportlenz/templates/" + codename + "/versoes/" + versao + "/publicar", Map.of());

        // O tipo aparece para o designer ("Novo modelo para…").
        mvc.perform(get("/reportlenz/documentos/tipos").with(httpBasic("operador", "senha-de-teste")))
                .andExpect(jsonPath("$[?(@.codigo == 'pedidos.comprovante')].descricao").value("Comprovante do pedido"));

        mvc.perform(put("/reportlenz/documentos/pedidos.comprovante/vinculos").with(httpBasic("operador", "senha-de-teste"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("modelos", List.of(Map.of("codename", codename, "padrao", true))))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.modelos[0].valido").value(true));

        byte[] pdf = mvc.perform(post("/reportlenz/documentos/pedidos.comprovante/pdf").with(httpBasic("operador", "senha-de-teste"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"parametros\":{\"id\":1}}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            assertThat(new PDFTextStripper().getText(doc)).contains("Pedido nº 1").contains("Padaria São João");
        }

        // Pedido que não existe: 404 sem detalhe.
        mvc.perform(post("/reportlenz/documentos/pedidos.comprovante/pdf").with(httpBasic("operador", "senha-de-teste"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"parametros\":{\"id\":999}}"))
                .andExpect(status().isNotFound());
        // Sem o papel de impressor: 403.
        mvc.perform(post("/reportlenz/documentos/pedidos.comprovante/pdf").with(httpBasic("visitante", "senha-de-teste"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"parametros\":{\"id\":1}}"))
                .andExpect(status().isForbidden());
    }
}
