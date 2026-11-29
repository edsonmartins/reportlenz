package com.empresa.pedidos;

import java.math.BigDecimal;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import dev.reportlenz.render.documentos.DocumentoNaoEncontrado;
import dev.reportlenz.render.documentos.FonteDeDocumento;
import dev.reportlenz.render.documentos.Obrigatorio;
import dev.reportlenz.render.documentos.Parametro;
import dev.reportlenz.render.documentos.ParametrosDoDocumento;
import dev.reportlenz.render.documentos.TipoDeDocumento;

/**
 * Um tipo de documento DA APLICAÇÃO (ADR-028): o comprovante do pedido. A tela
 * manda só o id; a aplicação monta os dados com as próprias consultas, e o
 * modelo (vinculado no ReportLenz) só os desenha.
 */
@Component
public class DocumentoDoPedido implements FonteDeDocumento {

    /** O contrato: o que o modelo pode usar. */
    public record Comprovante(@Obrigatorio String numero, String cliente, BigDecimal valor) {}

    private final JdbcClient jdbc;

    public DocumentoDoPedido(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public TipoDeDocumento tipo() {
        return TipoDeDocumento.de("pedidos.comprovante")
                .descricao("Comprovante do pedido")
                .contrato(Comprovante.class)
                .parametro(Parametro.selecao("id", Long.class).obrigatorio().rotulo("Pedido"))
                .parametro(Parametro.apresentacao("observacao", String.class).tamanhoMaximo(120).solicitar().rotulo("Observação"))
                .build();
    }

    @Override
    public Object montar(ParametrosDoDocumento selecao) {
        long id = selecao.exigir("id", Long.class);
        Map<String, Object> pedido = jdbc.sql("SELECT id, cliente, valor FROM pedido WHERE id = ?").param(id).query()
                .listOfRows().stream().findFirst()
                .orElseThrow(() -> new DocumentoNaoEncontrado("pedido " + id));
        return new Comprovante(String.valueOf(pedido.get("id")), (String) pedido.get("cliente"),
                new BigDecimal(String.valueOf(pedido.get("valor"))));
    }
}
