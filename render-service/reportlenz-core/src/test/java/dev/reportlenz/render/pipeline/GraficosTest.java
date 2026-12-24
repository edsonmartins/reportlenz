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
import net.sf.jasperreports.engine.JRPrintImage;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.data.JRMapCollectionDataSource;

/**
 * REP-19 (ADR-032): os gráficos, como o jrxml-core emite, passam pelos gates do compilador, preenchem no
 * fill restrito (pelas linhas do relatório e por campo-coleção) e saem desenhados no PDF. O G7 enxerga as
 * expressões das séries e recusa o customizerClass.
 */
class GraficosTest {

    private static String jrxml(String atributosDoGrafico, String valorDaPizza) {
        return """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="graficos" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
                \t<dataset name="itens_ds">
                \t\t<field name="produto" class="java.lang.String"/>
                \t\t<field name="quantidade" class="java.lang.Long"/>
                \t</dataset>
                \t<field name="categoria" class="java.lang.String"/>
                \t<field name="total" class="java.math.BigDecimal"/>
                \t<field name="itens" class="java.util.List"/>
                \t<detail>
                \t\t<band height="120">
                \t\t\t<element kind="chart" key="linhas" x="0" y="0" width="300" height="110" chartType="line">
                \t\t\t\t<dataset kind="category">
                \t\t\t\t\t<datasetRun subDataset="itens_ds">
                \t\t\t\t\t\t<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource($F{itens})]]></dataSourceExpression>
                \t\t\t\t\t</datasetRun>
                \t\t\t\t\t<series>
                \t\t\t\t\t\t<seriesExpression><![CDATA["Quantidade"]]></seriesExpression>
                \t\t\t\t\t\t<categoryExpression><![CDATA[$F{produto}]]></categoryExpression>
                \t\t\t\t\t\t<valueExpression><![CDATA[$F{quantidade}]]></valueExpression>
                \t\t\t\t\t</series>
                \t\t\t\t</dataset>
                \t\t\t\t<plot/>
                \t\t\t</element>
                \t\t</band>
                \t</detail>
                \t<summary height="200">
                \t\t<element kind="chart" key="pizza" x="0" y="0" width="250" height="190"%s chartType="pie">
                \t\t\t<titleExpression><![CDATA["Por categoria"]]></titleExpression>
                \t\t\t<dataset kind="pie">
                \t\t\t\t<series>
                \t\t\t\t\t<keyExpression><![CDATA[$F{categoria}]]></keyExpression>
                \t\t\t\t\t<valueExpression><![CDATA[%s]]></valueExpression>
                \t\t\t\t</series>
                \t\t\t</dataset>
                \t\t\t<plot showLabels="true">
                \t\t\t\t<seriesColor order="0" color="#1F77B4"/>
                \t\t\t</plot>
                \t\t</element>
                \t</summary>
                </jasperReport>
                """.formatted(atributosDoGrafico, valorDaPizza);
    }

    private static final List<Map<String, ?>> VENDAS = List.of(
            Map.of("categoria", "Papelaria", "total", new BigDecimal("30.00"), "itens", List.of(
                    Map.of("produto", "Caneta", "quantidade", 2L),
                    Map.of("produto", "Caderno", "quantidade", 1L))),
            Map.of("categoria", "Escritório", "total", new BigDecimal("70.00"), "itens", List.of(
                    Map.of("produto", "Grampeador", "quantidade", 3L))));

    private static void coletar(List<JRPrintElement> elementos, List<JRPrintImage> saida) {
        for (JRPrintElement e : elementos) {
            if (e instanceof JRPrintFrame f) {
                coletar(f.getElements(), saida);
            } else if (e instanceof JRPrintImage i) {
                saida.add(i);
            }
        }
    }

    private static JasperPrint preencher(String jrxml) throws Exception {
        return JasperFillManager.getInstance(ContextoJasperRestrito.semUrls().paraOFill())
                .fill(new CompiladorJrxml().compilar(jrxml), new HashMap<>(), new JRMapCollectionDataSource(VENDAS));
    }

    @Test
    void pizzaDasLinhasELinhasDaColecaoSaemDesenhadasNoPdf() throws Exception {
        JasperPrint print = preencher(jrxml("", "$F{total}"));
        List<JRPrintImage> graficos = new ArrayList<>();
        print.getPages().forEach(p -> coletar(p.getElements(), graficos));
        // Uma linha por pedido (detail) e a pizza no summary; cada gráfico vira imagem com renderizador.
        assertThat(graficos).extracting(JRPrintElement::getKey).containsExactly("linhas", "linhas", "pizza");
        assertThat(graficos).allSatisfy(g -> assertThat(g.getRenderer()).isNotNull());

        byte[] pdf = JasperExportManager.exportReportToPdf(print);
        assertThat(pdf.length).isGreaterThan(2000);
        assertThat(new String(pdf, 0, 5, java.nio.charset.StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
    }

    @Test
    void g7RecusaCustomizerClass() {
        assertThatThrownBy(() -> new CompiladorJrxml().compilar(jrxml(" customizerClass=\"com.exemplo.Personalizador\"", "$F{total}")))
                .isInstanceOf(ExpressaoProibida.class)
                .hasMessageContaining("customizerClass");
    }

    @Test
    void g7EnxergaExpressaoDaSerie() {
        assertThatThrownBy(() -> new CompiladorJrxml().compilar(jrxml("", "new java.math.BigDecimal(Runtime.getRuntime().exec(\"id\").hashCode())")))
                .isInstanceOf(ExpressaoProibida.class);
    }
}
