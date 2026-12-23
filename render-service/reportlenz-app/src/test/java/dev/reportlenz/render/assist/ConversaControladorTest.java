package dev.reportlenz.render.assist;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.reportlenz.render.seguranca.ConfiguracaoDeSeguranca;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

/**
 * `POST /assist/conversa` (ADR-029; cenários de copiloto-no-editor/specs/ai-assist), com a segurança
 * ligada: SSE com texto, ferramentas e fim; teto de iterações sem chamar o provedor; ferramenta fora da
 * lista; papel designer; falha do provedor antes do stream; anti-Pull nos argumentos; limite por turno.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "reportlenz.seguranca.habilitada=true",
        "reportlenz.seguranca.issuer=http://127.0.0.1:1/realms/teste",
        "reportlenz.assist.limite-por-minuto=2"})
@org.springframework.context.annotation.Import(dev.reportlenz.render.seguranca.DecodificadorDeTeste.class)
class ConversaControladorTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private JwtDecoder decoder;

    @MockitoBean
    private ClienteDeInferencia cliente;

    private final JsonMapper json = JsonMapper.builder().build();

    /**
     * Uma permissão por requisição que já voltou do MockMvc. O provedor falso só começa a responder
     * depois disso: a MockHttpServletResponse não é thread-safe, e a thread da requisição ainda grava
     * headers (HeaderWriterFilter) ao desmontar os filtros enquanto a thread virtual escreveria o
     * stream. Na vida real o provedor demora mais que esse retorno, e o Tomcat ignora header depois
     * do commit.
     */
    private static Semaphore devolvidas = new Semaphore(0);

    @BeforeEach
    void preparar() {
        devolvidas = new Semaphore(0);
        token("designer", ConfiguracaoDeSeguranca.DESIGNER);
        token("leitor", "outro-papel");
        when(cliente.config()).thenReturn(new ConfiguracaoDoAssistente(null, "k", "modelo-teste", null, null));
    }

    private void token(String nome, String papel) {
        // Ator único por teste: os baldes do limite (Redis, janela de 1 min) não vazam entre testes.
        Jwt jwt = Jwt.withTokenValue("t-" + nome).header("alg", "RS256").subject(nome)
                .claim("preferred_username", nome + "-" + System.nanoTime())
                .claim("realm_access", Map.of("roles", List.of(papel)))
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(300)).build();
        doReturn(jwt).when(decoder).decode(nome);
    }

    private ResultActions pedir(String token, Object corpo) throws Exception {
        ResultActions acoes = mvc.perform(post("/assist/conversa").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).accept(MediaType.TEXT_EVENT_STREAM, MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(corpo)));
        devolvidas.release();
        return acoes;
    }

    /** Espera o stream terminar e devolve o corpo SSE. */
    private String stream(ResultActions acoes) throws Exception {
        MvcResult r = acoes.andExpect(request().asyncStarted()).andReturn();
        r.getAsyncResult(10_000);
        return r.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    }

    private static Map<String, Object> usuario(String texto) {
        return Map.of("papel", "usuario", "texto", texto);
    }

    private static Map<String, Object> corpo(List<Map<String, Object>> mensagens, String... ferramentas) {
        return Map.of(
                "mensagens", mensagens,
                "contexto", "BANDAS: title h=40",
                "catalogo", "CATÁLOGO v1",
                "versaoDoCatalogo", "v1",
                "ferramentas", Stream.of(ferramentas)
                        .map(n -> Map.of("nome", n, "descricao", "d", "parametros", Map.of("type", "object"))).toList());
    }

    private static Stream<String> respostaComFerramenta(String argumentos) {
        Stream<String> espera = Stream.of(": aguardando").peek(l -> aguardarDevolucao());
        return Stream.concat(espera, Stream.of(
                "data: {\"choices\":[{\"delta\":{\"content\":\"Inserindo o título.\"}}]}",
                "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"c1\",\"function\":"
                        + "{\"name\":\"inserir_elemento\",\"arguments\":" + json(argumentos) + "}}]}}]}",
                "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"tool_calls\"}],"
                        + "\"usage\":{\"prompt_tokens\":900,\"completion_tokens\":40}}",
                "data: [DONE]"));
    }

    private static void aguardarDevolucao() {
        try {
            if (!devolvidas.tryAcquire(5, TimeUnit.SECONDS)) {
                throw new IllegalStateException("a requisição não voltou do MockMvc em 5s");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    private static String json(String texto) {
        return JsonMapper.builder().build().writeValueAsString(texto);
    }

    @Test
    void cenario_modeloPedeFerramentas_streamComTextoFerramentaEFim() throws Exception {
        doReturn(respostaComFerramenta("{\"kind\":\"staticText\",\"banda\":\"title\"}"))
                .when(cliente).conversar(anyList(), anyList());
        String sse = stream(pedir("designer", corpo(List.of(usuario("põe um título")), "inserir_elemento")));
        assertThat(sse).contains("event:texto").contains("Inserindo o título.");
        assertThat(sse).contains("event:ferramenta").contains("\"nome\":\"inserir_elemento\"").contains("\"id\":\"c1\"");
        assertThat(sse).contains("event:fim").contains("\"motivo\":\"ferramentas\"")
                .contains("\"entrada\":900").contains("\"iteracao\":1");
        assertThat(sse.indexOf("event:texto")).isLessThan(sse.indexOf("event:ferramenta"));
        assertThat(sse.indexOf("event:ferramenta")).isLessThan(sse.indexOf("event:fim"));
    }

    @Test
    void cenario_tetoDeIteracoes_fimLimiteSemChamarOProvedor() throws Exception {
        List<Map<String, Object>> ms = new ArrayList<>(List.of(usuario("monta a fatura")));
        for (int i = 0; i < 8; i++) {
            ms.add(Map.of("papel", "assistente", "texto", "",
                    "chamadas", List.of(Map.of("id", "c" + i, "nome", "inserir_elemento", "argumentos", "{}"))));
            ms.add(Map.of("papel", "ferramenta", "idDaChamada", "c" + i, "resultado", "{\"ok\":true}"));
        }
        String sse = stream(pedir("designer", corpo(ms, "inserir_elemento")));
        assertThat(sse).contains("event:fim").contains("\"motivo\":\"limite\"");
        verify(cliente, never()).conversar(anyList(), anyList());
    }

    @Test
    void cenario_ferramentaForaDaLista_400SemChamarOProvedor() throws Exception {
        pedir("designer", corpo(List.of(usuario("oi")), "executar_sql"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.codigo").value("IA_REQUISICAO_INVALIDA"));
        verify(cliente, never()).conversar(anyList(), anyList());
    }

    @Test
    void cenario_semPapelDesigner_403() throws Exception {
        pedir("leitor", corpo(List.of(usuario("oi")))).andExpect(status().isForbidden());
        verify(cliente, never()).conversar(anyList(), anyList());
    }

    @Test
    void provedorForaAntesDoStream_503JsonEModeloSemFerramentas_422() throws Exception {
        when(cliente.conversar(anyList(), anyList())).thenThrow(new ErroDoAssistente.IaIndisponivel("fora do ar"));
        pedir("designer", corpo(List.of(usuario("oi"))))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.codigo").value("IA_INDISPONIVEL"));
        token("designer2", ConfiguracaoDeSeguranca.DESIGNER);
        org.mockito.Mockito.doThrow(new ErroDoAssistente.ModeloSemFerramentas("sem tools"))
                .when(cliente).conversar(anyList(), anyList());
        pedir("designer2", corpo(List.of(usuario("oi"))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.codigo").value("IA_MODELO_SEM_FERRAMENTAS"));
    }

    @Test
    void pullNosArgumentosDaFerramenta_eventoDeErroSemAFerramenta() throws Exception {
        doReturn(respostaComFerramenta("{\"kind\":\"textField\",\"queryString\":\"SELECT * FROM clientes\"}"))
                .when(cliente).conversar(anyList(), anyList());
        String sse = stream(pedir("designer", corpo(List.of(usuario("lista os clientes")), "inserir_elemento")));
        assertThat(sse).contains("event:erro").contains("CONTRACT_PULL_FORBIDDEN");
        assertThat(sse).doesNotContain("event:ferramenta");
    }

    @Test
    void limitePorTurno_continuacaoDoTurnoNaoConsomeDoLimiteDeTurnos() throws Exception {
        if (Instant.now().getEpochSecond() % 60 > 50) {
            Thread.sleep(11_000); // janela fixa de 1 min: não cruzar a virada no meio do teste
        }
        doReturn(respostaComFerramenta("{}"), respostaComFerramenta("{}"), respostaComFerramenta("{}"),
                respostaComFerramenta("{}")).when(cliente).conversar(anyList(), anyList());
        token("limitado", ConfiguracaoDeSeguranca.DESIGNER);
        List<Map<String, Object>> continuacao = List.of(usuario("a"),
                Map.of("papel", "assistente", "chamadas", List.of(Map.of("id", "c1", "nome", "inserir_elemento",
                        "argumentos", "{}"))),
                Map.of("papel", "ferramenta", "idDaChamada", "c1", "resultado", "{\"ok\":true}"));
        stream(pedir("limitado", corpo(List.of(usuario("turno 1")), "inserir_elemento")));
        stream(pedir("limitado", corpo(continuacao, "inserir_elemento")));
        stream(pedir("limitado", corpo(List.of(usuario("turno 2")), "inserir_elemento")));
        pedir("limitado", corpo(List.of(usuario("turno 3")), "inserir_elemento"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.codigo").value("IA_LIMITE_EXCEDIDO"));
        // Limite 2: os dois turnos e a continuação chamaram o provedor; o 3º turno, não.
        verify(cliente, times(3)).conversar(anyList(), anyList());
    }
}
