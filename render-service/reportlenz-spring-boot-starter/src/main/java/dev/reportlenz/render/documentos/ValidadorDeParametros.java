package dev.reportlenz.render.documentos;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Converte os valores brutos (JSON ou query string) para a classe declarada e
 * valida contra o tipo (ADR-028 §3). A ordem:
 * <ol>
 *   <li>nome desconhecido → violação (um campo de dado, como {@code total}, nunca entra);</li>
 *   <li>conversão para a classe declarada; texto acima do tamanho máximo;</li>
 *   <li>obrigatório ausente;</li>
 *   <li>valor fora das opções fixas ou da lista de valores da fonte;</li>
 *   <li>só sem violação até aqui: a validação cruzada da fonte.</li>
 * </ol>
 */
public final class ValidadorDeParametros {

    /** Resultado: valores convertidos (só os válidos) e violações. */
    public record Resultado(ParametrosDoDocumento parametros, List<Violacao> violacoes) {

        public boolean valido() {
            return violacoes.isEmpty();
        }
    }

    private ValidadorDeParametros() {}

    /** Validação completa de uma execução. */
    public static Resultado validar(TipoDeDocumento tipo, FonteDeDocumento fonte, Map<String, ?> brutos) {
        List<Violacao> violacoes = new ArrayList<>();
        Map<String, Object> convertidos = converter(tipo, brutos, violacoes);
        for (Parametro p : tipo.parametros()) {
            if (p.isObrigatorio() && !convertidos.containsKey(p.nome()) && semViolacao(violacoes, p.nome())) {
                violacoes.add(Violacao.em(p.nome(), "obrigatório"));
            }
        }
        ParametrosDoDocumento parametros = new ParametrosDoDocumento(convertidos);
        for (Parametro p : tipo.parametros()) {
            Object valor = convertidos.get(p.nome());
            if (valor != null && p.isRestrito() && !pertence(p, valor, fonte, parametros)) {
                violacoes.add(Violacao.em(p.nome(), "valor fora das opções"));
            }
        }
        if (violacoes.isEmpty()) {
            violacoes.addAll(Objects.requireNonNullElse(fonte.validar(parametros), List.of()));
        }
        return new Resultado(parametros, List.copyOf(violacoes));
    }

    /**
     * Só a conversão, para os parâmetros já informados de uma lista de valores
     * dependente: nome desconhecido e valor que não converte são violações.
     */
    public static Resultado converter(TipoDeDocumento tipo, Map<String, ?> brutos) {
        List<Violacao> violacoes = new ArrayList<>();
        Map<String, Object> convertidos = converter(tipo, brutos, violacoes);
        return new Resultado(new ParametrosDoDocumento(convertidos), List.copyOf(violacoes));
    }

    private static Map<String, Object> converter(TipoDeDocumento tipo, Map<String, ?> brutos, List<Violacao> violacoes) {
        Map<String, Object> convertidos = new LinkedHashMap<>();
        for (Map.Entry<String, ?> e : brutos.entrySet()) {
            var definicao = tipo.parametro(e.getKey());
            if (definicao.isEmpty()) {
                violacoes.add(Violacao.em(e.getKey(), "parâmetro desconhecido para \"" + tipo.codigo() + "\""));
                continue;
            }
            Parametro p = definicao.get();
            Object bruto = e.getValue();
            if (bruto == null || (bruto instanceof String s && s.isEmpty() && p.tipo() != TipoDeParametro.TEXTO)) {
                continue;
            }
            try {
                Object valor = converter(p, bruto);
                if (valor instanceof String texto && p.tamanhoMaximo() != null && texto.length() > p.tamanhoMaximo()) {
                    violacoes.add(Violacao.em(p.nome(), "até " + p.tamanhoMaximo() + " caracteres"));
                    continue;
                }
                convertidos.put(p.nome(), valor);
            } catch (RuntimeException ex) {
                violacoes.add(Violacao.em(p.nome(), "valor inválido para " + p.tipo().name().toLowerCase(java.util.Locale.ROOT)));
            }
        }
        return convertidos;
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    static Object converter(Parametro p, Object bruto) {
        Class<?> c = p.classe();
        if (c.isInstance(bruto)) {
            return bruto;
        }
        String texto = String.valueOf(bruto).strip();
        if (c.isEnum()) {
            return Enum.valueOf((Class<? extends Enum>) c, texto);
        }
        if (c == String.class) {
            if (!(bruto instanceof String)) {
                throw new IllegalArgumentException("texto esperado");
            }
            return bruto;
        }
        if (c == UUID.class) {
            return UUID.fromString(texto);
        }
        if (c == Integer.class || c == int.class) {
            return Integer.valueOf(inteiro(bruto, texto));
        }
        if (c == Long.class || c == long.class) {
            return Long.valueOf(inteiro(bruto, texto));
        }
        if (c == Short.class || c == short.class) {
            return Short.valueOf(inteiro(bruto, texto));
        }
        if (c == BigDecimal.class) {
            return new BigDecimal(texto);
        }
        if (c == Double.class || c == double.class) {
            return Double.valueOf(texto);
        }
        if (c == Float.class || c == float.class) {
            return Float.valueOf(texto);
        }
        if (c == Boolean.class || c == boolean.class) {
            if ("true".equalsIgnoreCase(texto)) {
                return Boolean.TRUE;
            }
            if ("false".equalsIgnoreCase(texto)) {
                return Boolean.FALSE;
            }
            throw new IllegalArgumentException("booleano esperado");
        }
        if (c == LocalDate.class) {
            return LocalDate.parse(texto);
        }
        if (c == LocalDateTime.class) {
            return LocalDateTime.parse(texto);
        }
        if (c == Instant.class) {
            return Instant.parse(texto);
        }
        if (c == OffsetDateTime.class) {
            return OffsetDateTime.parse(texto);
        }
        throw new IllegalArgumentException("classe não suportada: " + c.getName());
    }

    /** Número inteiro: aceita 3 e "3", recusa 3.5. */
    private static String inteiro(Object bruto, String texto) {
        if (bruto instanceof Number n) {
            BigDecimal d = new BigDecimal(n.toString());
            return d.toBigIntegerExact().toString();
        }
        return texto;
    }

    private static boolean pertence(Parametro p, Object valor, FonteDeDocumento fonte, ParametrosDoDocumento informados) {
        String procurado = String.valueOf(RepresentacaoDoTipo.valorJson(valor));
        if (!p.opcoes().isEmpty()) {
            return p.opcoes().stream().anyMatch(o -> String.valueOf(RepresentacaoDoTipo.valorJson(o.valor())).equals(procurado));
        }
        return fonte.opcao(p.nome(), valor, informados).isPresent();
    }

    private static boolean semViolacao(List<Violacao> violacoes, String nome) {
        return violacoes.stream().noneMatch(v -> nome.equals(v.parametro()));
    }
}
