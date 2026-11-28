package dev.reportlenz.render.documentos;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import dev.reportlenz.render.config.RecursoRegistro;
import dev.reportlenz.render.publish.RepositorioDeTemplates;
import dev.reportlenz.render.publish.RepositorioDeTemplates.Versao;
import dev.reportlenz.render.tenant.TenantDoReportLenz;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Vínculo tipo de documento → modelos (ADR-028 §2). A validade não é gravada:
 * é conferida contra a published visível ao tenant (ADR-027) toda vez, com
 * cache por hash do JRXML. Assim um modelo republicado no global, ou a cópia
 * do tenant, valem sem reconciliação.
 */
@Component
@RecursoRegistro
public class VinculosDeDocumentos {

    private static final Logger log = LoggerFactory.getLogger(VinculosDeDocumentos.class);

    /** Pedido de vínculo vindo da API. */
    public record PedidoDeVinculo(String codename, boolean padrao, Map<String, RepositorioDeVinculos.Constante> constantes) {}

    /** Um vínculo como o tenant o vê, com a validade conferida agora. */
    public record VinculoVisto(RepositorioDeVinculos.Vinculo vinculo, Integer versao, List<String> problemas) {

        public boolean valido() {
            return problemas.isEmpty();
        }
    }

    /** Pedido de vínculos recusado (422). */
    public static final class VinculosInvalidos extends RuntimeException {

        private final List<String> problemas;

        public VinculosInvalidos(List<String> problemas) {
            super(String.join("; ", problemas));
            this.problemas = List.copyOf(problemas);
        }

        public List<String> problemas() {
            return problemas;
        }
    }

    private final RegistroDeDocumentos registro;
    private final RepositorioDeVinculos vinculos;
    private final RepositorioDeTemplates templates;
    private final TenantDoReportLenz tenants;
    private final CompatibilidadeDeModelo compatibilidade = new CompatibilidadeDeModelo();
    private final JsonMapper json = JsonMapper.builder().build();

    public VinculosDeDocumentos(RegistroDeDocumentos registro, RepositorioDeVinculos vinculos,
            RepositorioDeTemplates templates, TenantDoReportLenz tenants) {
        this.registro = registro;
        this.vinculos = vinculos;
        this.templates = templates;
        this.tenants = tenants;
    }

    /** Os vínculos que valem para o tenant, cada um com a versão published e os problemas. */
    public List<VinculoVisto> visiveis(TipoDeDocumento tipo) {
        return vinculos.visiveis(tipo.codigo()).stream().map(v -> ver(tipo, v)).toList();
    }

    /** O vínculo de um modelo (ou o padrão, com {@code codename} null). */
    public Optional<VinculoVisto> vinculo(TipoDeDocumento tipo, String codename) {
        return vinculos.visiveis(tipo.codigo()).stream()
                .filter(v -> codename == null ? v.padrao() : v.codename().equals(codename))
                .findFirst()
                .map(v -> ver(tipo, v));
    }

    private VinculoVisto ver(TipoDeDocumento tipo, RepositorioDeVinculos.Vinculo v) {
        Optional<Versao> publicada = templates.publicada(v.codename());
        if (publicada.isEmpty()) {
            return new VinculoVisto(v, null, List.of("o modelo \"" + v.codename() + "\" não tem versão publicada"));
        }
        return new VinculoVisto(v, publicada.get().version(), problemas(tipo, publicada.get()));
    }

    /** Problemas de compatibilidade de uma versão de template com o tipo. */
    public List<String> problemas(TipoDeDocumento tipo, Versao versao) {
        return compatibilidade.verificar(tipo, versao.jrxml(), versao.jrxmlHash(), schema(versao));
    }

    /**
     * Substitui os vínculos do tipo no escopo do tenant (ADR-028 §2). Exige um
     * padrão quando a lista não é vazia, modelos published compatíveis e
     * constantes válidas. Lista vazia = volta a valer o global.
     */
    public void substituir(TipoDeDocumento tipo, List<PedidoDeVinculo> pedidos, String ator) {
        List<String> problemas = new ArrayList<>();
        Set<String> codenames = new HashSet<>();
        long padroes = pedidos.stream().filter(PedidoDeVinculo::padrao).count();
        if (!pedidos.isEmpty() && padroes != 1) {
            problemas.add("indique exatamente um modelo padrão (indicados: " + padroes + ")");
        }
        for (PedidoDeVinculo p : pedidos) {
            if (p.codename() == null || p.codename().isBlank()) {
                problemas.add("modelo sem codename");
                continue;
            }
            if (!codenames.add(p.codename())) {
                problemas.add("modelo repetido: " + p.codename());
                continue;
            }
            Optional<Versao> publicada = templates.publicada(p.codename());
            if (publicada.isEmpty()) {
                problemas.add("o modelo \"" + p.codename() + "\" não tem versão publicada");
            } else {
                problemas(tipo, publicada.get()).forEach(x -> problemas.add(p.codename() + ": " + x));
            }
            Map<String, RepositorioDeVinculos.Constante> constantes = p.constantes() == null ? Map.of() : p.constantes();
            constantes.forEach((nome, c) -> problemaDaConstante(tipo, nome, c).ifPresent(x -> problemas.add(p.codename() + ": " + x)));
        }
        if (!problemas.isEmpty()) {
            throw new VinculosInvalidos(problemas);
        }
        List<RepositorioDeVinculos.Vinculo> novos = new ArrayList<>();
        int ordem = 0;
        for (PedidoDeVinculo p : pedidos) {
            novos.add(new RepositorioDeVinculos.Vinculo(tenants.atual(), tipo.codigo(), p.codename(), p.padrao(), ordem++,
                    convertidas(tipo, p.constantes() == null ? Map.of() : p.constantes())));
        }
        vinculos.substituir(tipo.codigo(), novos, ator);
    }

