package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import dev.reportlenz.render.pipeline.ErroDeRender.ExpressaoProibida;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintFrame;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.data.JRMapCollectionDataSource;

/**
 * REP-20 (ADR-033): a tabela cruzada, como o jrxml-core emite, passa pelos gates do compilador e soma
 * por linha, por coluna e no total geral no fill restrito, tanto de um campo-coleção quanto das linhas do
 * relatório. O G7 enxerga as expressões do bucket e da medida.
 */
class CrosstabTest {

    private static String celula(String expressao, int largura) {
        return "<element kind=\"textField\" x=\"0\" y=\"0\" width=\"" + largura + "\" height=\"20\"><expression><![CDATA["
                + expressao + "]]></expression></element>";
    }

    private static String crosstab(String dataset, String linha, String coluna, String valor) {
        return """
                <element kind="crosstab" x="0" y="0" width="555" height="80">
                	%s
                	<rowGroup name="linha" totalPosition="End" width="100">
                		<bucket class="java.lang.String"><expression><![CDATA[$F{%s}]]></expression></bucket>
                		<header>%s</header>
                		<totalHeader>%s</totalHeader>
                	</rowGroup>
                	<columnGroup name="coluna" totalPosition="End" height="20">
                		<bucket class="java.lang.String"><expression><![CDATA[$F{%s}]]></expression></bucket>
                		<header>%s</header>
                		<totalHeader>%s</totalHeader>
                	</columnGroup>
                	<measure name="soma" calculation="Sum" class="java.math.BigDecimal">
                		<expression><![CDATA[%s]]></expression>
                	</measure>
                	<cell width="60" height="20"><contents>%s</contents></cell>
                	<cell width="60" height="20" rowTotalGroup="linha"><contents>%s</contents></cell>
                	<cell width="60" height="20" columnTotalGroup="coluna"><contents>%s</contents></cell>
                	<cell width="60" height="20" rowTotalGroup="linha" columnTotalGroup="coluna"><contents>%s</contents></cell>
                </element>""".formatted(dataset, linha, celula("$V{linha}", 100), celula("\"Total\"", 100), coluna,
                celula("$V{coluna}", 60), celula("\"Total\"", 60), valor, celula("$V{soma}", 60),
                celula("$V{soma_linha_ALL}", 60), celula("$V{soma_coluna_ALL}", 60), celula("$V{soma_linha_coluna_ALL}", 60));
    }

    private static String jrxml(String detail, String summary) {
        return """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="crosstab" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
                	<dataset name="itens_ds">
                		<field name="produto" class="java.lang.String"/>
                		<field name="loja" class="java.lang.String"/>
                		<field name="valor" class="java.math.BigDecimal"/>
                	</dataset>
                	<field name="categoria" class="java.lang.String"/>
                	<field name="mes" class="java.lang.String"/>
                	<field name="total" class="java.math.BigDecimal"/>
                	<field name="itens" class="java.util.List"/>
                	<detail><band height="90">%s</band></detail>
                	<summary height="90">%s</summary>
                </jasperReport>
                """.formatted(detail, summary);
    }

    private static final String DA_COLECAO = """
            <dataset><datasetRun subDataset="itens_ds"><dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression></datasetRun></dataset>""";

    private static Map<String, Object> linha(String categoria, String mes, String total, List<Map<String, ?>> itens) {
        Map<String, Object> m = new HashMap<>();
        m.put("categoria", categoria);
        m.put("mes", mes);
        m.put("total", new BigDecimal(total));
        m.put("itens", itens);
        return m;
    }

    private static Map<String, ?> item(String produto, String loja, String valor) {
        return Map.of("produto", produto, "loja", loja, "valor", new BigDecimal(valor));
    }

    private static final List<Map<String, ?>> VENDAS = List.of(
            linha("A", "jan", "10", List.of(item("Caneta", "Centro", "2"), item("Caneta", "Norte", "3"), item("Lápis", "Centro", "4"))),
            linha("A", "fev", "5", List.of()),
            linha("B", "jan", "7", List.of()));

    private static List<String> textos(JasperPrint print) {
        List<String> saida = new ArrayList<>();
        print.getPages().forEach(p -> coletar(p.getElements(), saida));
        return saida;
    }

    private static void coletar(List<JRPrintElement> elementos, List<String> saida) {
        for (JRPrintElement e : elementos) {
            if (e instanceof JRPrintFrame f) {
                coletar(f.getElements(), saida);
            } else if (e instanceof JRPrintText t) {
                saida.add(t.getFullText());
            }
        }
    }

    private static JasperPrint preencher(String jrxml) throws Exception {
        return JasperFillManager.getInstance(ContextoJasperRestrito.semUrls().paraOFill())
                .fill(new CompiladorJrxml().compilar(jrxml), new HashMap<>(), new JRMapCollectionDataSource(VENDAS));
    }

    @Test
    void dasLinhasDoRelatorioSomaPorLinhaColunaEGeral() throws Exception {
        JasperPrint print = preencher(jrxml("", crosstab("<dataset/>", "categoria", "mes", "$F{total}")));
        // Colunas em ordem (fev, jan, Total); linhas A, B e Total. A célula sem valor soma 0.
        assertThat(String.join("|", textos(print))).contains("fev|jan|Total|A|5|10|15|B|0|7|7|Total|5|17|22");
        assertThat(JasperExportManager.exportReportToPdf(print).length).isGreaterThan(1000);
    }

    @Test
    void daColecaoCruzaOsItensDeCadaRegistro() throws Exception {
        JasperPrint print = preencher(jrxml(crosstab(DA_COLECAO, "produto", "loja", "$F{valor}"), ""));
        // Primeiro registro: Caneta (Centro 2, Norte 3, total 5), Lápis (Centro 4), geral 9.
        assertThat(String.join("|", textos(print))).contains("Centro|Norte|Total|Caneta|2|3|5|Lápis|4|0|4|Total|6|3|9");
    }

    @Test
    void g7EnxergaExpressaoDaMedidaEDoBucket() {
        String proibida = "new java.math.BigDecimal(Runtime.getRuntime().exec(\"id\").hashCode())";
        assertThatThrownBy(() -> new CompiladorJrxml().compilar(jrxml("", crosstab("<dataset/>", "categoria", "mes", proibida))))
                .isInstanceOf(ExpressaoProibida.class);
        String bucket = crosstab("<dataset/>", "categoria", "mes", "$F{total}")
                .replace("<expression><![CDATA[$F{categoria}]]></expression>", "<expression><![CDATA[System.getenv(\"HOME\")]]></expression>");
        assertThatThrownBy(() -> new CompiladorJrxml().compilar(jrxml("", bucket))).isInstanceOf(ExpressaoProibida.class);
    }
}
