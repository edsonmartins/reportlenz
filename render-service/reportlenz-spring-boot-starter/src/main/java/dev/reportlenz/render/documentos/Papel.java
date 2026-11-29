package dev.reportlenz.render.documentos;

/** Papel do parâmetro (ADR-028 §1). */
public enum Papel {
    /** Decide QUAIS dados vêm: chega ao {@code montar} da fonte, nunca ao template. */
    SELECAO,
    /** Decide COMO mostrar: vira {@code $P{...}} do template. */
    APRESENTACAO
}
