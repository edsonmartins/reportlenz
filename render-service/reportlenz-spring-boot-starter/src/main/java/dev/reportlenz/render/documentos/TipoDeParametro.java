package dev.reportlenz.render.documentos;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;

/**
 * Tipo de um parâmetro de documento (ADR-028 §1). Segue os escalares do
 * contrato (RFC-002): o valor é sempre um valor tipado, nunca expressão.
 */
public enum TipoDeParametro {
    TEXTO("string", null),
    INTEIRO("integer", null),
    NUMERO("number", null),
    BOOLEANO("boolean", null),
    DATA("string", "date"),
    DATA_HORA("string", "date-time"),
    /** Texto restrito às opções declaradas (enumeração fixa ou lista de valores da fonte). */
    ENUMERACAO("string", null);

    private final String tipoJson;
    private final String formato;

    TipoDeParametro(String tipoJson, String formato) {
        this.tipoJson = tipoJson;
        this.formato = formato;
    }

    public String tipoJson() {
        return tipoJson;
    }

    /** {@code format} do JSON Schema, ou null. */
    public String formato() {
        return formato;
    }

    /** Tipo de uma classe Java; enum vira {@link #ENUMERACAO}. */
    public static TipoDeParametro de(Class<?> classe) {
        if (classe.isEnum()) {
            return ENUMERACAO;
        }
        TipoDeParametro tipo = POR_CLASSE.get(classe);
        if (tipo == null) {
            throw new IllegalArgumentException("classe sem tipo de parâmetro (ADR-028): " + classe.getName()
                    + " — use String, Integer/Long, BigDecimal/Double, Boolean, LocalDate, LocalDateTime/Instant/"
                    + "OffsetDateTime, UUID ou um enum");
        }
        return tipo;
    }

    private static final Map<Class<?>, TipoDeParametro> POR_CLASSE = Map.ofEntries(
            Map.entry(String.class, TEXTO),
            Map.entry(UUID.class, TEXTO),
            Map.entry(Integer.class, INTEIRO), Map.entry(int.class, INTEIRO),
            Map.entry(Long.class, INTEIRO), Map.entry(long.class, INTEIRO),
            Map.entry(Short.class, INTEIRO), Map.entry(short.class, INTEIRO),
            Map.entry(BigDecimal.class, NUMERO),
            Map.entry(Double.class, NUMERO), Map.entry(double.class, NUMERO),
            Map.entry(Float.class, NUMERO), Map.entry(float.class, NUMERO),
            Map.entry(Boolean.class, BOOLEANO), Map.entry(boolean.class, BOOLEANO),
            Map.entry(LocalDate.class, DATA),
            Map.entry(LocalDateTime.class, DATA_HORA),
            Map.entry(Instant.class, DATA_HORA),
            Map.entry(OffsetDateTime.class, DATA_HORA));
}
