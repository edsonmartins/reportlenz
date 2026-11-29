package dev.reportlenz.render.seguranca;

import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.springframework.http.HttpMethod;
import org.springframework.util.AntPathMatcher;

/**
 * Quem pode chamar cada rota do ReportLenz (ADR-017 §2, ADR-028 §6). Uma
 * definição só, aplicada nos dois modos que autorizam:
 * <ul>
 *   <li>{@code keycloak}: vira os {@code requestMatchers} da cadeia própria;</li>
 *   <li>{@code aplicacao}: a aplicação autentica, e o {@link AutorizacaoNoModoAplicacao}
 *       confere as authorities {@code reportlenz-*} que ela concedeu (ADR-028 §6).</li>
 * </ul>
 * Caminhos relativos ao prefixo da API. A primeira regra que casa vale; rota
 * sem regra é negada.
 */
public final class MatrizDePapeis {

    public record Regra(HttpMethod metodo, String padrao, Set<String> papeis) {}

    private static final String DESIGNER = ConfiguracaoDeSeguranca.DESIGNER;
    private static final String PUBLICADOR = ConfiguracaoDeSeguranca.PUBLICADOR;
    private static final String BATCH = ConfiguracaoDeSeguranca.BATCH;
    private static final String IMPRESSOR = ConfiguracaoDeSeguranca.IMPRESSOR;

    private static final List<Regra> REGRAS = List.of(
            // Designer: preview, IA, verificação de gates e draft.
            new Regra(HttpMethod.POST, "/render/preview", Set.of(DESIGNER)),
            new Regra(HttpMethod.POST, "/assist/**", Set.of(DESIGNER)),
            new Regra(HttpMethod.POST, "/publish/verificar", Set.of(DESIGNER)),
            new Regra(HttpMethod.POST, "/templates/*/versoes", Set.of(DESIGNER)),
            // Publicador: muda o status de versões (published é imutável).
            new Regra(HttpMethod.POST, "/templates/*/versoes/*/publicar", Set.of(PUBLICADOR)),
            new Regra(HttpMethod.POST, "/templates/*/versoes/*/deprecar", Set.of(PUBLICADOR)),
            new Regra(HttpMethod.GET, "/templates/**", Set.of(DESIGNER, PUBLICADOR)),
            // Documentos por tipo (ADR-028 §6).
            new Regra(HttpMethod.GET, "/documentos/tipos", Set.of(DESIGNER)),
            new Regra(HttpMethod.GET, "/documentos/*/parametros/*/opcoes", Set.of(IMPRESSOR)),
            new Regra(HttpMethod.POST, "/documentos/*/pdf", Set.of(IMPRESSOR)),
            new Regra(HttpMethod.GET, "/documentos/*", Set.of(IMPRESSOR, PUBLICADOR, DESIGNER)),
            new Regra(HttpMethod.PUT, "/documentos/*/vinculos", Set.of(PUBLICADOR)),
            // Backend de domínio (service account): lotes.
            new Regra(HttpMethod.POST, "/render/batch", Set.of(BATCH)),
            new Regra(HttpMethod.GET, "/render/batch/*", Set.of(BATCH)));

    private static final AntPathMatcher CAMINHOS = new AntPathMatcher();

    private MatrizDePapeis() {}

    public static List<Regra> regras() {
        return REGRAS;
    }

    /** A regra da rota, ou vazio (= negada). */
    public static Optional<Regra> regraPara(String metodo, String caminhoRelativo) {
        return REGRAS.stream()
                .filter(r -> r.metodo().name().equalsIgnoreCase(metodo) && CAMINHOS.match(r.padrao(), caminhoRelativo))
                .findFirst();
    }
}
