package dev.reportlenz.render.documentos;

import java.time.temporal.TemporalAccessor;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** JSON de um tipo de documento para o designer e o componente de impressão (ADR-028 §6). */
public final class RepresentacaoDoTipo {

    private RepresentacaoDoTipo() {}

    public static Map<String, Object> de(TipoDeDocumento tipo) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("codigo", tipo.codigo());
        m.put("descricao", tipo.descricao());
        m.put("contrato", tipo.contrato());
        m.put("parametros", tipo.parametros().stream().map(RepresentacaoDoTipo::de).toList());
        return m;
    }

    public static Map<String, Object> de(Parametro p) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("nome", p.nome());
        m.put("papel", p.papel().name().toLowerCase(java.util.Locale.ROOT));
        m.put("tipo", p.tipo().name().toLowerCase(java.util.Locale.ROOT));
        m.put("obrigatorio", p.isObrigatorio());
        m.put("rotulo", p.rotulo());
        if (p.grupo() != null) {
            m.put("grupo", p.grupo());
        }
        if (p.padrao() != null) {
            m.put("padrao", valorJson(p.padrao()));
        }
        if (p.tamanhoMaximo() != null) {
            m.put("tamanhoMaximo", p.tamanhoMaximo());
        }
        m.put("solicitar", p.isSolicitar());
        if (!p.opcoes().isEmpty()) {
            m.put("opcoes", opcoes(p.opcoes()));
        }
        m.put("listaDeValores", p.temListaDeValores());
        return m;
    }

    public static List<Map<String, Object>> opcoes(List<Opcao> opcoes) {
        return opcoes.stream().map(o -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("valor", valorJson(o.valor()));
            m.put("rotulo", o.rotulo());
            return m;
        }).toList();
    }

    /** Valor de parâmetro na forma do JSON (datas ISO-8601, enum pelo nome, UUID como texto). */
    public static Object valorJson(Object valor) {
        if (valor instanceof Enum<?> e) {
            return e.name();
        }
        if (valor instanceof TemporalAccessor || valor instanceof UUID) {
            return valor.toString();
        }
        return valor;
    }
}
