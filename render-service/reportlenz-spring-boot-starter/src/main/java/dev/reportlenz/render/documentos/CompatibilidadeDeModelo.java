package dev.reportlenz.render.documentos;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import net.sf.jasperreports.engine.JRParameter;
import net.sf.jasperreports.engine.design.JasperDesign;
import net.sf.jasperreports.engine.xml.JRXmlLoader;

/**
 * Um modelo serve a um tipo de documento? (ADR-028 §2)
 *
 * <ul>
 *   <li>todo {@code $P} do template precisa ser parâmetro de APRESENTAÇÃO do tipo, com tipo compatível;
 *       se o template o exige, o tipo precisa garanti-lo (obrigatório ou com padrão);</li>
 *   <li>todo campo do template precisa existir no contrato, com o mesmo tipo JSON (inteiro cabe em
 *       número; data e data-hora não se misturam), e o que o template exige o contrato também exige;</li>
 *   <li>campo do contrato que o template não usa é permitido.</li>
 * </ul>
 *
 * Os {@code $P} vêm do JRXML (o {@code inputSchema} do template mistura
 * parâmetros e campos no mesmo payload, RFC-002 §2). Resultado em cache por
 * tipo + {@code jrxmlHash}: a published é imutável.
 */
public final class CompatibilidadeDeModelo {

    private static final int LIMITE_DO_CACHE = 512;

    private final Map<String, List<String>> cache = new ConcurrentHashMap<>();

    /** @return problemas; vazio = compatível */
    public List<String> verificar(TipoDeDocumento tipo, String jrxml, String jrxmlHash, Map<String, Object> inputSchemaDoModelo) {
        String chave = tipo.codigo() + "|" + jrxmlHash;
        List<String> emCache = cache.get(chave);
        if (emCache != null) {
            return emCache;
        }
        List<String> problemas = List.copyOf(calcular(tipo, jrxml, inputSchemaDoModelo));
        if (cache.size() >= LIMITE_DO_CACHE) {
            cache.clear();
        }
        cache.put(chave, problemas);
        return problemas;
    }

    static List<String> calcular(TipoDeDocumento tipo, String jrxml, Map<String, Object> schemaDoModelo) {
        List<String> problemas = new ArrayList<>();
        Set<String> parametrosDoModelo;
        try {
            parametrosDoModelo = parametrosDeclarados(jrxml);
        } catch (Exception e) {
            return List.of("o JRXML do modelo não carrega: " + e.getMessage());
        }
        Map<String, Object> propriedades = propriedades(schemaDoModelo);
        Set<String> exigidos = exigidos(schemaDoModelo);
        Map<String, Object> contrato = propriedades(tipo.contrato());
        Set<String> exigidosNoContrato = exigidos(tipo.contrato());

        for (String nome : parametrosDoModelo) {
            var definicao = tipo.parametro(nome).filter(p -> p.papel() == Papel.APRESENTACAO);
            if (definicao.isEmpty()) {
                problemas.add("$P{" + nome + "} não é parâmetro de apresentação de \"" + tipo.codigo() + "\"");
                continue;
            }
            Parametro p = definicao.get();
            Object noModelo = propriedades.get(nome);
            if (noModelo instanceof Map<?, ?> schemaDoParametro
                    && !cabe(Map.of("type", p.tipo().tipoJson(), "format", formatoOuVazio(p.tipo())), asMapa(schemaDoParametro))) {
                problemas.add("$P{" + nome + "}: o modelo espera " + descrever(asMapa(schemaDoParametro))
                        + " e o tipo declara " + p.tipo().name().toLowerCase(java.util.Locale.ROOT));
            }
            if (exigidos.contains(nome) && !p.isObrigatorio() && p.padrao() == null) {
                problemas.add("$P{" + nome + "} é exigido pelo modelo e o tipo não o garante (nem obrigatório nem com padrão)");
            }
        }

        for (Map.Entry<String, Object> e : propriedades.entrySet()) {
            if (parametrosDoModelo.contains(e.getKey())) {
                continue;
            }
            comparar(e.getKey(), asMapa(e.getValue()), contrato.get(e.getKey()),
                    exigidos.contains(e.getKey()), exigidosNoContrato.contains(e.getKey()), problemas);
        }
        return problemas;
    }

