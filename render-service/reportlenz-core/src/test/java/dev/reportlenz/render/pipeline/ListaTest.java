package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import dev.reportlenz.render.pipeline.ErroDeRender.ExpressaoProibida;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintFrame;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.data.JRMapCollectionDataSource;

/**
 * REP-18: a lista, como o jrxml-core emite, passa pelos gates do compilador e repete o bloco por item
 * da coleção no fill restrito. O G7 enxerga as expressões de dentro da lista.
 */
class ListaTest {

    private static String jrxml(String ordem, String expressaoDoItem) {
        return """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="lista" pageWidth="595" pageHeight="400" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
                \t<dataset name="itens_ds">
                \t\t<field name="descricao" class="java.lang.String"/>
                \t\t<field name="quantidade" class="java.lang.Long"/>
                \t</dataset>
                \t<field name="cliente" class="java.lang.String"/>
                \t<field name="itens" class="java.util.List"/>
                \t<detail>
                \t\t<band height="40">
                \t\t\t<element kind="textField" key="cliente" x="0" y="0" width="200" height="16">
                \t\t\t\t<expression><![CDATA[$F{cliente}]]></expression>
                \t\t\t</element>
                \t\t\t<element kind="component" x="0" y="16" width="555" height="16">
                \t\t\t\t<component kind="list"%s>
                \t\t\t\t\t<datasetRun subDataset="itens_ds">
                \t\t\t\t\t\t<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression>
                \t\t\t\t\t</datasetRun>
                \t\t\t\t\t<contents width="150" height="16">
                \t\t\t\t\t\t<element kind="textField" key="item" x="0" y="0" width="150" height="16">
                \t\t\t\t\t\t\t<expression><![CDATA[%s]]></expression>
                \t\t\t\t\t\t</element>
                \t\t\t\t\t</contents>
                \t\t\t\t</component>
                \t\t\t</element>
                \t\t</band>
                \t</detail>
                </jasperReport>
                """.formatted(ordem, expressaoDoItem);
    }

    private static final List<Map<String, ?>> PEDIDOS = List.of(
            Map.of("cliente", "Ana", "itens", List.of(
                    Map.of("descricao", "Caneta", "quantidade", 2L),
                    Map.of("descricao", "Caderno", "quantidade", 1L),
                    Map.of("descricao", "Lápis", "quantidade", 5L))),
            Map.of("cliente", "Bruno", "itens", List.of(Map.of("descricao", "Régua", "quantidade", 1L))));

    /** Textos com a chave dada, em ordem, descendo nos frames que o engine cria para a lista. */
    private static void coletar(List<JRPrintElement> elementos, String chave, List<JRPrintText> saida) {
        for (JRPrintElement e : elementos) {
            if (e instanceof JRPrintFrame f) {
                coletar(f.getElements(), chave, saida);
            } else if (chave.equals(e.getKey())) {
                saida.add((JRPrintText) e);
            }
        }
    }

    private static List<JRPrintText> preencher(String ordem) {
        JasperPrint print;
        try {
            print = JasperFillManager.getInstance(ContextoJasperRestrito.semUrls().paraOFill())
                    .fill(new CompiladorJrxml().compilar(jrxml(ordem, "$F{descricao} + \" × \" + $F{quantidade}")),
                            new HashMap<>(), new JRMapCollectionDataSource(PEDIDOS));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        List<JRPrintText> itens = new java.util.ArrayList<>();
        print.getPages().forEach(p -> coletar(p.getElements(), "item", itens));
        return itens;
    }

    @Test
    void verticalRepeteOBlocoPorItemEmpilhado() {
        List<JRPrintText> itens = preencher("");
        assertThat(itens).extracting(JRPrintText::getFullText)
                .containsExactly("Caneta × 2", "Caderno × 1", "Lápis × 5", "Régua × 1");
        // Empilhados: mesma coluna, um abaixo do outro dentro do pedido.
        assertThat(itens.get(1).getX()).isEqualTo(itens.get(0).getX());
        assertThat(itens.get(1).getY()).isGreaterThan(itens.get(0).getY());
    }

    @Test
    void horizontalPoeLadoALado() {
        List<JRPrintText> itens = preencher(" printOrder=\"Horizontal\"");
        assertThat(itens).extracting(JRPrintText::getFullText)
                .containsExactly("Caneta × 2", "Caderno × 1", "Lápis × 5", "Régua × 1");
        assertThat(itens.get(1).getX()).isNotEqualTo(itens.get(0).getX());
    }

    @Test
    void g7EnxergaExpressaoDeDentroDaLista() {
        assertThatThrownBy(() -> new CompiladorJrxml().compilar(jrxml("", "Runtime.getRuntime().exec(\"id\").toString()")))
                .isInstanceOf(ExpressaoProibida.class);
    }
}
