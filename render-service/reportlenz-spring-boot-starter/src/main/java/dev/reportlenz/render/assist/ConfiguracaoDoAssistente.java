package dev.reportlenz.render.assist;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

/**
 * Configuração de inferência (ADR-014): OpenRouter por default; apontar
 * `baseUrl` para um endpoint OpenAI-compatível local (Ollama/vLLM) mantém a
 * inferência local como opt-in (I-4). Chave e modelo NUNCA chegam ao front.
 *
 * @param maxIteracoes teto de rodadas de ferramenta por turno do copiloto (ADR-029 D2)
 * @param timeoutMs    tempo máximo de uma resposta do provedor no copiloto (stream)
 */
@ConfigurationProperties(prefix = "reportlenz.assist")
public record ConfiguracaoDoAssistente(String baseUrl, String apiKey, String model, Double temperature, Integer maxTokens,
        Integer maxIteracoes, Integer timeoutMs) {

    @ConstructorBinding
    public ConfiguracaoDoAssistente {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "https://openrouter.ai/api/v1";
        if (model == null || model.isBlank()) model = "google/gemini-3.8-flash";
        if (temperature == null) temperature = 0.2;
        // Um ReportTemplate JSON completo passa fácil de 2k tokens — sem teto
        // explícito o default do provedor TRUNCA e o JSON quebra (achado do
        // spike phase-4/1.1).
        if (maxTokens == null) maxTokens = 16000;
        if (maxIteracoes == null || maxIteracoes < 1) maxIteracoes = 8;
        if (timeoutMs == null || timeoutMs < 1000) timeoutMs = 120_000;
    }

    /** Compatibilidade: os cinco campos da Fase 4, com os padrões do copiloto. */
    public ConfiguracaoDoAssistente(String baseUrl, String apiKey, String model, Double temperature, Integer maxTokens) {
        this(baseUrl, apiKey, model, temperature, maxTokens, null, null);
    }

    public boolean configurado() {
        return apiKey != null && !apiKey.isBlank();
    }
}
