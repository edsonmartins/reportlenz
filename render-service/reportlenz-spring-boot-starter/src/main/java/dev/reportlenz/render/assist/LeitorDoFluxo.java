package dev.reportlenz.render.assist;

import dev.reportlenz.render.assist.ConversaDoCopiloto.Chamada;
import dev.reportlenz.render.assist.ErroDoAssistente.RespostaInvalida;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Stream;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Lê o stream SSE do chat/completions (OpenAI-compatível: OpenRouter, Ollama,
 * vLLM) e o reduz aos eventos do copiloto (ADR-029 D3): pedaços de texto em
 * ordem e, no fim, as chamadas de ferramenta completas (os argumentos chegam
 * em fragmentos por `index`) e o uso de tokens.
 */
public final class LeitorDoFluxo {

    /** Quem recebe o texto à medida que chega. */
    @FunctionalInterface
    public interface Ouvinte {
        void texto(String pedaco);
    }

    /** Resultado do stream depois do `[DONE]`. */
    public record Fim(List<Chamada> chamadas, String motivo, long tokensEntrada, long tokensSaida) {}

    private static final class ChamadaEmMontagem {
        String id;
        String nome;
        final StringBuilder argumentos = new StringBuilder();
    }

    private LeitorDoFluxo() {}

    @SuppressWarnings("unchecked")
    public static Fim ler(Stream<String> linhas, Ouvinte ouvinte, JsonMapper json) {
        Map<Integer, ChamadaEmMontagem> chamadas = new TreeMap<>();
        String motivo = null;
        long entrada = 0;
        long saida = 0;
        for (String linha : (Iterable<String>) linhas::iterator) {
            if (!linha.startsWith("data:")) {
                continue; // comentários ": OPENROUTER PROCESSING", linhas vazias, "event:"
            }
            String dado = linha.substring(5).strip();
            if (dado.equals("[DONE]")) {
                break;
            }
            if (dado.isEmpty()) {
                continue;
            }
            Map<String, Object> pedaco;
            try {
                pedaco = json.readValue(dado, new TypeReference<Map<String, Object>>() {});
            } catch (RuntimeException e) {
                throw new RespostaInvalida("stream do provedor com pedaço que não é JSON", e);
            }
            if (pedaco.get("error") instanceof Map<?, ?> erro) {
                throw new ErroDoAssistente.IaIndisponivel("o provedor interrompeu a resposta: " + erro.get("message"));
            }
            if (pedaco.get("usage") instanceof Map<?, ?> uso) {
                entrada = numero(uso.get("prompt_tokens"), entrada);
                saida = numero(uso.get("completion_tokens"), saida);
            }
            if (!(pedaco.get("choices") instanceof List<?> escolhas) || escolhas.isEmpty()) {
                continue;
            }
            Map<String, Object> escolha = (Map<String, Object>) escolhas.getFirst();
            if (escolha.get("finish_reason") instanceof String f) {
                motivo = f;
            }
            if (!(escolha.get("delta") instanceof Map<?, ?> delta)) {
                continue;
            }
            if (delta.get("content") instanceof String texto && !texto.isEmpty()) {
                ouvinte.texto(texto);
            }
            if (delta.get("tool_calls") instanceof List<?> fragmentos) {
                for (Object o : fragmentos) {
                    Map<String, Object> frag = (Map<String, Object>) o;
                    int indice = frag.get("index") instanceof Number n ? n.intValue() : chamadas.size();
                    ChamadaEmMontagem c = chamadas.computeIfAbsent(indice, i -> new ChamadaEmMontagem());
                    if (frag.get("id") instanceof String id && !id.isEmpty()) {
                        c.id = id;
                    }
                    if (frag.get("function") instanceof Map<?, ?> funcao) {
                        if (funcao.get("name") instanceof String nome && !nome.isEmpty()) {
                            c.nome = nome;
                        }
                        if (funcao.get("arguments") instanceof String args) {
                            c.argumentos.append(args);
                        }
                    }
                }
            }
        }
        List<Chamada> completas = new ArrayList<>();
        for (var e : chamadas.entrySet()) {
            ChamadaEmMontagem c = e.getValue();
            if (c.nome == null) {
                throw new RespostaInvalida("chamada de ferramenta sem nome no stream do provedor", null);
            }
            String id = c.id != null ? c.id : "chamada_" + e.getKey();
            String args = c.argumentos.isEmpty() ? "{}" : c.argumentos.toString();
            completas.add(new Chamada(id, c.nome, args));
        }
        return new Fim(List.copyOf(completas), motivo, entrada, saida);
    }

    private static long numero(Object valor, long padrao) {
        return valor instanceof Number n ? n.longValue() : padrao;
    }
}
