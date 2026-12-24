package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.data.JRMapCollectionDataSource;

/**
 * REP-12: os quatro atributos de layout, como o jrxml-core emite, passam pelos gates do
 * compilador e fazem efeito no fill do contexto restrito.
 */
class LayoutTest {

    private static final String CABECALHO = """
            <?xml version="1.0" encoding="UTF-8"?>
            <jasperReport name="layout" pageWidth="595" pageHeight="842" columnWidth="555" \
            leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
            \t<field name="obs" class="java.lang.String"/>
            \t<field name="cat" class="java.lang.String"/>
            """;

    /** Observação que cresce, "Total" que flutua e moldura que acompanha a banda. */
    private static final String ESTICAR = CABECALHO + """
            \t<detail>
            \t\t<band height="40">
            \t\t\t<element kind="textField" key="obs" x="0" y="0" width="100" height="15" textAdjust="StretchHeight">
            \t\t\t\t<expression><![CDATA[$F{obs}]]></expression>
            \t\t\t</element>
            \t\t\t<element kind="staticText" key="total" x="0" y="20" width="100" height="15" positionType="Float">
            \t\t\t\t<text><![CDATA[Total]]></text>
            \t\t\t</element>
            \t\t\t<element kind="rectangle" key="moldura" x="0" y="0" width="555" height="40" stretchType="ContainerHeight"/>
            \t\t</band>
            \t</detail>
            </jasperReport>
            """;

    /** Observação vazia some com a própria faixa; categoria repetida não reimprime. */
    private static final String LINHAS = CABECALHO + """
            \t<detail>
            \t\t<band height="40">
            \t\t\t<element kind="textField" key="obs" x="0" y="0" width="100" height="15" removeLineWhenBlank="true" blankWhenNull="true">
            \t\t\t\t<expression><![CDATA[$F{obs}]]></expression>
            \t\t\t</element>
            \t\t\t<element kind="textField" key="cat" x="0" y="20" width="100" height="15" printRepeatedValues="false">
            \t\t\t\t<expression><![CDATA[$F{cat}]]></expression>
            \t\t\t</element>
            \t\t\t<element kind="staticText" key="total" x="200" y="20" width="100" height="15">
            \t\t\t\t<text><![CDATA[Total]]></text>
            \t\t\t</element>
            \t\t</band>
            \t</detail>
            </jasperReport>
            """;

    private static Map<String, Object> linha(String obs, String cat) {
        Map<String, Object> m = new HashMap<>();
        m.put("obs", obs);
        m.put("cat", cat);
        return m;
    }

    private static List<JRPrintElement> preencher(String jrxml, List<Map<String, ?>> linhas) throws Exception {
        JasperPrint print = JasperFillManager.getInstance(ContextoJasperRestrito.semUrls().paraOFill())
                .fill(new CompiladorJrxml().compilar(jrxml), new HashMap<>(), new JRMapCollectionDataSource(linhas));
        return print.getPages().get(0).getElements();
    }

    private static List<JRPrintElement> comChave(List<JRPrintElement> elementos, String chave) {
        List<JRPrintElement> r = new ArrayList<>();
        for (JRPrintElement e : elementos) {
            if (chave.equals(e.getKey())) {
                r.add(e);
            }
        }
        return r;
    }

    @Test
    void floatDesceEContainerHeightEstica() throws Exception {
        String longa = "observação longa que quebra em várias linhas no campo estreito de cem pontos";
        List<JRPrintElement> els = preencher(ESTICAR, List.of(linha(longa, "A")));
        JRPrintElement obs = comChave(els, "obs").get(0);
        JRPrintElement total = comChave(els, "total").get(0);
        JRPrintElement moldura = comChave(els, "moldura").get(0);

        int cresceu = obs.getHeight() - 15;
        assertThat(cresceu).isPositive();
        assertThat(total.getY() - obs.getY()).isEqualTo(20 + cresceu);
        assertThat(moldura.getHeight()).isEqualTo(40 + cresceu);
    }

    @Test
    void removeLineWhenBlankEPrintRepeatedValues() throws Exception {
        List<JRPrintElement> els = preencher(LINHAS, List.of(linha(null, "A"), linha(null, "A"), linha("x", "B")));
        List<JRPrintElement> totais = comChave(els, "total");
        assertThat(totais).hasSize(3);

        // Sem observação, a banda perde a faixa de 15pt; com observação, volta aos 40.
        assertThat(totais.get(1).getY() - totais.get(0).getY()).isEqualTo(25);
        assertThat(totais.get(2).getY() - totais.get(1).getY()).isEqualTo(40);
        // "A" repetido não reimprime: só A e B.
        assertThat(comChave(els, "cat")).hasSize(2);
    }
}
