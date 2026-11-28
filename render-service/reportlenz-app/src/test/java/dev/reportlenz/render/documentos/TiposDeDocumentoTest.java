package dev.reportlenz.render.documentos;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/** `GET /documentos/tipos` (ADR-028 §6, tarefa 1.3). */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TiposDeDocumentoTest.Fontes.class)
class TiposDeDocumentoTest {

    record Linha(String vendedor, BigDecimal total) {}

    record PedidosPorPeriodo(LocalDate inicio, LocalDate fim, List<Linha> linhas) {}

    @TestConfiguration
    static class Fontes {

        @Bean
        FonteDeDocumento pedidosPorPeriodo() {
            return new FonteDeDocumento() {
                @Override
                public TipoDeDocumento tipo() {
                    return TipoDeDocumento.de("vendas.pedidos-por-periodo")
                            .descricao("Pedidos por período")
                            .contrato(PedidosPorPeriodo.class)
                            .parametro(Parametro.selecao("inicio", LocalDate.class).obrigatorio().rotulo("Início").grupo("Período"))
                            .parametro(Parametro.selecao("fim", LocalDate.class).obrigatorio().rotulo("Fim").grupo("Período"))
                            .parametro(Parametro.selecao("vendedorId", String.class).comListaDeValores().rotulo("Vendedor"))
                            .parametro(Parametro.apresentacao("mostrarPrecos", Boolean.class).padrao(true).grupo("Opções"))
                            .parametro(Parametro.apresentacao("observacao", String.class).tamanhoMaximo(200).solicitar())
                            .build();
                }

                @Override
                public Map<String, Object> montar(ParametrosDoDocumento selecao) {
                    return Map.of();
                }
            };
        }
    }

    @Autowired
    private MockMvc mvc;

    @Test
    void cenarioDoSpec_tiposListadosParaODesigner() throws Exception {
        mvc.perform(get("/documentos/tipos"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].codigo").value("vendas.pedidos-por-periodo"))
                .andExpect(jsonPath("$[0].contrato.properties.linhas.type").value("array"))
                .andExpect(jsonPath("$[0].parametros[0].nome").value("inicio"))
                .andExpect(jsonPath("$[0].parametros[0].papel").value("selecao"))
                .andExpect(jsonPath("$[0].parametros[0].tipo").value("data"))
                .andExpect(jsonPath("$[0].parametros[0].grupo").value("Período"))
                .andExpect(jsonPath("$[0].parametros[2].listaDeValores").value(true))
                .andExpect(jsonPath("$[0].parametros[3].padrao").value(true))
                .andExpect(jsonPath("$[0].parametros[4].tamanhoMaximo").value(200))
                .andExpect(jsonPath("$[0].parametros[4].solicitar").value(true));
    }
}
