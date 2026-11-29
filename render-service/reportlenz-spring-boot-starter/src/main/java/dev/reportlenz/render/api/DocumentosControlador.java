package dev.reportlenz.render.api;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import dev.reportlenz.render.config.RecursoRegistro;
import dev.reportlenz.render.documentos.ExecucaoDeDocumentos;
import dev.reportlenz.render.documentos.Opcao;
import dev.reportlenz.render.documentos.Parametro;
import dev.reportlenz.render.documentos.RegistroDeDocumentos;
import dev.reportlenz.render.documentos.RepositorioDeVinculos;
import dev.reportlenz.render.documentos.RepresentacaoDoTipo;
import dev.reportlenz.render.documentos.ValidadorDeParametros;
import dev.reportlenz.render.documentos.VinculosDeDocumentos;
import dev.reportlenz.render.seguranca.IdentidadeAtual;

/** Documentos por tipo (ADR-028 §6). */
@RestController
@RecursoRegistro
public class DocumentosControlador {

    /** Teto de opções devolvidas por consulta: a lista é para escolher, não para exportar. */
    static final int MAXIMO_DE_OPCOES = 200;

    /** Prefixo dos parâmetros já informados na query string ({@code p.estabelecimentoId=...}). */
    static final String PREFIXO_INFORMADO = "p.";

    private final RegistroDeDocumentos registro;
    private final VinculosDeDocumentos vinculos;
    private final ExecucaoDeDocumentos execucao;

    public DocumentosControlador(RegistroDeDocumentos registro, VinculosDeDocumentos vinculos, ExecucaoDeDocumentos execucao) {
        this.registro = registro;
        this.vinculos = vinculos;
        this.execucao = execucao;
    }

    /** Tipos, contrato e parâmetros — a galeria "Novo modelo para…" do designer. */
    @GetMapping("/documentos/tipos")
    public List<Map<String, Object>> tipos() {
        return registro.tipos().stream().map(RepresentacaoDoTipo::de).toList();
    }

    /**
     * Lista de valores de um parâmetro (ADR-028 §3). Os parâmetros já
     * informados vão como {@code p.<nome>=<valor>} e alimentam a lista
     * dependente; {@code busca} filtra pelo texto digitado.
     */
    @GetMapping("/documentos/{tipo}/parametros/{nome}/opcoes")
    public ResponseEntity<?> opcoes(@PathVariable String tipo, @PathVariable String nome,
            @RequestParam(required = false) String busca, @RequestParam Map<String, String> query) {
        var registrado = registro.tipo(tipo).orElse(null);
        if (registrado == null) {
            return naoEncontrado("TIPO_INEXISTENTE", tipo);
        }
        Parametro parametro = registrado.tipo().parametro(nome).orElse(null);
        if (parametro == null) {
            return naoEncontrado("PARAMETRO_INEXISTENTE", tipo + "." + nome);
        }
        if (!parametro.isRestrito()) {
            return ResponseEntity.badRequest().body(new TratadorDeErros.ErroResponse("SEM_OPCOES",
                    "\"" + nome + "\" não tem opções nem lista de valores"));
        }

        List<Opcao> opcoes;
        if (parametro.temListaDeValores()) {
            Map<String, String> informados = new LinkedHashMap<>();
            query.forEach((chave, valor) -> {
                if (chave.startsWith(PREFIXO_INFORMADO) && !chave.equals(PREFIXO_INFORMADO + nome)) {
                    informados.put(chave.substring(PREFIXO_INFORMADO.length()), valor);
                }
            });
            var convertidos = ValidadorDeParametros.converter(registrado.tipo(), informados);
            if (!convertidos.valido()) {
                return ResponseEntity.unprocessableEntity().body(new TratadorDeErros.ErroDeParametrosResponse(
                        "PARAMETROS_INVALIDOS", "parâmetros informados inválidos", convertidos.violacoes()));
            }
            opcoes = registrado.fonte().opcoes(nome, busca, convertidos.parametros());
        } else {
            String filtro = busca == null ? "" : busca.strip().toLowerCase(Locale.ROOT);
            opcoes = parametro.opcoes().stream()
                    .filter(o -> filtro.isEmpty() || o.rotulo().toLowerCase(Locale.ROOT).contains(filtro))
                    .toList();
        }
        List<Opcao> limitadas = opcoes == null ? List.of() : opcoes.stream().limit(MAXIMO_DE_OPCOES).toList();
        return ResponseEntity.ok(RepresentacaoDoTipo.opcoes(limitadas));
    }

