package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import net.sf.jasperreports.engine.JRGroup;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.data.JRMapCollectionDataSource;
import net.sf.jasperreports.engine.design.JasperDesign;
import net.sf.jasperreports.engine.type.FooterPositionEnum;
import net.sf.jasperreports.engine.type.WhenNoDataTypeEnum;
import net.sf.jasperreports.engine.xml.JRXmlLoader;

/**
 * REP-14: as opções do grupo e do relatório, como o jrxml-core emite, chegam à Library com o
 * valor certo e passam pelos gates do compilador; três delas são medidas no fill restrito.
 */
class OpcoesTest {

    private static String relatorio(String raiz) {
        return """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="opcoes" pageWidth="595" pageHeight="842" columnWidth="555" %s\
                 leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
                \t<field name="cliente" class="java.lang.String"/>
                \t<group name="porCliente" startNewColumn="true" resetPageNumber="true" reprintHeaderOnEachPage="true" \
                minHeightToStartNewPage="60" footerPosition="StackAtBottom" keepTogether="true">
                \t\t<expression><![CDATA[$F{cliente}]]></expression>
                \t</group>
                \t<title height="30">
                \t\t<element kind="staticText" key="titulo" x="0" y="0" width="200" height="20">
                \t\t\t<text><![CDATA[Título]]></text>
                \t\t</element>
                \t</title>
                \t<detail>
                \t\t<band height="20">
                \t\t\t<element kind="textField" key="linha" x="0" y="0" width="200" height="20">
                \t\t\t\t<expression><![CDATA[$F{cliente}]]></expression>
                \t\t\t</element>
                \t\t</band>
                \t</detail>
                </jasperReport>
                """.formatted(raiz);
    }

    private static JasperPrint preencher(String jrxml, List<Map<String, ?>> linhas) throws Exception {
        return JasperFillManager.getInstance(ContextoJasperRestrito.semUrls().paraOFill())
                .fill(new CompiladorJrxml().compilar(jrxml), new HashMap<>(), new JRMapCollectionDataSource(linhas));
    }

    private static int paginaDe(JasperPrint print, String chave) {
        for (int p = 0; p < print.getPages().size(); p++) {
            for (JRPrintElement e : print.getPages().get(p).getElements()) {
                if (chave.equals(e.getKey())) {
                    return p;
                }
            }
        }
        return -1;
    }

    @Test
    void aLibraryLeAsDozeOpcoesComOValorCerto() throws Exception {
        String jrxml = relatorio("whenNoDataType=\"AllSectionsNoDetail\" ignorePagination=\"true\" titleNewPage=\"true\" "
                + "summaryNewPage=\"true\" summaryWithPageHeaderAndFooter=\"true\" floatColumnFooter=\"true\"")
                .replace("<group name=\"porCliente\"", "<group name=\"porCliente\" startNewPage=\"true\"");
        JasperDesign d = JRXmlLoader.load(new ByteArrayInputStream(jrxml.getBytes(StandardCharsets.UTF_8)));

        assertThat(d.getWhenNoDataType()).isEqualTo(WhenNoDataTypeEnum.ALL_SECTIONS_NO_DETAIL);
        assertThat(d.isIgnorePagination()).isTrue();
        assertThat(d.isTitleNewPage()).isTrue();
        assertThat(d.isSummaryNewPage()).isTrue();
        assertThat(d.isSummaryWithPageHeaderAndFooter()).isTrue();
        assertThat(d.isFloatColumnFooter()).isTrue();

        JRGroup g = d.getGroups()[0];
        assertThat(g.isStartNewPage()).isTrue();
        assertThat(g.isStartNewColumn()).isTrue();
        assertThat(g.isResetPageNumber()).isTrue();
        assertThat(g.isReprintHeaderOnEachPage()).isTrue();
        assertThat(g.isKeepTogether()).isTrue();
        assertThat(g.getMinHeightToStartNewPage()).isEqualTo(60);
        assertThat(g.getFooterPosition()).isEqualTo(FooterPositionEnum.STACK_AT_BOTTOM);

        assertThat(new CompiladorJrxml().compilar(jrxml)).isNotNull();
    }

    @Test
    void semDadosAllSectionsNoDetailImprimeOTituloENoPagesNada() throws Exception {
        JasperPrint semPaginas = preencher(relatorio(""), List.of());
        assertThat(semPaginas.getPages()).isEmpty();

        JasperPrint comSecoes = preencher(relatorio("whenNoDataType=\"AllSectionsNoDetail\""), List.of());
        assertThat(comSecoes.getPages()).hasSize(1);
        assertThat(paginaDe(comSecoes, "titulo")).isZero();
    }

    @Test
    void titleNewPageDeixaOTituloSozinhoNaPrimeiraPagina() throws Exception {
        List<Map<String, ?>> linhas = List.of(Map.of("cliente", "A"));
        JasperPrint junto = preencher(relatorio(""), linhas);
        assertThat(paginaDe(junto, "linha")).isZero();

        JasperPrint separado = preencher(relatorio("titleNewPage=\"true\""), linhas);
        assertThat(paginaDe(separado, "titulo")).isZero();
        assertThat(paginaDe(separado, "linha")).isEqualTo(1);
    }
}
