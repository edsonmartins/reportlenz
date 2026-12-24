package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.List;

import org.junit.jupiter.api.Test;

import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;

/**
 * REP-11: `evaluationTime="Report"` como o jrxml-core emite passa pelos gates do compilador e dá o
 * "Página X de Y" no fill do contexto restrito: o total sai igual em todas as páginas.
 */
class AvaliacaoTest {

    /** Mesma forma do `serializeJrxml`: evaluationTime depois dos atributos próprios do textField. */
    private static final String JRXML = """
            <?xml version="1.0" encoding="UTF-8"?>
            <jasperReport name="avaliacao" pageWidth="595" pageHeight="300" columnWidth="555" \
            leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
            \t<detail>
            \t\t<band height="40">
            \t\t\t<element kind="staticText" x="0" y="0" width="200" height="20">
            \t\t\t\t<text><![CDATA[Linha]]></text>
            \t\t\t</element>
            \t\t</band>
            \t</detail>
            \t<pageFooter height="20">
            \t\t<element kind="textField" key="atual" x="0" y="0" width="100" height="20">
            \t\t\t<expression><![CDATA[$V{PAGE_NUMBER}]]></expression>
            \t\t</element>
            \t\t<element kind="textField" key="total" x="100" y="0" width="100" height="20" evaluationTime="Report">
            \t\t\t<expression><![CDATA[$V{PAGE_NUMBER}]]></expression>
            \t\t</element>
            \t</pageFooter>
            </jasperReport>
            """;

    private static String texto(JasperPrint print, int pagina, String chave) {
        List<JRPrintElement> elementos = print.getPages().get(pagina).getElements();
        return elementos.stream()
                .filter(e -> chave.equals(e.getKey()))
                .map(e -> ((JRPrintText) e).getFullText())
                .findFirst()
                .orElseThrow();
    }

    @Test
    void totalDePaginasSaiNoFimDoRelatorio() throws Exception {
        JasperReport report = new CompiladorJrxml().compilar(JRXML);
        JasperPrint print = JasperFillManager.getInstance(ContextoJasperRestrito.semUrls().paraOFill())
                .fill(report, new HashMap<>(), new JREmptyDataSource(20));

        int paginas = print.getPages().size();
        assertThat(paginas).isGreaterThan(1);
        for (int i = 0; i < paginas; i++) {
            assertThat(texto(print, i, "atual")).isEqualTo(String.valueOf(i + 1));
            assertThat(texto(print, i, "total")).isEqualTo(String.valueOf(paginas));
        }
    }
}
