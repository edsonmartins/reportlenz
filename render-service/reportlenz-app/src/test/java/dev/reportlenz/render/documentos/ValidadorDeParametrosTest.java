package dev.reportlenz.render.documentos;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;

/** Conversão e validação de parâmetros (ADR-028 §3, tarefa 1.4). */
class ValidadorDeParametrosTest {

    record Dados(BigDecimal total) {}

    enum Via { CLIENTE, VENDEDOR }

    private final AtomicInteger validacoesCruzadas = new AtomicInteger();

    private final TipoDeDocumento tipo = TipoDeDocumento.de("vendas.periodo").contrato(Dados.class)
            .parametro(Parametro.selecao("inicio", LocalDate.class).obrigatorio())
            .parametro(Parametro.selecao("fim", LocalDate.class).obrigatorio())
            .parametro(Parametro.selecao("vendedorId", String.class).comListaDeValores())
            .parametro(Parametro.apresentacao("copias", Integer.class))
            .parametro(Parametro.apresentacao("via", Via.class))
            .parametro(Parametro.apresentacao("observacao", String.class).tamanhoMaximo(5))
            .parametro(Parametro.apresentacao("ordem", String.class).opcoes(Opcao.de("valor", "Valor"), Opcao.de("data", "Data")))
            .build();

    private final FonteDeDocumento fonte = new FonteDeDocumento() {
        @Override
        public TipoDeDocumento tipo() {
            return tipo;
        }

        @Override
        public Map<String, Object> montar(ParametrosDoDocumento selecao) {
            return Map.of();
        }

        @Override
        public List<Opcao> opcoes(String parametro, String busca, ParametrosDoDocumento informados) {
            return List.of(Opcao.de("v1", "Ana"), Opcao.de("v2", "Bento"));
        }

        @Override
        public List<Violacao> validar(ParametrosDoDocumento p) {
            validacoesCruzadas.incrementAndGet();
            List<Violacao> v = new ArrayList<>();
            if (p.exigir("inicio", LocalDate.class).isAfter(p.exigir("fim", LocalDate.class))) {
                v.add(Violacao.em("inicio", "posterior ao fim"));
                v.add(Violacao.em("fim", "anterior ao início"));
            }
            return v;
        }
    };

    private ValidadorDeParametros.Resultado validar(Map<String, Object> brutos) {
        return ValidadorDeParametros.validar(tipo, fonte, brutos);
    }

    private static Map<String, Object> periodo(String inicio, String fim) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("inicio", inicio);
        m.put("fim", fim);
        return m;
    }

    @Test
    void converteParaAClasseDeclarada() {
        Map<String, Object> brutos = periodo("2026-11-01", "2026-11-15");
        brutos.put("vendedorId", "v2");
        brutos.put("copias", 3);
        brutos.put("via", "VENDEDOR");
        brutos.put("ordem", "data");
        var r = validar(brutos);
        assertThat(r.violacoes()).isEmpty();
        assertThat(r.parametros().exigir("inicio", LocalDate.class)).isEqualTo(LocalDate.of(2026, 11, 1));
        assertThat(r.parametros().exigir("copias", Integer.class)).isEqualTo(3);
        assertThat(r.parametros().exigir("via", Via.class)).isEqualTo(Via.VENDEDOR);
        assertThat(validacoesCruzadas).hasValue(1);
    }

    @Test
    void cenarioDoSpec_campoDeDadoEnviadoPeloClienteEhRecusado() {
        Map<String, Object> brutos = periodo("2026-11-01", "2026-11-15");
        brutos.put("total", 0);
        assertThat(validar(brutos).violacoes()).extracting(Violacao::parametro).containsExactly("total");
    }

    @Test
    void cenarioDoSpec_obrigatorioAusente() {
        assertThat(validar(Map.of("inicio", "2026-11-01")).violacoes())
                .containsExactly(Violacao.em("fim", "obrigatório"));
        assertThat(validacoesCruzadas).hasValue(0);
    }

    @Test
    void valoresQueNaoConvertemOuPassamDoLimite() {
        Map<String, Object> brutos = periodo("01/11/2026", "2026-11-15");
        brutos.put("copias", 2.5);
        brutos.put("via", "BALCAO");
        brutos.put("observacao", "texto longo");
        assertThat(validar(brutos).violacoes()).extracting(Violacao::parametro)
                .containsExactly("inicio", "copias", "via", "observacao");
    }

    @Test
    void cenarioDoSpec_valorForaDaListaOuDasOpcoes() {
        Map<String, Object> brutos = periodo("2026-11-01", "2026-11-15");
        brutos.put("vendedorId", "v9");
        brutos.put("ordem", "cliente");
        assertThat(validar(brutos).violacoes()).extracting(Violacao::parametro).containsExactly("vendedorId", "ordem");
    }

    @Test
    void cenarioDoSpec_validacaoCruzadaSoComOsParametrosLimpos() {
        assertThat(validar(periodo("2026-11-15", "2026-11-01")).violacoes())
                .extracting(Violacao::parametro).containsExactly("inicio", "fim");
    }
}
