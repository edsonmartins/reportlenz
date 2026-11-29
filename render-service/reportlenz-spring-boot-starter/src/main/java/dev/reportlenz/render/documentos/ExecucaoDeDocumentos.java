package dev.reportlenz.render.documentos;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import dev.reportlenz.render.config.RecursoRegistro;
import dev.reportlenz.render.pipeline.PipelineDeRender;
import dev.reportlenz.render.pipeline.ValidadorDePayload;
import dev.reportlenz.render.publish.RepositorioDeTemplates;
import dev.reportlenz.render.publish.RepositorioDeTemplates.Versao;
import dev.reportlenz.render.seguranca.IdentidadeAtual;
import dev.reportlenz.render.tenant.TenantDoReportLenz;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Execução de um documento por tipo (ADR-028 §3 e §6):
 * <ol>
 *   <li>modelo: o pedido, ou o padrão do vínculo; vínculo inválido → 409;</li>
 *   <li>parâmetros em camadas: padrão do tipo → constante não fixa → cliente
 *       (tela, usuário e {@code onAntesDeExecutar} já juntos no componente) →
 *       constante FIXA; depois a validação (422);</li>
 *   <li>dados SÓ da fonte, com os parâmetros de seleção; os de apresentação
 *       entram por cima como {@code $P};</li>
 *   <li>payload × contrato do modelo (422) → render da published do tenant →
 *       auditoria.</li>
 * </ol>
 */
@Component
@RecursoRegistro
public class ExecucaoDeDocumentos {

    public record Resultado(byte[] pdf, String codename, int versao) {}

    public static final class TipoInexistente extends RuntimeException {
        public TipoInexistente(String tipo) {
            super(tipo);
        }
    }

    /** O modelo pedido não está vinculado ao tipo para este tenant (404). */
    public static final class ModeloNaoVinculado extends RuntimeException {
        public ModeloNaoVinculado(String mensagem) {
            super(mensagem);
        }
    }

    /** Nenhum modelo vinculado ao tipo para este tenant (409). */
    public static final class SemModelo extends RuntimeException {
        public SemModelo(String mensagem) {
            super(mensagem);
        }
    }

    /** O modelo vinculado não serve mais ao tipo, ou não tem published (409). */
    public static final class VinculoIncompativel extends RuntimeException {
        private final List<String> problemas;

        public VinculoIncompativel(List<String> problemas) {
            super(String.join("; ", problemas));
            this.problemas = List.copyOf(problemas);
        }

        public List<String> problemas() {
            return problemas;
        }
    }

    /** Parâmetros recusados (422). */
    public static final class ParametrosInvalidos extends RuntimeException {
        private final List<Violacao> violacoes;

        public ParametrosInvalidos(List<Violacao> violacoes) {
            super(violacoes.toString());
            this.violacoes = List.copyOf(violacoes);
        }

        public List<Violacao> violacoes() {
            return violacoes;
        }
    }

    private final RegistroDeDocumentos registro;
    private final VinculosDeDocumentos vinculos;
    private final RepositorioDeTemplates templates;
    private final RepositorioDeImpressoes impressoes;
    private final PipelineDeRender pipeline;
    private final ValidadorDePayload validador;
    private final TenantDoReportLenz tenants;
    private final JsonMapper json = JsonMapper.builder()
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .build();

    public ExecucaoDeDocumentos(RegistroDeDocumentos registro, VinculosDeDocumentos vinculos, RepositorioDeTemplates templates,
            RepositorioDeImpressoes impressoes, PipelineDeRender pipeline, ValidadorDePayload validador, TenantDoReportLenz tenants) {
        this.registro = registro;
        this.vinculos = vinculos;
        this.templates = templates;
        this.impressoes = impressoes;
        this.pipeline = pipeline;
        this.validador = validador;
        this.tenants = tenants;
    }

