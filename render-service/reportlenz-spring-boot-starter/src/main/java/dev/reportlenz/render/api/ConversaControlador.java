package dev.reportlenz.render.api;

import dev.reportlenz.render.assist.CercaDeConteudo;
import dev.reportlenz.render.assist.ClienteDeInferencia;
import dev.reportlenz.render.assist.ConversaDoCopiloto;
import dev.reportlenz.render.assist.ConversaDoCopiloto.Chamada;
import dev.reportlenz.render.assist.ConversaDoCopiloto.Pedido;
import dev.reportlenz.render.assist.ErroDoAssistente;
import dev.reportlenz.render.assist.LeitorDoFluxo;
import dev.reportlenz.render.config.RecursoAssistente;
import dev.reportlenz.render.limites.LimiteDaIa;
import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationRegistry;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.json.JsonMapper;

/**
 * Copiloto no editor (ADR-029; RFC-005 §8; change copiloto-no-editor/3.x).
 *
 * <p>Cada requisição é UMA iteração: o navegador manda o histórico, o contexto
 * do relatório, o catálogo e as ferramentas; o servidor chama o modelo com
 * function calling e devolve em SSE:
 * <ul>
 * <li>{@code texto} — {"texto"}: pedaço da resposta, à medida que chega;</li>
 * <li>{@code ferramenta} — {"id","nome","argumentos"}: o navegador executa e volta com o resultado;</li>
 * <li>{@code fim} — {"motivo": ferramentas|concluido|limite, "tokens", "modelo", "iteracao"};</li>
 * <li>{@code erro} — {"codigo","mensagem"}: falha depois que o stream já começou.</li>
 * </ul>
 * Falhas ANTES do stream (pedido inválido 400, limite 429, modelo sem ferramentas 422, IA indisponível
 * 503) saem como JSON pelo {@link TratadorDeErros}. Papel {@code designer} pela {@code MatrizDePapeis}
 * ({@code POST /assist/**}).
 */
@RestController
@RecursoAssistente
public class ConversaControlador {

    private static final Logger log = LoggerFactory.getLogger(ConversaControlador.class);

    private final ClienteDeInferencia cliente;
    private final LimiteDaIa limite;
    private final ObservationRegistry observacoes;
    private final JsonMapper json = JsonMapper.builder().build();

    public ConversaControlador(ClienteDeInferencia cliente, LimiteDaIa limite, ObservationRegistry observacoes) {
        this.cliente = cliente;
        this.limite = limite;
        this.observacoes = observacoes;
    }

    /** Limite e registry opcionais (ADR-026): sem Redis/actuator, o copiloto funciona sem eles. */
    @Autowired
    public ConversaControlador(ClienteDeInferencia cliente, ObjectProvider<LimiteDaIa> limite,
            ObjectProvider<ObservationRegistry> observacoes) {
        this(cliente, limite.getIfAvailable(), observacoes.getIfAvailable(() -> ObservationRegistry.NOOP));
    }

