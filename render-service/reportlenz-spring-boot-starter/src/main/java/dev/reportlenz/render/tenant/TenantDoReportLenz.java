package dev.reportlenz.render.tenant;

import java.util.function.Supplier;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * Ponto único de leitura do tenant dentro do ReportLenz (ADR-027).
 *
 * <p>Fora do worker, o tenant vem do {@link ProvedorDeTenant} da aplicação
 * (ou global, sem provedor). O worker do batch não tem requisição: ele fixa o
 * tenant gravado no job com {@link #como(String, Supplier)} enquanto processa.
 *
 * <p>Atenção ao fill: subreports rodam em threads do pool da JasperReports,
 * onde nem a requisição nem este ThreadLocal existem. Por isso a resolução de
 * subreport captura o tenant UMA vez, no thread que inicia o fill
 * ({@code ResolvedorDeSubreports.compiladorDoFill()}), e não consulta esta
 * classe dentro do engine.
 */
@Component
public class TenantDoReportLenz {

    static final int TAMANHO_MAXIMO = 64;

    private static final ThreadLocal<String> FIXADO = new ThreadLocal<>();

    private final ProvedorDeTenant provedor;

    public TenantDoReportLenz(ObjectProvider<ProvedorDeTenant> provedor) {
        this.provedor = provedor.getIfAvailable(ProvedorDeTenant::somenteGlobal);
    }

    /** O tenant em vigor; {@link ProvedorDeTenant#GLOBAL} é o escopo da plataforma. */
    public String atual() {
        String fixado = FIXADO.get();
        return fixado != null ? fixado : validar(provedor.tenantAtual());
    }

    /** Executa com o tenant fixado no thread atual (worker do batch). */
    public <T> T como(String tenant, Supplier<T> acao) {
        String anterior = FIXADO.get();
        FIXADO.set(validar(tenant));
        try {
            return acao.get();
        } finally {
            if (anterior == null) {
                FIXADO.remove();
            } else {
                FIXADO.set(anterior);
            }
        }
    }

    public void como(String tenant, Runnable acao) {
        como(tenant, () -> {
            acao.run();
            return null;
        });
    }

    static String validar(String tenant) {
        if (tenant == null) {
            throw new TenantAusente("o provedor de tenant devolveu null; use ProvedorDeTenant.GLOBAL para o escopo da plataforma");
        }
        if (!tenant.equals(tenant.strip()) || tenant.length() > TAMANHO_MAXIMO) {
            throw new TenantAusente("identificador de tenant inválido (até " + TAMANHO_MAXIMO + " caracteres, sem espaços nas pontas)");
        }
        return tenant;
    }
}