    /**
     * @param modelo     codename vinculado; null = o padrão
     * @param doCliente  parâmetros enviados pelo cliente (null = não enviado)
     */
    public Resultado executar(String codigoDoTipo, String modelo, Map<String, Object> doCliente) {
        var registrado = registro.tipo(codigoDoTipo).orElseThrow(() -> new TipoInexistente(codigoDoTipo));
        TipoDeDocumento tipo = registrado.tipo();

        var visto = vinculos.vinculo(tipo, modelo).orElseThrow(() -> modelo == null
                ? new SemModelo("nenhum modelo vinculado a \"" + tipo.codigo() + "\"")
                : new ModeloNaoVinculado("\"" + modelo + "\" não está vinculado a \"" + tipo.codigo() + "\""));
        if (!visto.valido()) {
            throw new VinculoIncompativel(visto.problemas());
        }
        Versao versao = templates.publicada(visto.vinculo().codename())
                .orElseThrow(() -> new VinculoIncompativel(List.of("o modelo \"" + visto.vinculo().codename() + "\" não tem versão publicada")));

        var resolvidos = ValidadorDeParametros.validar(tipo, registrado.fonte(),
                resolver(tipo, visto.vinculo(), doCliente == null ? Map.of() : doCliente));
        if (!resolvidos.valido()) {
            throw new ParametrosInvalidos(resolvidos.violacoes());
        }

        Map<String, Object> selecao = new LinkedHashMap<>();
        Map<String, Object> apresentacao = new LinkedHashMap<>();
        resolvidos.parametros().comoMapa().forEach((nome, valor) -> {
            var papel = tipo.parametro(nome).orElseThrow().papel();
            (papel == Papel.SELECAO ? selecao : apresentacao).put(nome, valor);
        });

        Map<String, Object> payload = comoJson(registrado.fonte().montar(new ParametrosDoDocumento(selecao)), tipo);
        apresentacao.forEach((nome, valor) -> payload.put(nome, RepresentacaoDoTipo.valorJson(valor)));

        validador.validar(schema(versao), payload);
        byte[] pdf = pipeline.renderizarPdf(versao.jrxml(), payload);

        Map<String, Object> selecaoAuditada = new LinkedHashMap<>();
        selecao.forEach((nome, valor) -> selecaoAuditada.put(nome, RepresentacaoDoTipo.valorJson(valor)));
        impressoes.registrar(tenants.atual(), tipo.codigo(), versao.codename(), versao.version(), IdentidadeAtual.ator(),
                selecaoAuditada, List.copyOf(apresentacao.keySet()));
        return new Resultado(pdf, versao.codename(), versao.version());
    }

    /** Camadas do ADR-028 §3 que o servidor aplica; o cliente já juntou tela, usuário e onAntesDeExecutar. */
    static Map<String, Object> resolver(TipoDeDocumento tipo, RepositorioDeVinculos.Vinculo vinculo, Map<String, Object> doCliente) {
        Map<String, Object> valores = new LinkedHashMap<>();
        for (Parametro p : tipo.parametros()) {
            if (p.padrao() != null) {
                valores.put(p.nome(), p.padrao());
            }
        }
        vinculo.constantes().forEach((nome, c) -> {
            if (!c.fixa()) {
                valores.put(nome, c.valor());
            }
        });
        doCliente.forEach((nome, valor) -> {
            if (valor != null) {
                valores.put(nome, valor);
            }
        });
        vinculo.constantes().forEach((nome, c) -> {
            if (c.fixa()) {
                valores.put(nome, c.valor());
            }
        });
        return valores;
    }

    private Map<String, Object> comoJson(Object dados, TipoDeDocumento tipo) {
        if (dados == null) {
            throw new IllegalStateException("a fonte de \"" + tipo.codigo() + "\" devolveu null; lance DocumentoNaoEncontrado");
        }
        Object arvore = json.readValue(json.writeValueAsString(dados), Object.class);
        if (!(arvore instanceof Map<?, ?>)) {
            throw new IllegalStateException("a fonte de \"" + tipo.codigo() + "\" precisa devolver um objeto (record ou Map)");
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> mapa = (Map<String, Object>) semNulos(arvore);
        return mapa;
    }

    /**
     * Valor nulo é campo ausente (0.2.1): o contrato declara o tipo do valor (RFC-002), e um {@code null} de record ou de
     * Map violaria o {@code inputSchema}. O campo ausente chega ao template como nulo, igual.
     */
    @SuppressWarnings("unchecked")
    static Object semNulos(Object no) {
        if (no instanceof Map<?, ?> m) {
            Map<String, Object> limpo = new LinkedHashMap<>();
            ((Map<String, Object>) m).forEach((k, v) -> {
                if (v != null) {
                    limpo.put(k, semNulos(v));
                }
            });
            return limpo;
        }
        if (no instanceof List<?> l) {
            return l.stream().map(ExecucaoDeDocumentos::semNulos).toList();
        }
        return no;
    }

    private Map<String, Object> schema(Versao versao) {
        String texto = versao.inputSchemaJson();
        return json.readValue(texto == null || texto.isBlank() ? "{}" : texto, new TypeReference<Map<String, Object>>() {});
    }
}
