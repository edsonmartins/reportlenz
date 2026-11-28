package dev.reportlenz.render.pipeline;

import java.util.Optional;

/**
 * De onde vêm os templates referenciados por subreport (ADR-020): sem versão →
 * a `published` atual; com versão → aquela versão se `published`/`deprecated`.
 */
@FunctionalInterface
public interface FonteDeSubreports {

    Optional<String> jrxml(ReferenciaDeSubreport referencia);

    /**
     * Chamado UMA vez no início de cada fill, no thread de quem pediu o render
     * (ADR-027). Os subreports são preenchidos em threads do pool da
     * JasperReports, onde o estado do thread do chamador (requisição, tenant)
     * não existe: a fonte que depende desse estado o captura aqui e devolve uma
     * fonte fixa para aquele fill. Padrão: a própria fonte.
     */
    default FonteDeSubreports fixar() {
        return this;
    }
}
