package dev.reportlenz.render.api;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import dev.reportlenz.render.config.RecursoRegistro;
import dev.reportlenz.render.documentos.RegistroDeDocumentos;
import dev.reportlenz.render.documentos.RepresentacaoDoTipo;

/** Documentos por tipo (ADR-028 §6). */
@RestController
@RecursoRegistro
public class DocumentosControlador {

    private final RegistroDeDocumentos registro;

    public DocumentosControlador(RegistroDeDocumentos registro) {
        this.registro = registro;
    }

    /** Tipos, contrato e parâmetros — a galeria "Novo modelo para…" do designer. */
    @GetMapping("/documentos/tipos")
    public List<Map<String, Object>> tipos() {
        return registro.tipos().stream().map(RepresentacaoDoTipo::de).toList();
    }
}
