package dev.reportlenz.render.tenant;

/**
 * De qual tenant é a requisição atual (ADR-027). A aplicação hospedeira
 * multi-tenant registra um bean desta interface; sem ele, tudo vive no escopo
 * global ({@link #GLOBAL}) e o ReportLenz se comporta como antes do ADR-027.
 *
 * <p>Chamado no thread da requisição (endpoints do designer, preview, publish,
 * submissão do lote e chamadas ao {@code MotorReportLenz}). O worker do batch
 * NÃO chama o provedor: usa o tenant gravado no job.
 *
 * <p>Contrato:
 * <ul>
 *   <li>devolve o identificador do tenant (até 64 caracteres, sem espaços nas
 *       pontas) ou {@link #GLOBAL} para o escopo da plataforma;</li>
 *   <li>sem tenant resolvível, lança {@link TenantAusente} (400
 *       {@code TENANT_AUSENTE}); nunca devolve {@code null} para "qualquer um".</li>
 * </ul>
 */
@FunctionalInterface
public interface ProvedorDeTenant {

    /** Escopo da plataforma: templates visíveis a todos os tenants, graváveis só por ele. */
    String GLOBAL = "";

    String tenantAtual();

    /** Sem multi-tenant: tudo no escopo global. */
    static ProvedorDeTenant somenteGlobal() {
        return () -> GLOBAL;
    }
}
