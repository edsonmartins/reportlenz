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
                            .parametro(Parametro.selecao("estabelecimentoId", String.class).comListaDeValores().rotulo("Estabelecimento"))
                            .parametro(Parametro.selecao("vendedorId", String.class).comListaDeValores().rotulo("Vendedor"))
                            .parametro(Parametro.apresentacao("ordem", String.class)
                                    .opcoes(Opcao.de("valor", "Por valor"), Opcao.de("data", "Por data")))
                            .parametro(Parametro.apresentacao("mostrarPrecos", Boolean.class).padrao(true).grupo("Opções"))
                            .parametro(Parametro.apresentacao("observacao", String.class).tamanhoMaximo(200).solicitar())
                            .build();
                }

                @Override
                public Map<String, Object> montar(ParametrosDoDocumento selecao) {
                    return Map.of();
                }

                // Vendedores dependem do estabelecimento; "oculto" simula registro fora do alcance.
                @Override
                public List<Opcao> opcoes(String parametro, String busca, ParametrosDoDocumento informados) {
                    if (parametro.equals("estabelecimentoId")) {
                        return List.of(Opcao.de("e1", "Matriz"), Opcao.de("e2", "Filial"));
                    }
                    String estabelecimento = informados.valor("estabelecimentoId", String.class).orElse("");
                    if (estabelecimento.equals("oculto")) {
                        throw new DocumentoNaoEncontrado("estabelecimento " + estabelecimento);
                    }
                    List<Opcao> todos = estabelecimento.equals("e2")
                            ? List.of(Opcao.de("v3", "Carla"))
                            : List.of(Opcao.de("v1", "Ana"), Opcao.de("v2", "Bento"));
                    return todos.stream()
                            .filter(o -> busca == null || o.rotulo().toLowerCase().contains(busca.toLowerCase()))
                            .toList();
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
                .andExpect(jsonPath("$[0].parametros[3].listaDeValores").value(true))
                .andExpect(jsonPath("$[0].parametros[5].padrao").value(true))
                .andExpect(jsonPath("$[0].parametros[6].tamanhoMaximo").value(200))
                .andExpect(jsonPath("$[0].parametros[6].solicitar").value(true));
    }

    @Test
    void cenarioDoSpec_listaDeValoresDependente() throws Exception {
        String url = "/documentos/vendas.pedidos-por-periodo/parametros/vendedorId/opcoes";
        mvc.perform(get(url).param("p.estabelecimentoId", "e2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].valor").value("v3"))
                .andExpect(jsonPath("$[0].rotulo").value("Carla"));
        mvc.perform(get(url).param("p.estabelecimentoId", "e1").param("busca", "ben"))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].valor").value("v2"));
    }

    @Test
    void opcoesFixasFiltradasPelaBusca() throws Exception {
        mvc.perform(get("/documentos/vendas.pedidos-por-periodo/parametros/ordem/opcoes").param("busca", "DATA"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].valor").value("data"));
    }

    @Test
    void errosDaListaDeValores() throws Exception {
        String base = "/documentos/vendas.pedidos-por-periodo/parametros/";
        mvc.perform(get("/documentos/nao.existe/parametros/x/opcoes")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.codigo").value("TIPO_INEXISTENTE"));
        mvc.perform(get(base + "nada/opcoes")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.codigo").value("PARAMETRO_INEXISTENTE"));
        mvc.perform(get(base + "inicio/opcoes")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.codigo").value("SEM_OPCOES"));
        // Parâmetro informado desconhecido ou inválido: 422 com a violação.
        mvc.perform(get(base + "vendedorId/opcoes").param("p.total", "0").param("p.inicio", "ontem"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.codigo").value("PARAMETROS_INVALIDOS"))
                .andExpect(jsonPath("$.violacoes[0].parametro").value("total"))
                .andExpect(jsonPath("$.violacoes[1].parametro").value("inicio"));
        // Fora do alcance do usuário: 404, sem dizer por quê.
        mvc.perform(get(base + "vendedorId/opcoes").param("p.estabelecimentoId", "oculto"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.codigo").value("DOCUMENTO_NAO_ENCONTRADO"))
                .andExpect(jsonPath("$.mensagem").value("documento não encontrado"));
    }
}
