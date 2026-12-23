package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.util.HashMap;

import org.junit.jupiter.api.Test;

import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;

/**
 * JRXML 7.1 (ADR-030, REP-8): o `dpi` e a cor de fundo da página como o
 * jrxml-core emite passam pelo compilador do ReportLenz (G1) e chegam ao
 * documento preenchido no contexto restrito.
 */
class Pagina71Test {

    /** Mesma forma do `serializeJrxml` do jrxml-core: dpi logo depois de name, cor como propriedade. */
    private static final String JRXML = """
            <?xml version="1.0" encoding="UTF-8"?>
            <jasperReport name="pagina71" dpi="150" pageWidth="595" pageHeight="842" columnWidth="555" \
            leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
            \t<property name="net.sf.jasperreports.page.backcolor" value="#FFF5E0"/>
            \t<title height="20">
            \t\t<element kind="staticText" x="0" y="0" width="200" height="20">
            \t\t\t<text><![CDATA[Fatura]]></text>
            \t\t</element>
            \t</title>
            </jasperReport>
            """;

    @Test
    void dpiECorDeFundoChegamAoDocumento() throws Exception {
        JasperReport report = new CompiladorJrxml().compilar(JRXML);
        assertThat(report.getDpi()).isEqualTo(150);

        JasperPrint print = JasperFillManager.getInstance(ContextoJasperRestrito.semUrls().paraOFill())
                .fill(report, new HashMap<>(), new JREmptyDataSource(1));
        assertThat(print.getDpi()).isEqualTo(150);
        assertThat(print.getBackcolor()).isEqualTo(new Color(0xFF, 0xF5, 0xE0));
        assertThat(print.getPageFormat(0).getBackcolor()).isEqualTo(new Color(0xFF, 0xF5, 0xE0));
    }
}
