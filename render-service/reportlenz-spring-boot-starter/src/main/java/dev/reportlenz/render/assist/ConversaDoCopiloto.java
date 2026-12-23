package dev.reportlenz.render.assist;

import dev.reportlenz.render.assist.ErroDoAssistente.RequisicaoInvalida;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.json.JsonMapper;

/**
 * Pedido do copiloto no editor (ADR-029 D1-D4) e sua tradução para o
 * protocolo chat/completions com function calling.
 *
 * <p>O servidor não guarda estado (D2): a cada requisição o navegador manda o
 * histórico, o contexto atual do relatório, o resumo do catálogo e as
 * declarações das ferramentas. Só nomes da {@link #FERRAMENTAS_PERMITIDAS}
 * passam (D4), e tudo o que vem do navegador chega ao modelo dentro da
 * {@link CercaDeConteudo} (D6) — menos o texto que o próprio usuário digitou.
 */
public final class ConversaDoCopiloto {

    /** Lista fixa das ferramentas do editor (ADR-029 D4); a implementação é do designer (REP-27). */
    public static final Set<String> FERRAMENTAS_PERMITIDAS = Set.of(
            "inserir_elemento",
            "definir_propriedades",
            "mover_redimensionar",
            "remover_elementos",
            "definir_banda",
            "definir_grupo",
            "remover_grupo",
            "adicionar_coluna_tabela",
            "definir_campo",
            "definir_parametro",
            "definir_variavel",
            "remover_do_contrato",
            "definir_estilo",
            "definir_pagina",
            "validar_relatorio");

    public static final int MAX_MENSAGENS = 200;
    public static final int MAX_FERRAMENTAS = 30;
    /** Teto do pedido serializado (histórico + contexto + catálogo + declarações). */
    public static final int MAX_CARACTERES = 400_000;

    public enum Papel { usuario, assistente, ferramenta }

    /** Chamada de ferramenta feita pelo modelo numa iteração anterior (reenviada no histórico). */
    public record Chamada(String id, String nome, String argumentos) {}

    /**
     * Uma mensagem do histórico.
     *
     * @param texto       texto do usuário ou do assistente
     * @param chamadas    chamadas de ferramenta do assistente
     * @param idDaChamada a chamada que esta mensagem de ferramenta responde
     * @param resultado   resultado da ferramenta (JSON em texto), com os problemas de validação
     */
    public record Mensagem(Papel papel, String texto, List<Chamada> chamadas, String idDaChamada, String resultado) {}

    /** Declaração de ferramenta: nome, descrição e JSON Schema dos argumentos. */
    public record Ferramenta(String nome, String descricao, Map<String, Object> parametros) {}

    /**
     * @param contexto          resumo do relatório aberto (texto ou JSON), só estrutura (D6)
     * @param catalogo          resumo do catálogo do jrxml-core (`resumoDoCatalogo()`)
     * @param versaoDoCatalogo  `VERSAO_DO_CATALOGO`, para log e cache
     */
    public record Pedido(List<Mensagem> mensagens, Object contexto, String catalogo, String versaoDoCatalogo,
            List<Ferramenta> ferramentas) {}

    private ConversaDoCopiloto() {}

    /** Recusa o pedido fora do formato ou dos limites, sem chamar o provedor. */
    public static void validar(Pedido pedido, JsonMapper json) {
        if (pedido == null || pedido.mensagens() == null || pedido.mensagens().isEmpty()) {
            throw new RequisicaoInvalida("conversa sem mensagens");
        }
        if (pedido.mensagens().size() > MAX_MENSAGENS) {
            throw new RequisicaoInvalida("conversa com mais de " + MAX_MENSAGENS + " mensagens; comece outra");
        }
        List<Ferramenta> ferramentas = pedido.ferramentas() == null ? List.of() : pedido.ferramentas();
        if (ferramentas.size() > MAX_FERRAMENTAS) {
            throw new RequisicaoInvalida("mais de " + MAX_FERRAMENTAS + " ferramentas declaradas");
        }
        for (Ferramenta f : ferramentas) {
            if (f == null || f.nome() == null || !FERRAMENTAS_PERMITIDAS.contains(f.nome())) {
                throw new RequisicaoInvalida("ferramenta fora da lista do ReportLenz: "
                        + (f == null ? "(nula)" : f.nome()));
            }
        }
        for (Mensagem m : pedido.mensagens()) {
            if (m == null || m.papel() == null) {
                throw new RequisicaoInvalida("mensagem sem papel");
            }
            if (m.papel() == Papel.ferramenta && (m.idDaChamada() == null || m.idDaChamada().isBlank())) {
                throw new RequisicaoInvalida("resultado de ferramenta sem idDaChamada");
            }
        }
        Papel ultimo = pedido.mensagens().getLast().papel();
        if (ultimo == Papel.assistente) {
            throw new RequisicaoInvalida("a última mensagem deve ser do usuário ou um resultado de ferramenta");
        }
        if (json.writeValueAsString(pedido).length() > MAX_CARACTERES) {
            throw new RequisicaoInvalida("pedido maior que " + MAX_CARACTERES + " caracteres; reduza o contexto");
        }
    }

