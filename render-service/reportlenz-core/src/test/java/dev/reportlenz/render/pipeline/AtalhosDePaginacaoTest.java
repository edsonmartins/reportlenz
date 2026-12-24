package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.List;

import org.junit.jupiter.api.Test;

import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintFrame;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;

/**
 * REP-17: os atalhos de paginação e data da paleta, como o designer os insere, passam pelos gates do
 * compilador e dão o texto certo no fill restrito.
 */
class AtalhosDePaginacaoTest {

    /** Mesma forma dos presets do designer (palette/inserir.ts). */
    private static final String JRXML = """
            <?xml version="1.0" encoding="UTF-8"?>
            <jasperReport name="atalhos" pageWidth="595" pageHeight="300" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
            \t<detail>
            \t\t<band height="40">
            \t\t\t<element kind="staticText" x="0" y="0" width="200" height="20">
            \t\t\t\t<text><![CDATA[Linha]]></text>
            \t\t\t</element>
            \t\t</band>
            \t</detail>
            \t<pageFooter height="20">
            \t\t<element kind="frame" key="paginaXdeY" x="0" y="0" width="160" height="16">
            \t\t\t<element kind="textField" key="paginaX" x="0" y="0" width="110" height="16" hTextAlign="Right">
            \t\t\t\t<expression><![CDATA["Página " + $V{PAGE_NUMBER} + " de"]]></expression>
            \t\t\t</element>
            \t\t\t<element kind="textField" key="deY" x="110" y="0" width="50" height="16" evaluationTime="Report">
            \t\t\t\t<expression><![CDATA[" " + $V{PAGE_NUMBER}]]></expression>
            \t\t\t</element>
            \t\t</element>
            \t\t<element kind="textField" key="agora" x="300" y="0" width="120" height="16" pattern="dd/MM/yyyy HH:mm">
            \t\t\t<expression><![CDATA[new java.util.Date()]]></expression>
            \t\t</element>
            \t</pageFooter>
            </jasperReport>
            """;

    private static String texto(List<JRPrintElement> elementos, String chave) {
        for (JRPrintElement e : elementos) {
            if (chave.equals(e.getKey())) {
                return ((JRPrintText) e).getFullText();
            }
            if (e instanceof JRPrintFrame f) {
                String dentro = texto(f.getElements(), chave);
                if (dentro != null) {
                    return dentro;
                }
            }
        }
        return null;
    }

    @Test
    void paginaXdeYEDataAtualNoRodape() throws Exception {
        Date antes = new Date();
        JasperPrint print = JasperFillManager.getInstance(ContextoJasperRestrito.semUrls().paraOFill())
                .fill(new CompiladorJrxml().compilar(JRXML), new HashMap<>(), new JREmptyDataSource(20));

        int paginas = print.getPages().size();
        assertThat(paginas).isGreaterThan(1);
        for (int i = 0; i < paginas; i++) {
            List<JRPrintElement> els = print.getPages().get(i).getElements();
            assertThat(texto(els, "paginaX") + texto(els, "deY")).isEqualTo("Página " + (i + 1) + " de " + paginas);
        }
        Date depois = new Date();
        SimpleDateFormat formato = new SimpleDateFormat("dd/MM/yyyy HH:mm");
        // O minuto pode virar durante o fill.
        assertThat(texto(print.getPages().get(0).getElements(), "agora")).isIn(formato.format(antes), formato.format(depois));
    }
}
