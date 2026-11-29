package dev.reportlenz.render.documentos;

import java.util.Objects;

/** Uma opção de parâmetro (enumeração fixa ou lista de valores da fonte, ADR-028 §3). */
public record Opcao(Object valor, String rotulo) {

    public Opcao {
        Objects.requireNonNull(valor, "valor");
        rotulo = rotulo == null || rotulo.isBlank() ? String.valueOf(valor) : rotulo;
    }

    public static Opcao de(Object valor, String rotulo) {
        return new Opcao(valor, rotulo);
    }
}
