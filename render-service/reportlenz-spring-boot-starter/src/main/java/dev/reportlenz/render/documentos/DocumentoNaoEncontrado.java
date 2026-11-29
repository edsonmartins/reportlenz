package dev.reportlenz.render.documentos;

/**
 * O registro pedido não existe OU o usuário não pode vê-lo (ADR-028 §1): a
 * resposta é 404 nos dois casos, para não revelar a existência.
 */
public class DocumentoNaoEncontrado extends RuntimeException {

    public DocumentoNaoEncontrado(String mensagem) {
        super(mensagem);
    }
}
