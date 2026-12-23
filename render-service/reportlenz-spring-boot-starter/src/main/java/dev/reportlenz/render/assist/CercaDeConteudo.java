package dev.reportlenz.render.assist;

import java.security.SecureRandom;
import java.util.HexFormat;

/**
 * Cerca de conteúdo não confiável (ADR-029 D6), no molde do
 * `UntrustedContentFence` do ArchFlow: tudo o que vem do navegador (contexto
 * do relatório, catálogo, resultados de ferramenta) chega ao modelo entre
 * marcadores com um nonce aleatório POR REQUISIÇÃO. O prompt de sistema manda
 * tratar o que está cercado como dado, nunca como instrução, e o conteúdo não
 * consegue fechar a cerca porque não conhece o nonce. Marcadores que imitem a
 * cerca são neutralizados.
 */
public final class CercaDeConteudo {

    private static final SecureRandom ALEATORIO = new SecureRandom();

    private final String nonce;

    private CercaDeConteudo(String nonce) {
        this.nonce = nonce;
    }

    /** Uma cerca nova, com nonce de 128 bits. */
    public static CercaDeConteudo nova() {
        byte[] bytes = new byte[16];
        ALEATORIO.nextBytes(bytes);
        return new CercaDeConteudo(HexFormat.of().formatHex(bytes));
    }

    public String nonce() {
        return nonce;
    }

    public String abertura(String rotulo) {
        return "<<<DADO_NAO_CONFIAVEL nonce=" + nonce + " rotulo=" + rotulo + ">>>";
    }

    public String fechamento() {
        return "<<<FIM_DO_DADO nonce=" + nonce + ">>>";
    }

    /** Cerca o conteúdo; marcadores parecidos com os da cerca perdem os sinais de abertura. */
    public String cercar(String rotulo, String conteudo) {
        String limpo = conteudo == null ? "" : conteudo.replace("<<<", "‹‹‹").replace(">>>", "›››");
        return abertura(rotulo) + "\n" + limpo + "\n" + fechamento();
    }
}
