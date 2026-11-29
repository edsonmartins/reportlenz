package dev.reportlenz.render.seguranca;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import dev.reportlenz.render.api.TratadorDeErros;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Modo {@code aplicacao} (ADR-026 §3, ADR-028 §6): a aplicação autentica com a
 * própria segurança, e este interceptor confere, nos controllers do ReportLenz,
 * as authorities {@code reportlenz-*} que ela concedeu — pela MESMA
 * {@link MatrizDePapeis} da cadeia do modo keycloak. Sem autenticação → 401;
 * sem o papel, ou rota sem regra → 403.
 *
 * <p>Fica fora da cadeia de filtros de propósito: uma cadeia do ReportLenz
 * sobre o prefixo tiraria a requisição da cadeia da aplicação, que é quem
 * autentica.
 */
@Configuration
@ConditionalOnExpression("'${reportlenz.seguranca.modo:}'.toLowerCase() == 'aplicacao'")
public class AutorizacaoNoModoAplicacao implements WebMvcConfigurer {

    private static final Logger log = LoggerFactory.getLogger(AutorizacaoNoModoAplicacao.class);

    private static final String PACOTE_DOS_CONTROLLERS = TratadorDeErros.class.getPackageName();

    private final String prefixo;

    public AutorizacaoNoModoAplicacao(@Value("${reportlenz.api.prefixo:/reportlenz}") String prefixo) {
        this.prefixo = PrefixoDaApi.normalizar(prefixo);
        log.info("[SEGURANCA] modo aplicacao: a aplicação autentica; papéis reportlenz-* conferidos em {}/**",
                this.prefixo.isEmpty() ? "" : this.prefixo);
    }

    @Override
    public void addInterceptors(InterceptorRegistry registro) {
        registro.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest req, HttpServletResponse resp, Object handler) throws IOException {
                if (!(handler instanceof HandlerMethod metodo)
                        || !metodo.getBeanType().getPackageName().equals(PACOTE_DOS_CONTROLLERS)) {
                    return true;
                }
                return autorizar(req, resp);
            }
        });
    }

    boolean autorizar(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String caminho = req.getRequestURI().substring(req.getContextPath().length());
        if (!prefixo.isEmpty() && caminho.startsWith(prefixo)) {
            caminho = caminho.substring(prefixo.length());
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            negar(resp, HttpServletResponse.SC_UNAUTHORIZED, "NAO_AUTENTICADO", "autenticação exigida");
            return false;
        }
        var regra = MatrizDePapeis.regraPara(req.getMethod(), caminho);
        Set<String> concedidos = auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).collect(Collectors.toSet());
        if (regra.isEmpty() || regra.get().papeis().stream().noneMatch(concedidos::contains)) {
            negar(resp, HttpServletResponse.SC_FORBIDDEN, "ACESSO_NEGADO",
                    regra.map(r -> "exige um dos papéis " + r.papeis()).orElse("rota sem permissão"));
            return false;
        }
        return true;
    }

    private static void negar(HttpServletResponse resp, int status, String codigo, String mensagem) throws IOException {
        resp.setStatus(status);
        resp.setContentType(MediaType.APPLICATION_JSON_VALUE);
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.getWriter().write("{\"codigo\":\"" + codigo + "\",\"mensagem\":\"" + mensagem.replace("\"", "'") + "\"}");
    }
}