    /**
     * Reconferência no publish (ADR-028 §2): a versão que vai ser publicada
     * precisa servir aos tipos aos quais o codename está vinculado no MESMO
     * escopo. Tipo que a aplicação não registra mais é ignorado.
     */
    public List<String> problemasNoPublish(Versao versao) {
        List<String> problemas = new ArrayList<>();
        for (var v : vinculos.doEscopoParaCodename(versao.tenant(), versao.codename())) {
            registro.tipo(v.tipo()).ifPresent(r ->
                    problemas(r.tipo(), versao).forEach(x -> problemas.add(v.tipo() + ": " + x)));
        }
        return problemas;
    }

    /** No boot: lista no log os vínculos inválidos de todos os escopos; o boot não falha (templates são dados). */
    @EventListener(ApplicationReadyEvent.class)
    public void conferirNoBoot() {
        int invalidos = 0;
        for (var v : vinculos.todos()) {
            var registrado = registro.tipo(v.tipo());
            if (registrado.isEmpty()) {
                log.warn("[DOCUMENTOS] vínculo de tipo não registrado (ignorado): tenant=\"{}\" tipo={} modelo={}",
                        v.tenant(), v.tipo(), v.codename());
                continue;
            }
            VinculoVisto visto = tenants.como(v.tenant(), () -> ver(registrado.get().tipo(), v));
            if (!visto.valido()) {
                invalidos++;
                log.warn("[DOCUMENTOS] vínculo inválido: tenant=\"{}\" tipo={} modelo={}: {}", v.tenant(), v.tipo(),
                        v.codename(), String.join("; ", visto.problemas()));
            }
        }
        if (invalidos > 0) {
            log.warn("[DOCUMENTOS] {} vínculo(s) inválido(s): a execução desses modelos responde 409 VINCULO_INCOMPATIVEL", invalidos);
        }
    }

    private Optional<String> problemaDaConstante(TipoDeDocumento tipo, String nome, RepositorioDeVinculos.Constante c) {
        var definicao = tipo.parametro(nome);
        if (definicao.isEmpty()) {
            return Optional.of("constante de parâmetro desconhecido: " + nome);
        }
        if (c == null || c.valor() == null) {
            return Optional.of("constante sem valor: " + nome);
        }
        var r = ValidadorDeParametros.converter(tipo, Map.of(nome, c.valor()));
        if (!r.valido()) {
            return Optional.of("constante \"" + nome + "\": " + r.violacoes().get(0).mensagem());
        }
        Parametro p = definicao.get();
        Object valor = r.parametros().comoMapa().get(nome);
        String procurado = String.valueOf(RepresentacaoDoTipo.valorJson(valor));
        if (!p.opcoes().isEmpty()
                && p.opcoes().stream().noneMatch(o -> String.valueOf(RepresentacaoDoTipo.valorJson(o.valor())).equals(procurado))) {
            return Optional.of("constante \"" + nome + "\" fora das opções");
        }
        return Optional.empty();
    }

    private static Map<String, RepositorioDeVinculos.Constante> convertidas(TipoDeDocumento tipo,
            Map<String, RepositorioDeVinculos.Constante> constantes) {
        // Na ordem dos parâmetros do tipo (a ordem do formulário), não na do JSON recebido.
        Map<String, RepositorioDeVinculos.Constante> m = new LinkedHashMap<>();
        for (Parametro p : tipo.parametros()) {
            var c = constantes.get(p.nome());
            if (c != null) {
                m.put(p.nome(), new RepositorioDeVinculos.Constante(
                        ValidadorDeParametros.converter(tipo, Map.of(p.nome(), c.valor())).parametros().comoMapa().get(p.nome()), c.fixa()));
            }
        }
        return m;
    }

    private Map<String, Object> schema(Versao versao) {
        String texto = versao.inputSchemaJson();
        return json.readValue(texto == null || texto.isBlank() ? "{}" : texto, new TypeReference<Map<String, Object>>() {});
    }
}