    // Sem `produces`: o SseEmitter define text/event-stream, e os erros antes do stream saem
    // como JSON (o navegador pede "text/event-stream, application/json").
    @PostMapping(LimiteDaIa.ROTA_DA_CONVERSA)
    public SseEmitter conversar(@RequestBody Pedido pedido) {
        ConversaDoCopiloto.validar(pedido, json);
        int teto = cliente.config().maxIteracoes();
        int iteracao = ConversaDoCopiloto.iteracoesNoTurno(pedido);
        SseEmitter emissor = new SseEmitter((long) cliente.config().timeoutMs() + 5_000);

        if (iteracao >= teto) {
            // D2: o teto é do servidor — encerra o turno sem chamar o provedor (nem consumir limite).
            enviar(emissor, "fim", fim("limite", 0, 0, iteracao));
            emissor.complete();
            return emissor;
        }
        if (limite != null) {
            limite.consumirDaConversa(ConversaDoCopiloto.novoTurno(pedido), teto);
        }

        CercaDeConteudo cerca = CercaDeConteudo.nova();
        Observation obs = Observation.createNotStarted("assist.conversa", observacoes)
                .lowCardinalityKeyValue("modelo", cliente.config().model())
                .start();
        Stream<String> linhas;
        try {
            // Aberto aqui, na thread da requisição: falha do provedor vira 503/422 JSON, sem stream.
            linhas = cliente.conversar(
                    ConversaDoCopiloto.mensagensDoProvedor(pedido, cerca, json),
                    ConversaDoCopiloto.ferramentasDoProvedor(pedido));
        } catch (RuntimeException e) {
            obs.error(e).stop();
            throw e;
        }

        Thread.ofVirtual().name("reportlenz-copiloto").start(() -> {
            try (linhas) {
                LeitorDoFluxo.Fim fim = LeitorDoFluxo.ler(linhas,
                        pedaco -> enviar(emissor, "texto", Map.of("texto", pedaco)), json);
                for (Chamada c : fim.chamadas()) {
                    recusarPull(c);
                }
                for (Chamada c : fim.chamadas()) {
                    enviar(emissor, "ferramenta", Map.of("id", c.id(), "nome", c.nome(), "argumentos", c.argumentos()));
                }
                String motivo = fim.chamadas().isEmpty() ? "concluido" : "ferramentas";
                enviar(emissor, "fim", fim(motivo, fim.tokensEntrada(), fim.tokensSaida(), iteracao + 1));
                emissor.complete();
            } catch (ErroDoAssistente e) {
                obs.error(e);
                enviarErro(emissor, codigo(e), e.getMessage());
            } catch (EmissorFechado e) {
                // O navegador fechou a conexão (parar, aba fechada): nada a enviar.
                log.debug("[IA] conversa encerrada pelo cliente");
            } catch (RuntimeException e) {
                obs.error(e);
                log.warn("[IA] falha no stream do copiloto: {}", e.getMessage());
                enviarErro(emissor, "IA_INDISPONIVEL", "falha ao ler a resposta do provedor");
            } finally {
                obs.stop();
            }
        });
        return emissor;
    }

    /** Anti-Pull nos argumentos das ferramentas (ADR-003, defesa em profundidade além do prompt e do publish). */
    private static void recusarPull(Chamada c) {
        String m = c.argumentos() == null ? "" : c.argumentos().toLowerCase();
        if (m.contains("querystring") || m.contains("connectionexpression") || m.contains("jdbc:")) {
            throw new ErroDoAssistente.PullNaFerramenta(c.nome());
        }
    }

    private Map<String, Object> fim(String motivo, long entrada, long saida, int iteracao) {
        Map<String, Object> corpo = new LinkedHashMap<>();
        corpo.put("motivo", motivo);
        corpo.put("tokens", Map.of("entrada", entrada, "saida", saida));
        corpo.put("modelo", cliente.config().model());
        corpo.put("iteracao", iteracao);
        return corpo;
    }

    private static String codigo(ErroDoAssistente e) {
        return switch (e) {
            case ErroDoAssistente.IaIndisponivel i -> "IA_INDISPONIVEL";
            case ErroDoAssistente.RespostaInvalida r -> "IA_RESPOSTA_INVALIDA";
            case ErroDoAssistente.ModeloSemFerramentas m -> "IA_MODELO_SEM_FERRAMENTAS";
            case ErroDoAssistente.LimiteExcedido l -> "IA_LIMITE_EXCEDIDO";
            case ErroDoAssistente.RequisicaoInvalida r -> "IA_REQUISICAO_INVALIDA";
            case ErroDoAssistente.PullNaFerramenta p -> "CONTRACT_PULL_FORBIDDEN";
            default -> "IA_INDISPONIVEL";
        };
    }

    private void enviar(SseEmitter emissor, String evento, Object dados) {
        try {
            emissor.send(SseEmitter.event().name(evento).data(json.writeValueAsString(dados), MediaType.APPLICATION_JSON));
        } catch (IOException | IllegalStateException e) {
            throw new EmissorFechado(e);
        }
    }

    private void enviarErro(SseEmitter emissor, String codigo, String mensagem) {
        try {
            enviar(emissor, "erro", Map.of("codigo", codigo, "mensagem", mensagem == null ? "" : mensagem));
            emissor.complete();
        } catch (EmissorFechado e) {
            log.debug("[IA] conversa encerrada pelo cliente antes do erro");
        }
    }

    /** O cliente fechou o stream: interrompe a leitura do provedor. */
    private static final class EmissorFechado extends RuntimeException {
        EmissorFechado(Throwable causa) {
            super(causa);
        }
    }
}