    private static void comparar(String caminho, Map<String, Object> noModelo, Object noContratoBruto,
            boolean exigidoNoModelo, boolean exigidoNoContrato, List<String> problemas) {
        if (!(noContratoBruto instanceof Map<?, ?> m)) {
            problemas.add("campo \"" + caminho + "\" não existe no contrato");
            return;
        }
        Map<String, Object> noContrato = asMapa(m);
        if (exigidoNoModelo && !exigidoNoContrato) {
            problemas.add("campo \"" + caminho + "\" é exigido pelo modelo e opcional no contrato");
        }
        String tipoNoModelo = String.valueOf(noModelo.get("type"));
        if ("object".equals(tipoNoModelo)) {
            if (!"object".equals(noContrato.get("type"))) {
                problemas.add("campo \"" + caminho + "\": o modelo espera objeto e o contrato tem " + descrever(noContrato));
                return;
            }
            Map<String, Object> filhosDoContrato = propriedades(noContrato);
            Set<String> exigidosDoModelo = exigidos(noModelo);
            Set<String> exigidosDoContrato = exigidos(noContrato);
            propriedades(noModelo).forEach((nome, filho) -> comparar(caminho + "." + nome, asMapa(filho),
                    filhosDoContrato.get(nome), exigidosDoModelo.contains(nome), exigidosDoContrato.contains(nome), problemas));
            return;
        }
        if ("array".equals(tipoNoModelo)) {
            if (!"array".equals(noContrato.get("type"))) {
                problemas.add("campo \"" + caminho + "\": o modelo espera coleção e o contrato tem " + descrever(noContrato));
                return;
            }
            Map<String, Object> itensDoModelo = asMapa(noModelo.get("items"));
            Map<String, Object> itensDoContrato = asMapa(noContrato.get("items"));
            Set<String> exigidosDoModelo = exigidos(itensDoModelo);
            Set<String> exigidosDoContrato = exigidos(itensDoContrato);
            Map<String, Object> filhosDoContrato = propriedades(itensDoContrato);
            propriedades(itensDoModelo).forEach((nome, filho) -> comparar(caminho + "[]." + nome, asMapa(filho),
                    filhosDoContrato.get(nome), exigidosDoModelo.contains(nome), exigidosDoContrato.contains(nome), problemas));
            return;
        }
        if (!cabe(noContrato, noModelo)) {
            problemas.add("campo \"" + caminho + "\": o modelo espera " + descrever(noModelo) + " e o contrato tem " + descrever(noContrato));
        }
    }

    /** O valor descrito por {@code fornecido} cabe no que {@code esperado} pede? */
    private static boolean cabe(Map<String, ?> fornecido, Map<String, ?> esperado) {
        String tipoFornecido = String.valueOf(fornecido.get("type"));
        String tipoEsperado = String.valueOf(esperado.get("type"));
        boolean tipoCabe = tipoFornecido.equals(tipoEsperado) || ("integer".equals(tipoFornecido) && "number".equals(tipoEsperado));
        return tipoCabe && formato(fornecido).equals(formato(esperado));
    }

    private static String formato(Map<String, ?> schema) {
        Object f = schema.get("format");
        return f == null ? "" : String.valueOf(f);
    }

    private static String formatoOuVazio(TipoDeParametro tipo) {
        return tipo.formato() == null ? "" : tipo.formato();
    }

    private static String descrever(Map<String, ?> schema) {
        String f = formato(schema);
        return schema.get("type") + (f.isEmpty() ? "" : " (" + f + ")");
    }

    static Set<String> parametrosDeclarados(String jrxml) throws Exception {
        JasperDesign design = JRXmlLoader.load(new ByteArrayInputStream(jrxml.getBytes(UTF_8)));
        Set<String> nomes = new LinkedHashSet<>();
        for (JRParameter p : design.getParametersList()) {
            if (!p.isSystemDefined()) {
                nomes.add(p.getName());
            }
        }
        return nomes;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> asMapa(Object valor) {
        return valor instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    private static Map<String, Object> propriedades(Map<String, Object> schema) {
        return new LinkedHashMap<>(asMapa(schema.get("properties")));
    }

    private static Set<String> exigidos(Map<String, Object> schema) {
        Object r = schema.get("required");
        Set<String> nomes = new LinkedHashSet<>();
        if (r instanceof Collection<?> c) {
            c.forEach(n -> nomes.add(String.valueOf(n)));
        }
        return nomes;
    }
}
