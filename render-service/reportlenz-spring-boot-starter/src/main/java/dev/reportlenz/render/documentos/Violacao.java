package dev.reportlenz.render.documentos;

/** Problema num parâmetro (422 {@code PARAMETROS_INVALIDOS}); {@code parametro} null = do conjunto. */
public record Violacao(String parametro, String mensagem) {

    public static Violacao em(String parametro, String mensagem) {
        return new Violacao(parametro, mensagem);
    }
}
