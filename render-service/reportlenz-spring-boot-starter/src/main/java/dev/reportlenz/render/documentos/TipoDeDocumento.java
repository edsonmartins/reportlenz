package dev.reportlenz.render.documentos;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Tipo de documento (ADR-028 §1): código estável, contrato dos dados e
 * parâmetros na ordem do formulário. Imutável.
 *
 * <pre>{@code
 * TipoDeDocumento.de("vendas.pedidos-por-periodo")
 *     .descricao("Pedidos por período")
 *     .contrato(PedidosPorPeriodo.class)                    // record → inputSchema
 *     .parametro(Parametro.selecao("inicio", LocalDate.class).obrigatorio().grupo("Período"))
 *     .parametro(Parametro.selecao("fim", LocalDate.class).obrigatorio().grupo("Período"))
 *     .parametro(Parametro.apresentacao("mostrarPrecos", Boolean.class).padrao(true).grupo("Opções"))
 *     .build();
 * }</pre>
 *
 * Regras conferidas no {@link Construtor#build()} (falha = a aplicação não sobe):
 * código válido, contrato presente, nomes de parâmetro únicos, padrão e
 * opções do tipo declarado, e parâmetro de apresentação sem colidir com
 * propriedade de topo do contrato (um parâmetro nunca sobrescreve dado).
 */
public final class TipoDeDocumento {

    private static final Pattern CODIGO = Pattern.compile("[a-z0-9][a-z0-9._-]{0,99}");

    private final String codigo;
    private final String descricao;
    private final Map<String, Object> contrato;
    private final List<Parametro> parametros;

    private TipoDeDocumento(Construtor c) {
        this.codigo = c.codigo;
        this.descricao = c.descricao == null ? c.codigo : c.descricao;
        this.contrato = Collections.unmodifiableMap(new LinkedHashMap<>(c.contrato));
        this.parametros = List.copyOf(c.parametros);
    }

    public static Construtor de(String codigo) {
        return new Construtor(codigo);
    }

    public String codigo() {
        return codigo;
    }

    public String descricao() {
        return descricao;
    }

    /** O {@code inputSchema} dos dados que {@link FonteDeDocumento#montar} devolve. */
    public Map<String, Object> contrato() {
        return contrato;
    }

    /** Na ordem de declaração (a ordem do formulário). */
    public List<Parametro> parametros() {
        return parametros;
    }

    public Optional<Parametro> parametro(String nome) {
        return parametros.stream().filter(p -> p.nome().equals(nome)).findFirst();
    }

    public List<Parametro> parametros(Papel papel) {
        return parametros.stream().filter(p -> p.papel() == papel).toList();
    }

    public static final class Construtor {

        private final String codigo;
        private String descricao;
        private Map<String, Object> contrato;
        private final List<Parametro> parametros = new ArrayList<>();

        private Construtor(String codigo) {
            this.codigo = Objects.requireNonNull(codigo, "codigo");
        }

        public Construtor descricao(String texto) {
            this.descricao = texto;
            return this;
        }

        /** Contrato a partir de um record (ver {@link ContratoDeRecord}). */
        public Construtor contrato(Class<?> record) {
            this.contrato = ContratoDeRecord.inputSchema(record);
            return this;
        }

        /** Contrato dado como JSON Schema 2020-12 (objeto na raiz). */
        public Construtor contrato(Map<String, Object> inputSchema) {
            this.contrato = Objects.requireNonNull(inputSchema, "inputSchema");
            return this;
        }

        public Construtor parametro(Parametro parametro) {
            parametros.add(Objects.requireNonNull(parametro, "parametro"));
            return this;
        }

        public TipoDeDocumento build() {
            if (!CODIGO.matcher(codigo).matches()) {
                throw invalido("código inválido: minúsculas, dígitos, '.', '_' e '-', até 100 caracteres");
            }
            if ("tipos".equals(codigo)) {
                throw invalido("o código \"tipos\" é reservado (rota GET /documentos/tipos)");
            }
            if (contrato == null) {
                throw invalido("sem contrato: declare contrato(record) ou contrato(inputSchema)");
            }
            if (!"object".equals(contrato.get("type"))) {
                throw invalido("o contrato precisa ter um objeto na raiz (\"type\": \"object\")");
            }
            Set<String> nomes = new LinkedHashSet<>();
            Set<String> topoDoContrato = propriedadesDeTopo(contrato);
            for (Parametro p : parametros) {
                if (!nomes.add(p.nome())) {
                    throw invalido("parâmetro repetido: " + p.nome());
                }
                if (p.papel() == Papel.APRESENTACAO && topoDoContrato.contains(p.nome())) {
                    throw invalido("o parâmetro de apresentação \"" + p.nome()
                            + "\" tem o nome de um campo do contrato; um parâmetro não pode sobrescrever dado");
                }
                if (p.padrao() != null && !p.classe().isInstance(p.padrao())
                        && !(p.classe().isPrimitive() && TipoDeParametro.de(p.padrao().getClass()) == p.tipo())) {
                    throw invalido("o padrão de \"" + p.nome() + "\" não é " + p.classe().getSimpleName());
                }
                if (p.isRestrito() && p.padrao() != null && !p.temListaDeValores()
                        && p.opcoes().stream().noneMatch(o -> String.valueOf(o.valor()).equals(textoDoPadrao(p.padrao())))) {
                    throw invalido("o padrão de \"" + p.nome() + "\" não está entre as opções");
                }
            }
            return new TipoDeDocumento(this);
        }

        private static String textoDoPadrao(Object padrao) {
            return padrao instanceof Enum<?> e ? e.name() : String.valueOf(padrao);
        }

        private IllegalStateException invalido(String motivo) {
            return new IllegalStateException("tipo de documento \"" + codigo + "\": " + motivo + " (ADR-028)");
        }

        @SuppressWarnings("unchecked")
        private static Set<String> propriedadesDeTopo(Map<String, Object> schema) {
            Object props = schema.get("properties");
            return props instanceof Map<?, ?> m ? ((Map<String, Object>) m).keySet() : Set.of();
        }
    }
}
