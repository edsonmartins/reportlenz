package dev.reportlenz.render.documentos;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * Valores de parâmetros já resolvidos e convertidos para a classe declarada
 * (ADR-028 §3). Ausente = não informado e sem padrão.
 */
public final class ParametrosDoDocumento {

    private final Map<String, Object> valores;

    public ParametrosDoDocumento(Map<String, Object> valores) {
        this.valores = Collections.unmodifiableMap(new LinkedHashMap<>(valores));
    }

    public static ParametrosDoDocumento vazio() {
        return new ParametrosDoDocumento(Map.of());
    }

    /** O valor convertido para a classe declarada no {@link Parametro}. */
    public <T> Optional<T> valor(String nome, Class<T> classe) {
        Object v = valores.get(nome);
        if (v == null) {
            return Optional.empty();
        }
        if (!classe.isInstance(v)) {
            throw new IllegalArgumentException("parâmetro \"" + nome + "\" é " + v.getClass().getSimpleName()
                    + ", não " + classe.getSimpleName());
        }
        return Optional.of(classe.cast(v));
    }

    /** Como {@link #valor}, para parâmetro obrigatório (sempre presente depois da validação). */
    public <T> T exigir(String nome, Class<T> classe) {
        return valor(nome, classe).orElseThrow(() -> new IllegalStateException("parâmetro obrigatório ausente: " + nome));
    }

    public boolean tem(String nome) {
        return valores.containsKey(nome);
    }

    public Map<String, Object> comoMapa() {
        return valores;
    }

    @Override
    public String toString() {
        return "ParametrosDoDocumento" + valores.keySet();
    }
}
