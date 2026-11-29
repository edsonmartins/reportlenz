package dev.reportlenz.render.documentos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.json.JsonMapper;

/** Tipo de documento e contrato a partir de record (ADR-028 §1, tarefas 1.1–1.2). */
class TipoDeDocumentoTest {

    record Cliente(@Obrigatorio String nome, String documento) {}

    record Item(String descricao, BigDecimal quantidade) {}

    record Pedido(@Obrigatorio String numero, LocalDate emissao, Cliente cliente, List<Item> itens,
            BigDecimal total, Optional<String> observacao, int volumes) {}

    enum Via { CLIENTE, VENDEDOR }

    private final JsonMapper json = JsonMapper.builder().build();

    @Test
    void contratoDoRecordTemAFormaDoJrxmlCore() {
        // A mesma forma que o buildInputSchema do jrxml-core emite para os campos
        // numero*, emissao (date), cliente.nome*, cliente.documento, itens (coleção),
        // total (decimal), observacao e volumes* (integer).
        Map<String, Object> esperado = json.readValue("""
                {"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object",
                 "required":["numero","volumes"],
                 "properties":{
                   "numero":{"type":"string"},
                   "emissao":{"type":"string","format":"date"},
                   "cliente":{"type":"object","required":["nome"],"properties":{
                      "nome":{"type":"string"},"documento":{"type":"string"}}},
                   "itens":{"type":"array","items":{"type":"object","properties":{
                      "descricao":{"type":"string"},"quantidade":{"type":"number"}}}},
                   "total":{"type":"number"},
                   "observacao":{"type":"string"},
                   "volumes":{"type":"integer"}}}""", Map.class);
        assertThat(json.writeValueAsString(ContratoDeRecord.inputSchema(Pedido.class)))
                .isEqualTo(json.writeValueAsString(esperado));
    }

    record ComListaDeTexto(List<String> tags) {}

    record ComMapa(Map<String, Object> extras) {}

    record Ciclo(Ciclo filho) {}

    @Test
    void formasSemLugarNoContratoSaoRecusadas() {
        assertThatThrownBy(() -> ContratoDeRecord.inputSchema(ComListaDeTexto.class)).hasMessageContaining("coleção precisa ser de record");
        assertThatThrownBy(() -> ContratoDeRecord.inputSchema(ComMapa.class)).hasMessageContaining("sem forma no contrato");
        assertThatThrownBy(() -> ContratoDeRecord.inputSchema(Ciclo.class)).hasMessageContaining("ciclo");
        assertThatThrownBy(() -> ContratoDeRecord.inputSchema(String.class)).hasMessageContaining("record");
    }

    @Test
    void cenarioDoSpec_parametroDeApresentacaoColidindoComCampoReprovaOBoot() {
        assertThatThrownBy(() -> TipoDeDocumento.de("vendas.pedido").contrato(Pedido.class)
                .parametro(Parametro.apresentacao("total", BigDecimal.class)).build())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("vendas.pedido")
                .hasMessageContaining("\"total\"");
    }

    @Test
    void selecaoPodeTerONomeDeUmCampoPorqueNaoVaiAoTemplate() {
        var tipo = TipoDeDocumento.de("vendas.pedido").contrato(Pedido.class)
                .parametro(Parametro.selecao("numero", String.class).obrigatorio()).build();
        assertThat(tipo.parametros(Papel.SELECAO)).extracting(Parametro::nome).containsExactly("numero");
    }

    @Test
    void regrasDoTipo() {
        var base = TipoDeDocumento.de("x").contrato(Pedido.class);
        assertThatThrownBy(() -> TipoDeDocumento.de("Vendas Pedido").contrato(Pedido.class).build()).hasMessageContaining("código inválido");
        assertThatThrownBy(() -> TipoDeDocumento.de("x").build()).hasMessageContaining("sem contrato");
        assertThatThrownBy(() -> base.parametro(Parametro.selecao("a", String.class))
                .parametro(Parametro.selecao("a", String.class)).build()).hasMessageContaining("repetido");
        assertThatThrownBy(() -> TipoDeDocumento.de("y").contrato(Pedido.class)
                .parametro(Parametro.apresentacao("copias", Integer.class).padrao("dois")).build()).hasMessageContaining("padrão");
        assertThatThrownBy(() -> Parametro.selecao("1x", String.class)).hasMessageContaining("nome de parâmetro inválido");
        assertThatThrownBy(() -> Parametro.selecao("x", Map.class)).hasMessageContaining("sem tipo de parâmetro");
        assertThatThrownBy(() -> Parametro.selecao("x", Integer.class).tamanhoMaximo(10)).hasMessageContaining("texto");
    }

    @Test
    void enumViraEnumeracaoComAsConstantes() {
        var via = Parametro.apresentacao("via", Via.class).padrao(Via.CLIENTE);
        assertThat(via.tipo()).isEqualTo(TipoDeParametro.ENUMERACAO);
        assertThat(via.opcoes()).extracting(Opcao::valor).containsExactly("CLIENTE", "VENDEDOR");
        var tipo = TipoDeDocumento.de("z").contrato(Pedido.class).parametro(via).build();
        assertThat(tipo.parametro("via")).isPresent();
        assertThat(Parametro.selecao("id", UUID.class).tipo()).isEqualTo(TipoDeParametro.TEXTO);
    }
}
