package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;

import org.junit.jupiter.api.Test;

import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;

/**
 * REP-13: `<element kind="break">` como o jrxml-core emite passa pelos gates do compilador e
 * quebra a página (padrão) ou a coluna no fill do contexto restrito.
 */
class BreakTest {

    private static String relatorio(String quebra) {
        return """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="quebra" columnCount="2" pageWidth="595" pageHeight="842" columnWidth="270" \
                columnSpacing="15" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
                \t<detail>
                \t\t<band height="40">
                \t\t\t<element kind="staticText" key="antes" x="0" y="0" width="100" height="15">
                \t\t\t\t<text><![CDATA[antes]]></text>
                \t\t\t</element>
                %s
                \t\t\t<element kind="staticText" key="depois" x="0" y="25" width="100" height="15">
                \t\t\t\t<text><![CDATA[depois]]></text>
                \t\t\t</element>
                \t\t</band>
                \t</detail>
                </jasperReport>
                """.formatted(quebra);
    }

    private static JasperPrint preencher(String jrxml, int linhas) throws Exception {
        return JasperFillManager.getInstance(ContextoJasperRestrito.semUrls().paraOFill())
                .fill(new CompiladorJrxml().compilar(jrxml), new HashMap<>(), new JREmptyDataSource(linhas));
    }

    /** Página (base 0) de cada elemento com a chave, na ordem do fill. */
    private static List<Integer> paginas(JasperPrint print, String chave) {
        List<Integer> r = new ArrayList<>();
        for (int p = 0; p < print.getPages().size(); p++) {
            for (JRPrintElement e : print.getPages().get(p).getElements()) {
                if (chave.equals(e.getKey())) {
                    r.add(p);
                }
            }
        }
        return r;
    }

    private static JRPrintElement unico(JasperPrint print, String chave) {
        return print.getPages().get(0).getElements().stream().filter(e -> chave.equals(e.getKey())).findFirst().orElseThrow();
    }

    @Test
    void quebraDePaginaLevaORestoDaBandaParaAProximaPagina() throws Exception {
        JasperPrint print = preencher(relatorio("<element kind=\"break\" x=\"0\" y=\"20\" width=\"270\" height=\"1\"/>"), 2);

        // antes1 | depois1 antes2 | depois2
        assertThat(print.getPages()).hasSize(3);
        assertThat(paginas(print, "antes")).containsExactly(0, 1);
        assertThat(paginas(print, "depois")).containsExactly(1, 2);
    }

    @Test
    void quebraDeColunaLevaORestoDaBandaParaAProximaColuna() throws Exception {
        JasperPrint print = preencher(relatorio("<element kind=\"break\" x=\"0\" y=\"20\" width=\"270\" height=\"1\" type=\"Column\"/>"), 1);

        assertThat(print.getPages()).hasSize(1);
        JRPrintElement antes = unico(print, "antes");
        JRPrintElement depois = unico(print, "depois");
        assertThat(depois.getX() - antes.getX()).isEqualTo(270 + 15);
        assertThat(depois.getY()).isEqualTo(antes.getY());
    }
}
