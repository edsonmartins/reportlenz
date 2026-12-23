package dev.reportlenz.render.assist;

import dev.reportlenz.render.config.RecursoAssistente;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import dev.reportlenz.render.assist.ErroDoAssistente.IaIndisponivel;
import dev.reportlenz.render.assist.ErroDoAssistente.ModeloSemFerramentas;
import dev.reportlenz.render.assist.ErroDoAssistente.RespostaInvalida;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cliente do provedor de inferência (ADR-014): protocolo OpenAI-compatível
 * (`/chat/completions`) — funciona com OpenRouter (default) e com endpoints
 * locais (Ollama/vLLM) trocando só a base-url. `completar` é request/response
 * (assistentes A e B); `conversar` faz streaming com function calling para o
 * copiloto no editor (ADR-029 D1, D7).
 */
@Component
@RecursoAssistente
public class ClienteDeInferencia {

    /**
     * Raciocínio no mínimo, e fora da resposta. O spike 1.1 desligava (`enabled: false`) porque os tokens de
     * raciocínio consomem o `max_tokens` e truncavam o JSON; mas os modelos atuais do OpenRouter recusam
     * raciocínio desligado ("Reasoning is mandatory", HTTP 400). `effort: low` mantém o gasto pequeno, e
     * modelos sem raciocínio ignoram o campo.
     */
    static final Map<String, Object> RACIOCINIO = Map.of("effort", "low", "exclude", true);

    private final ConfiguracaoDoAssistente config;
    private final RestClient http;
    private final HttpClient httpDeStream = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10)).build();
    private final JsonMapper json = JsonMapper.builder().build();

    public ClienteDeInferencia(ConfiguracaoDoAssistente config) {
        this.config = config;
        this.http = RestClient.builder().baseUrl(config.baseUrl()).build();
    }

    public ConfiguracaoDoAssistente config() {
        return config;
    }

    /**
     * Uma iteração do copiloto (ADR-029 D1): abre o stream do chat/completions
     * com `tools` e devolve as linhas SSE para o {@link LeitorDoFluxo}. O
     * status é conferido ANTES de devolver, então falhas do provedor viram
     * erro HTTP normal (503/422), sem stream aberto. Quem chama fecha o stream.
     */
    public Stream<String> conversar(List<Map<String, Object>> mensagens, List<Map<String, Object>> ferramentas) {
        if (!config.configurado()) {
            throw new IaIndisponivel("assistente sem chave configurada (OPENROUTER_API_KEY)");
        }
        Map<String, Object> corpo = new LinkedHashMap<>();
        corpo.put("model", config.model());
        corpo.put("temperature", config.temperature());
        corpo.put("max_tokens", config.maxTokens());
        corpo.put("stream", true);
        corpo.put("stream_options", Map.of("include_usage", true));
        corpo.put("reasoning", RACIOCINIO);
        corpo.put("messages", mensagens);
        if (!ferramentas.isEmpty()) {
            corpo.put("tools", ferramentas);
            corpo.put("tool_choice", "auto");
        }
        String base = config.baseUrl().endsWith("/") ? config.baseUrl() : config.baseUrl() + "/";
        HttpRequest pedido = HttpRequest.newBuilder(URI.create(base + "chat/completions"))
                .timeout(Duration.ofMillis(config.timeoutMs()))
                .header("Content-Type", "application/json")
                .header("Accept", "text/event-stream")
                .header("Authorization", "Bearer " + config.apiKey())
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(corpo)))
                .build();
        HttpResponse<Stream<String>> resposta;
        try {
            resposta = httpDeStream.send(pedido, HttpResponse.BodyHandlers.ofLines());
        } catch (IOException e) {
            throw new IaIndisponivel("provedor de inferência indisponível: " + e.getMessage(), e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IaIndisponivel("chamada ao provedor interrompida", e);
        }
        if (resposta.statusCode() / 100 != 2) {
            String detalhe;
            try (Stream<String> linhas = resposta.body()) {
                detalhe = linhas.limit(20).collect(Collectors.joining(" "));
            }
            throw falhaDoProvedor(resposta.statusCode(), detalhe);
        }
        return resposta.body();
    }

    /** Status de erro do provedor → erro do assistente (modelo sem tools é erro de configuração). */
    static ErroDoAssistente falhaDoProvedor(int status, String detalhe) {
        String curto = detalhe.length() > 300 ? detalhe.substring(0, 300) + "…" : detalhe;
        String minusculo = detalhe.toLowerCase();
        if (status >= 400 && status < 500 && status != 401 && status != 429
                && (minusculo.contains("tool") || minusculo.contains("function"))) {
            return new ModeloSemFerramentas("o modelo configurado não aceita ferramentas (function calling): " + curto);
        }
        return new IaIndisponivel("provedor de inferência respondeu " + status + ": " + curto);
    }

    /** Uma rodada de chat (sistema + usuário) → conteúdo da resposta do modelo. */
    @SuppressWarnings("unchecked")
    public String completar(String sistema, String usuario) {
        if (!config.configurado()) {
            throw new IaIndisponivel("assistente sem chave configurada (OPENROUTER_API_KEY)");
        }
        Map<String, Object> corpo = Map.of(
                "model", config.model(),
                "temperature", config.temperature(),
                "max_tokens", config.maxTokens(),
                // Saída SEMPRE JSON (spike 1.1: sem isso o modelo intercala prosa).
                "response_format", Map.of("type", "json_object"),
                "reasoning", RACIOCINIO,
                "messages", List.of(
                        Map.of("role", "system", "content", sistema),
                        Map.of("role", "user", "content", usuario)));
        Map<String, Object> resposta;
        try {
            resposta = http.post()
                    .uri("/chat/completions")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("Authorization", "Bearer " + config.apiKey())
                    .body(corpo)
                    .retrieve()
                    .body(Map.class);
        } catch (Exception e) {
            throw new IaIndisponivel("provedor de inferência indisponível: " + e.getMessage(), e);
        }
        try {
            List<Map<String, Object>> choices = (List<Map<String, Object>>) resposta.get("choices");
            Map<String, Object> mensagem = (Map<String, Object>) choices.get(0).get("message");
            return (String) mensagem.get("content");
        } catch (RuntimeException e) {
            throw new RespostaInvalida("resposta do provedor fora do formato chat/completions", e);
        }
    }
}
