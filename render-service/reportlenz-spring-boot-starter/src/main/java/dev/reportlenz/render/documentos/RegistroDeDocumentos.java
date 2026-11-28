package dev.reportlenz.render.documentos;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

import dev.reportlenz.render.config.RecursoRegistro;

/**
 * Os tipos de documento da aplicação (ADR-028 §1): um por bean
 * {@link FonteDeDocumento}. Código repetido ou tipo inválido = a aplicação não
 * sobe. Sem nenhuma fonte, a capability fica vazia (nenhum endpoint de
 * execução responde a tipo algum).
 */
@Component
@RecursoRegistro
public class RegistroDeDocumentos {

    private static final Logger log = LoggerFactory.getLogger(RegistroDeDocumentos.class);

    public record Registrado(TipoDeDocumento tipo, FonteDeDocumento fonte) {}

    private final Map<String, Registrado> porCodigo;

    public RegistroDeDocumentos(ObjectProvider<FonteDeDocumento> fontes) {
        Map<String, Registrado> mapa = new LinkedHashMap<>();
        fontes.orderedStream().forEach(fonte -> {
            TipoDeDocumento tipo = fonte.tipo();
            Registrado anterior = mapa.putIfAbsent(tipo.codigo(), new Registrado(tipo, fonte));
            if (anterior != null) {
                throw new IllegalStateException("tipo de documento \"" + tipo.codigo() + "\" registrado duas vezes: "
                        + anterior.fonte().getClass().getName() + " e " + fonte.getClass().getName() + " (ADR-028)");
            }
        });
        this.porCodigo = Map.copyOf(mapa);
        if (!mapa.isEmpty()) {
            log.info("[DOCUMENTOS] {} tipo(s) de documento: {}", mapa.size(), mapa.keySet());
        }
    }

    public Optional<Registrado> tipo(String codigo) {
        return Optional.ofNullable(porCodigo.get(codigo));
    }

    /** Em ordem de código. */
    public List<TipoDeDocumento> tipos() {
        return porCodigo.values().stream().map(Registrado::tipo)
                .sorted(java.util.Comparator.comparing(TipoDeDocumento::codigo)).toList();
    }

    Collection<Registrado> todos() {
        return porCodigo.values();
    }
}
