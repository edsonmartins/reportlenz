package dev.reportlenz.render.documentos;

import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * Definição de um parâmetro de documento (ADR-028 §1 e §3). Imutável: cada
 * método devolve uma cópia.
 *
 * <pre>{@code
 * Parametro.selecao("inicio", LocalDate.class).obrigatorio().rotulo("Início").grupo("Período")
 * Parametro.apresentacao("mostrarPrecos", Boolean.class).padrao(true).rotulo("Mostrar preços")
 * Parametro.apresentacao("observacao", String.class).tamanhoMaximo(500).solicitar()
 * Parametro.selecao("vendedorId", UUID.class).comListaDeValores()
 * }</pre>
 *
 * A ordem do formulário é a ordem de declaração no {@link TipoDeDocumento}.
 */
public final class Parametro {

    private static final Pattern NOME = Pattern.compile("[A-Za-z_][A-Za-z0-9_]{0,63}");

    private final String nome;
    private final Papel papel;
    private final Class<?> classe;
    private final TipoDeParametro tipo;
    private final boolean obrigatorio;
    private final Object padrao;
    private final String rotulo;
    private final String grupo;
    private final Integer tamanhoMaximo;
    private final boolean solicitar;
    private final List<Opcao> opcoes;
    private final boolean listaDeValores;

    private Parametro(String nome, Papel papel, Class<?> classe, TipoDeParametro tipo, boolean obrigatorio,
            Object padrao, String rotulo, String grupo, Integer tamanhoMaximo, boolean solicitar,
            List<Opcao> opcoes, boolean listaDeValores) {
        this.nome = nome;
        this.papel = papel;
        this.classe = classe;
        this.tipo = tipo;
        this.obrigatorio = obrigatorio;
        this.padrao = padrao;
        this.rotulo = rotulo;
        this.grupo = grupo;
        this.tamanhoMaximo = tamanhoMaximo;
        this.solicitar = solicitar;
        this.opcoes = opcoes;
        this.listaDeValores = listaDeValores;
    }

    /** Parâmetro que decide QUAIS dados vêm (chega ao {@code montar}, não ao template). */
    public static Parametro selecao(String nome, Class<?> classe) {
        return novo(nome, Papel.SELECAO, classe);
    }

    /** Parâmetro que decide COMO mostrar (vira {@code $P{nome}} do template). */
    public static Parametro apresentacao(String nome, Class<?> classe) {
        return novo(nome, Papel.APRESENTACAO, classe);
    }

    private static Parametro novo(String nome, Papel papel, Class<?> classe) {
        Objects.requireNonNull(nome, "nome");
        Objects.requireNonNull(classe, "classe");
        if (!NOME.matcher(nome).matches()) {
            throw new IllegalArgumentException("nome de parâmetro inválido (ADR-028): \"" + nome
                    + "\" — letras, dígitos e _, começando por letra ou _, até 64 caracteres");
        }
        TipoDeParametro tipo = TipoDeParametro.de(classe);
        List<Opcao> opcoes = classe.isEnum()
                ? Arrays.stream(classe.getEnumConstants()).map(c -> Opcao.de(((Enum<?>) c).name(), c.toString())).toList()
                : List.of();
        return new Parametro(nome, papel, classe, tipo, false, null, nome, null, null, false, opcoes, false);
    }

    public Parametro obrigatorio() {
        return new Parametro(nome, papel, classe, tipo, true, padrao, rotulo, grupo, tamanhoMaximo, solicitar, opcoes, listaDeValores);
    }

    public Parametro padrao(Object valor) {
        return new Parametro(nome, papel, classe, tipo, obrigatorio, valor, rotulo, grupo, tamanhoMaximo, solicitar, opcoes, listaDeValores);
    }

    public Parametro rotulo(String texto) {
        return new Parametro(nome, papel, classe, tipo, obrigatorio, padrao, Objects.requireNonNull(texto), grupo, tamanhoMaximo, solicitar, opcoes, listaDeValores);
    }

    /** Grupo do formulário (ex.: "Período", "Opções"); os grupos aparecem na ordem do primeiro parâmetro de cada um. */
    public Parametro grupo(String nomeDoGrupo) {
        return new Parametro(nome, papel, classe, tipo, obrigatorio, padrao, rotulo, nomeDoGrupo, tamanhoMaximo, solicitar, opcoes, listaDeValores);
    }

    /** Só para texto: limite de caracteres (texto livre digitado pelo usuário). */
    public Parametro tamanhoMaximo(int caracteres) {
        if (tipo != TipoDeParametro.TEXTO) {
            throw new IllegalArgumentException("tamanhoMaximo só vale para parâmetro de texto: " + nome);
        }
        if (caracteres < 1) {
            throw new IllegalArgumentException("tamanhoMaximo precisa ser positivo: " + nome);
        }
        return new Parametro(nome, papel, classe, tipo, obrigatorio, padrao, rotulo, grupo, caracteres, solicitar, opcoes, listaDeValores);
    }

    /** O diálogo pergunta SEMPRE, com o valor resolvido já preenchido (ADR-028 §3). */
    public Parametro solicitar() {
        return new Parametro(nome, papel, classe, tipo, obrigatorio, padrao, rotulo, grupo, tamanhoMaximo, true, opcoes, listaDeValores);
    }

    /** Opções fixas; o valor tem de ser uma delas. */
    public Parametro opcoes(Opcao... fixas) {
        if (listaDeValores) {
            throw new IllegalArgumentException("parâmetro com lista de valores não tem opções fixas: " + nome);
        }
        return new Parametro(nome, papel, classe, tipo, obrigatorio, padrao, rotulo, grupo, tamanhoMaximo, solicitar,
                List.of(fixas), false);
    }

    /** As opções vêm de {@link FonteDeDocumento#opcoes}; o valor tem de ser uma delas. */
    public Parametro comListaDeValores() {
        if (!opcoes.isEmpty()) {
            throw new IllegalArgumentException("parâmetro com opções fixas não tem lista de valores: " + nome);
        }
        return new Parametro(nome, papel, classe, tipo, obrigatorio, padrao, rotulo, grupo, tamanhoMaximo, solicitar, opcoes, true);
    }

    public String nome() {
        return nome;
    }

    public Papel papel() {
        return papel;
    }

    public Class<?> classe() {
        return classe;
    }

    public TipoDeParametro tipo() {
        return tipo;
    }

    public boolean isObrigatorio() {
        return obrigatorio;
    }

    public Object padrao() {
        return padrao;
    }

    public String rotulo() {
        return rotulo;
    }

    public String grupo() {
        return grupo;
    }

    public Integer tamanhoMaximo() {
        return tamanhoMaximo;
    }

    public boolean isSolicitar() {
        return solicitar;
    }

    public List<Opcao> opcoes() {
        return opcoes;
    }

    public boolean temListaDeValores() {
        return listaDeValores;
    }

    /** Restrito a um conjunto de valores (fixo ou da fonte). */
    public boolean isRestrito() {
        return listaDeValores || !opcoes.isEmpty();
    }
}
