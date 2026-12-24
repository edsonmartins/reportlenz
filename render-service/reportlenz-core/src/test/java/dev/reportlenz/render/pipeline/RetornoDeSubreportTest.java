package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.data.JRMapCollectionDataSource;

/**
 * REP-15: `<returnValue>` como o jrxml-core emite passa pelos gates do compilador. No fill
 * restrito, o total calculado em cada execução do sub-relatório volta ao relatório principal.
 */
class RetornoDeSubreportTest {

    /** Filho: soma os valores dos seus itens. */
    private static final String FILHO = """
            <?xml version="1.0" encoding="UTF-8"?>
            <jasperReport name="itens" pageWidth="555" pageHeight="842" columnWidth="555" leftMargin="0" rightMargin="0" topMargin="0" bottomMargin="0">
            \t<field name="valor" class="java.math.BigDecimal"/>
            \t<variable name="total" class="java.math.BigDecimal" calculation="Sum">
            \t\t<expression><![CDATA[$F{valor}]]></expression>
            \t</variable>
            \t<detail>
            \t\t<band height="15">
            \t\t\t<element kind="textField" x="0" y="0" width="100" height="15">
            \t\t\t\t<expression><![CDATA[$F{valor}]]></expression>
            \t\t\t</element>
            \t\t</band>
            \t</detail>
            </jasperReport>
            """;

    /** Principal: um subreport por pedido; o retorno acumula no total geral do summary. */
    private static final String PRINCIPAL = """
            <?xml version="1.0" encoding="UTF-8"?>
            <jasperReport name="pedidos" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
            \t<field name="itens" class="java.util.List"/>
            \t<variable name="total_geral" class="java.math.BigDecimal" calculation="System"/>
            \t<detail>
            \t\t<band height="30">
            \t\t\t<element kind="subreport" x="0" y="0" width="555" height="30">
            \t\t\t\t<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression>
            \t\t\t\t<expression><![CDATA["repo:itens"]]></expression>
            \t\t\t\t<returnValue toVariable="total_geral" calculation="Sum" subreportVariable="total"/>
            \t\t\t</element>
            \t\t</band>
            \t</detail>
            \t<summary height="20">
            \t\t<element kind="textField" key="total" x="0" y="0" width="200" height="20">
            \t\t\t<expression><![CDATA[$V{total_geral}.toPlainString()]]></expression>
            \t\t</element>
            \t</summary>
            </jasperReport>
            """;

    @Test
    void oTotalDeCadaSubRelatorioSomaNoRelatorioPrincipal() throws Exception {
        CompiladorJrxml compilador = new CompiladorJrxml();
        ContextoJasperRestrito contexto = new ContextoJasperRestrito(List.of(), uri -> {
            assertThat(uri).isEqualTo("repo:itens");
            return compilador.compilar(FILHO);
        });
        List<Map<String, ?>> pedidos = List.of(
                Map.of("itens", List.of(Map.of("valor", new java.math.BigDecimal("10.50")), Map.of("valor", new java.math.BigDecimal("4.50")))),
                Map.of("itens", List.of(Map.of("valor", new java.math.BigDecimal("100.00")))));

        JasperPrint print = JasperFillManager.getInstance(contexto.paraOFill())
                .fill(compilador.compilar(PRINCIPAL), new HashMap<>(), new JRMapCollectionDataSource(pedidos));

        String total = print.getPages().stream()
                .flatMap(p -> p.getElements().stream())
                .filter(e -> "total".equals(e.getKey()))
                .map(e -> ((JRPrintText) e).getFullText())
                .findFirst()
                .orElseThrow();
        assertThat(total).isEqualTo("115.00");
    }
}
