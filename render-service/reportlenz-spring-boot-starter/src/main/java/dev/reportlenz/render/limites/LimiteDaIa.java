package dev.reportlenz.render.limites;

import dev.reportlenz.render.config.RecursoAssistente;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import dev.reportlenz.render.assist.ErroDoAssistente.LimiteExcedido;
import dev.reportlenz.render.seguranca.IdentidadeAtual;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Rate limit da IA por usuário (ADR-018 §3): janela fixa de 1 minuto no Redis
 * (vale entre instâncias), chave = ator do token (ADR-017). Acima do limite →
 * 429 `IA_LIMITE_EXCEDIDO` + `Retry-After`, SEM chamar o provedor pago.
 * Redis indisponível → deixa passar (fail-open: o limite protege custo, não
 * segurança — a autenticação já foi exigida antes).
 */
@Configuration
@RecursoAssistente
public class LimiteDaIa implements HandlerInterceptor, WebMvcConfigurer {

    private static final Logger log = LoggerFactory.getLogger(LimiteDaIa.class);

    private final StringRedisTemplate redis;
    private final int limitePorMinuto;
    private final String prefixo;

    @Value("${reportlenz.api.prefixo:/reportlenz}")
    void prefixoDaApi(String prefixo) {
        this.prefixoDaApi = dev.reportlenz.render.seguranca.PrefixoDaApi.normalizar(prefixo);
    }

    private String prefixoDaApi = "";

    public LimiteDaIa(StringRedisTemplate redis,
            @Value("${reportlenz.assist.limite-por-minuto:10}") int limitePorMinuto,
            @Value("${reportlenz.assist.limite-prefixo:reportlenz:assist:limite:}") String prefixo) {
        this.redis = redis;
        this.limitePorMinuto = limitePorMinuto;
        this.prefixo = prefixo;
    }


    /** A conversa do copiloto (ADR-029 D8) conta por turno, dentro do controlador. */
    public static final String ROTA_DA_CONVERSA = "/assist/conversa";

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        // ADR-026 §3: as rotas da IA ficam sob o prefixo da API do ReportLenz.
        registry.addInterceptor(this).addPathPatterns(prefixoDaApi + "/assist/**")
                .excludePathPatterns(prefixoDaApi + ROTA_DA_CONVERSA);
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        long retry = retrySeExceder("chamada", limitePorMinuto);
        if (retry > 0) {
            response.setStatus(429);
            response.setHeader("Retry-After", String.valueOf(retry));
            response.setContentType("application/json");
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.getWriter().write("{\"codigo\":\"IA_LIMITE_EXCEDIDO\",\"mensagem\":\"limite de "
                    + limitePorMinuto + " chamadas por minuto ao assistente atingido; tente em " + retry + "s\"}");
            return false;
        }
        return true;
    }

    /**
     * Limite do copiloto (ADR-029 D8): um turno novo do usuário consome do
     * balde "turno" (o mesmo limite por minuto); as idas e voltas de ferramenta
     * dentro do turno consomem de um balde próprio, `limite × maxIteracoes`,
     * para o loop não esgotar o limite no meio do turno sem deixar a
     * continuação livre de limite.
     *
     * @throws LimiteExcedido acima do limite, sem chamar o provedor
     */
    public void consumirDaConversa(boolean novoTurno, int maxIteracoes) {
        int limite = novoTurno ? limitePorMinuto : limitePorMinuto * maxIteracoes;
        long retry = retrySeExceder(novoTurno ? "turno" : "iteracao", limite);
        if (retry > 0) {
            throw new LimiteExcedido("limite de " + limitePorMinuto + " pedidos por minuto ao copiloto atingido; tente em "
                    + retry + "s", retry);
        }
    }

    /** Conta mais uma no balde do ator; devolve 0 se cabe, senão os segundos até a próxima janela. */
    private long retrySeExceder(String balde, int limite) {
        if (limite <= 0) {
            return 0; // 0 = sem limite
        }
        long agora = Instant.now().getEpochSecond();
        long minuto = agora / 60;
        String chave = prefixo + balde + ":" + IdentidadeAtual.ator() + ":" + minuto;
        Long contagem;
        try {
            contagem = redis.opsForValue().increment(chave);
            if (contagem != null && contagem == 1) {
                redis.expire(chave, Duration.ofSeconds(120));
            }
        } catch (RuntimeException e) {
            log.warn("[IA] rate limit indisponível (Redis): {} — chamada liberada", e.getMessage());
            return 0;
        }
        if (contagem != null && contagem > limite) {
            return Math.max(1, (minuto + 1) * 60 - agora);
        }
        return 0;
    }
}
