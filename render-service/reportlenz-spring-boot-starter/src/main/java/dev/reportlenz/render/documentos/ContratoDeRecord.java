package dev.reportlenz.render.documentos;

import java.lang.reflect.ParameterizedType;
import java.lang.reflect.RecordComponent;
import java.lang.reflect.Type;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * {@code inputSchema} (JSON Schema 2020-12, RFC-002) a partir de um
 * {@code record} Java (ADR-028 §1), na mesma forma que o jrxml-core emite:
 *
 * <ul>
 *   <li>escalar → {@code string|integer|number|boolean}, datas com {@code format};</li>
 *   <li>record aninhado → objeto (no designer, campos pontuados {@code cliente.nome});</li>
 *   <li>{@code List/Set<record>} → {@code array} de objeto (coleção com itemFields);</li>
 *   <li>{@code Optional<T>} → T, não exigido; {@link Obrigatorio} ou primitivo → exigido.</li>
 * </ul>
 *
 * Coleção de escalar, mapa e ciclo de records não têm forma no contrato e
 * são recusados.
 */
public final class ContratoDeRecord {

    static final String SCHEMA_2020_12 = "https://json-schema.org/draft/2020-12/schema";

    private ContratoDeRecord() {}

    public static Map<String, Object> inputSchema(Class<?> record) {
        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("$schema", SCHEMA_2020_12);
        schema.putAll(objeto(record, new ArrayList<>()));
        return schema;
    }

    private static Map<String, Object> objeto(Class<?> record, List<Class<?>> caminho) {
        if (!record.isRecord()) {
            throw new IllegalArgumentException("o contrato precisa ser um record (ADR-028): " + record.getName());
        }
        if (caminho.contains(record)) {
            throw new IllegalArgumentException("ciclo de records no contrato (ADR-028): " + record.getName());
        }
        caminho.add(record);
        Map<String, Object> propriedades = new LinkedHashMap<>();
        List<String> exigidos = new ArrayList<>();
        for (RecordComponent c : record.getRecordComponents()) {
            Type tipo = c.getGenericType();
            boolean opcional = false;
            if (tipo instanceof ParameterizedType p && p.getRawType() == Optional.class) {
                tipo = p.getActualTypeArguments()[0];
                opcional = true;
            }
            propriedades.put(c.getName(), propriedade(record, c.getName(), tipo, caminho));
            boolean exigido = !opcional && (c.isAnnotationPresent(Obrigatorio.class) || c.getType().isPrimitive());
            if (exigido) {
                exigidos.add(c.getName());
            }
        }
        caminho.remove(caminho.size() - 1);
        Map<String, Object> obj = new LinkedHashMap<>();
        obj.put("type", "object");
        if (!exigidos.isEmpty()) {
            obj.put("required", exigidos);
        }
        obj.put("properties", propriedades);
        return obj;
    }

    private static Map<String, Object> propriedade(Class<?> dono, String nome, Type tipo, List<Class<?>> caminho) {
        if (tipo instanceof ParameterizedType p && p.getRawType() instanceof Class<?> bruto
                && (List.class.equals(bruto) || Set.class.equals(bruto) || Collection.class.equals(bruto))) {
            Type item = p.getActualTypeArguments()[0];
            if (item instanceof Class<?> classeDoItem && classeDoItem.isRecord()) {
                Map<String, Object> array = new LinkedHashMap<>();
                array.put("type", "array");
                array.put("items", objeto(classeDoItem, caminho));
                return array;
            }
            throw new IllegalArgumentException(erro(dono, nome, "coleção precisa ser de record (cada item é uma linha)"));
        }
        if (!(tipo instanceof Class<?> classe)) {
            throw new IllegalArgumentException(erro(dono, nome, "tipo sem forma no contrato: " + tipo.getTypeName()));
        }
        if (classe.isRecord()) {
            return objeto(classe, caminho);
        }
        TipoDeParametro escalar;
        try {
            escalar = TipoDeParametro.de(classe);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(erro(dono, nome, "tipo sem forma no contrato: " + classe.getName()), e);
        }
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("type", escalar.tipoJson());
        if (escalar.formato() != null) {
            s.put("format", escalar.formato());
        }
        return s;
    }

    private static String erro(Class<?> dono, String nome, String motivo) {
        return "contrato " + dono.getSimpleName() + "." + nome + ": " + motivo + " (ADR-028)";
    }
}