    /**
     * O tipo com os modelos que valem para o tenant (ADR-028 §6): padrão,
     * constantes, versão published e validade conferida agora.
     */
    @GetMapping("/documentos/{tipo}")
    public ResponseEntity<?> tipo(@PathVariable String tipo) {
        var registrado = registro.tipo(tipo).orElse(null);
        if (registrado == null) {
            return naoEncontrado("TIPO_INEXISTENTE", tipo);
        }
        Map<String, Object> corpo = RepresentacaoDoTipo.de(registrado.tipo());
        corpo.put("modelos", vinculos.visiveis(registrado.tipo()).stream().map(DocumentosControlador::representar).toList());
        return ResponseEntity.ok(corpo);
    }

    /** Uma constante no corpo do PUT. */
    public record ConstanteRequest(Object valor, boolean fixa) {}

    public record ModeloRequest(String codename, boolean padrao, Map<String, ConstanteRequest> constantes) {}

    public record VinculosRequest(List<ModeloRequest> modelos) {}

    /**
     * Substitui os vínculos do tipo no escopo do tenant (ADR-028 §2); lista
     * vazia volta a valer o global. 422 {@code VINCULOS_INVALIDOS} com a lista.
     */
    @PutMapping("/documentos/{tipo}/vinculos")
    public ResponseEntity<?> vincular(@PathVariable String tipo, @RequestBody VinculosRequest request) {
        var registrado = registro.tipo(tipo).orElse(null);
        if (registrado == null) {
            return naoEncontrado("TIPO_INEXISTENTE", tipo);
        }
        List<VinculosDeDocumentos.PedidoDeVinculo> pedidos = new ArrayList<>();
        for (ModeloRequest m : request.modelos() == null ? List.<ModeloRequest>of() : request.modelos()) {
            Map<String, RepositorioDeVinculos.Constante> constantes = new LinkedHashMap<>();
            if (m.constantes() != null) {
                m.constantes().forEach((nome, c) -> constantes.put(nome,
                        c == null ? null : new RepositorioDeVinculos.Constante(c.valor(), c.fixa())));
            }
            pedidos.add(new VinculosDeDocumentos.PedidoDeVinculo(m.codename(), m.padrao(), constantes));
        }
        vinculos.substituir(registrado.tipo(), pedidos, IdentidadeAtual.ator());
        return tipo(tipo);
    }

    public record ExecutarRequest(String modelo, Map<String, Object> parametros) {}

    /**
     * Executa o documento (ADR-028 §6): dados da fonte, parâmetros em camadas,
     * render da published do tenant e auditoria. PDF inline.
     */
    @PostMapping("/documentos/{tipo}/pdf")
    public ResponseEntity<byte[]> pdf(@PathVariable String tipo, @RequestBody(required = false) ExecutarRequest request) {
        ExecutarRequest r = request == null ? new ExecutarRequest(null, Map.of()) : request;
        var resultado = execucao.executar(tipo, r.modelo() == null || r.modelo().isBlank() ? null : r.modelo(), r.parametros());
        return ResponseEntity.ok()
                .contentType(org.springframework.http.MediaType.APPLICATION_PDF)
                .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION,
                        org.springframework.http.ContentDisposition.inline().filename(tipo + ".pdf").build().toString())
                .header("X-ReportLenz-Modelo", resultado.codename())
                .header("X-ReportLenz-Versao", String.valueOf(resultado.versao()))
                .body(resultado.pdf());
    }

    private static Map<String, Object> representar(VinculosDeDocumentos.VinculoVisto visto) {
        var v = visto.vinculo();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("codename", v.codename());
        m.put("padrao", v.padrao());
        m.put("global", v.global());
        m.put("versao", visto.versao());
        m.put("valido", visto.valido());
        m.put("problemas", visto.problemas());
        List<Map<String, Object>> constantes = new ArrayList<>();
        v.constantes().forEach((nome, c) -> {
            Map<String, Object> cm = new LinkedHashMap<>();
            cm.put("parametro", nome);
            cm.put("valor", RepresentacaoDoTipo.valorJson(c.valor()));
            cm.put("fixa", c.fixa());
            constantes.add(cm);
        });
        m.put("constantes", constantes);
        return m;
    }

    private static ResponseEntity<TratadorDeErros.ErroResponse> naoEncontrado(String codigo, String alvo) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new TratadorDeErros.ErroResponse(codigo, alvo));
    }
}