    /** O pedido abre um turno novo (a última mensagem é do usuário)? */
    public static boolean novoTurno(Pedido pedido) {
        return pedido.mensagens().getLast().papel() == Papel.usuario;
    }

    /** Rodadas de ferramenta desde a última mensagem do usuário (teto do D2). */
    public static int iteracoesNoTurno(Pedido pedido) {
        int n = 0;
        for (Mensagem m : pedido.mensagens().reversed()) {
            if (m.papel() == Papel.usuario) {
                break;
            }
            if (m.papel() == Papel.assistente && m.chamadas() != null && !m.chamadas().isEmpty()) {
                n++;
            }
        }
        return n;
    }

    /** Mensagens no formato chat/completions: sistema (com o cercado) + histórico. */
    public static List<Map<String, Object>> mensagensDoProvedor(Pedido pedido, CercaDeConteudo cerca, JsonMapper json) {
        List<Map<String, Object>> saida = new ArrayList<>();
        String contexto = pedido.contexto() == null ? ""
                : pedido.contexto() instanceof String s ? s : json.writeValueAsString(pedido.contexto());
        String sistema = PromptDoCopiloto.sistema(cerca.nonce())
                + "\n\n" + cerca.cercar("catalogo", pedido.catalogo());
        saida.add(Map.of("role", "system", "content", sistema));
        for (Mensagem m : pedido.mensagens()) {
            switch (m.papel()) {
                case usuario -> saida.add(Map.of("role", "user", "content", m.texto() == null ? "" : m.texto()));
                case assistente -> {
                    Map<String, Object> msg = new LinkedHashMap<>();
                    msg.put("role", "assistant");
                    msg.put("content", m.texto() == null ? "" : m.texto());
                    if (m.chamadas() != null && !m.chamadas().isEmpty()) {
                        msg.put("tool_calls", m.chamadas().stream().map(c -> Map.of(
                                "id", c.id(),
                                "type", "function",
                                "function", Map.of("name", c.nome(), "arguments",
                                        c.argumentos() == null ? "{}" : c.argumentos())))
                                .toList());
                    }
                    saida.add(msg);
                }
                case ferramenta -> saida.add(Map.of(
                        "role", "tool",
                        "tool_call_id", m.idDaChamada(),
                        "content", cerca.cercar("resultado_de_ferramenta", m.resultado())));
            }
        }
        // O estado ATUAL vai por último, depois dos resultados de ferramenta: no sistema (antes do
        // histórico) os modelos o liam como o estado de antes do turno e tomavam as próprias
        // inserções por duplicatas (teste ao vivo com Haiku e DeepSeek, REP-29).
        saida.add(Map.of("role", "user", "content",
                "Estado ATUAL do relatório aberto, já com tudo o que as ferramentas acima aplicaram:\n\n"
                        + cerca.cercar("relatorio_aberto", contexto)));
        return saida;
    }

    /** Declarações no formato `tools` do chat/completions. */
    public static List<Map<String, Object>> ferramentasDoProvedor(Pedido pedido) {
        if (pedido.ferramentas() == null) {
            return List.of();
        }
        return pedido.ferramentas().stream().map(f -> Map.<String, Object>of(
                "type", "function",
                "function", Map.of(
                        "name", f.nome(),
                        "description", f.descricao() == null ? "" : f.descricao(),
                        "parameters", f.parametros() == null ? Map.of("type", "object") : f.parametros())))
                .toList();
    }
}
