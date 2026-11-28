package dev.reportlenz.render.tenant;

/** A requisição não traz um tenant resolvível (ADR-027) → 400 {@code TENANT_AUSENTE}. */
public class TenantAusente extends RuntimeException {

    public TenantAusente(String mensagem) {
        super(mensagem);
    }
}
