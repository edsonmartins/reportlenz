package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotation;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

import dev.reportlenz.render.pipeline.ErroDeRender.ExpressaoProibida;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.data.JRMapCollectionDataSource;
import net.sf.jasperreports.engine.type.HyperlinkTypeEnum;
import net.sf.jasperreports.engine.type.LineSpacingEnum;

/**
 * REP-21: markup, paragraph, hyperlink, âncora e marcador, como o jrxml-core emite, passam pelos gates do
 * compilador e chegam ao PDF: link com a URL do payload, marcador no sumário e o texto em HTML sem as tags.
 */
class TextoRicoTest {

    private static String jrxml(String referencia) {
        return """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="texto_rico" pageWidth="595" pageHeight="400" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
                \t<field name="codigo" class="java.lang.String"/>
                \t<detail>
                \t\t<band height="60">
                \t\t\t<element kind="textField" key="pedido" x="0" y="0" width="400" height="20" markup="html" linkType="Reference" linkTarget="Blank" bookmarkLevel="1">
                \t\t\t\t<paragraph lineSpacing="Proportional" lineSpacingSize="1.5" leftIndent="5">
                \t\t\t\t\t<tabStop position="50" alignment="Right"/>
                \t\t\t\t</paragraph>
                \t\t\t\t<expression><![CDATA["<b>Pedido</b> " + $F{codigo}]]></expression>
                \t\t\t\t<anchorNameExpression><![CDATA["Pedido " + $F{codigo}]]></anchorNameExpression>
                \t\t\t\t<hyperlinkReferenceExpression><![CDATA[%s]]></hyperlinkReferenceExpression>
                \t\t\t</element>
                \t\t\t<element kind="staticText" x="0" y="30" width="400" height="20" markup="styled">
                \t\t\t\t<text><![CDATA[<style isBold="true">Total</style> conferido]]></text>
                \t\t\t</element>
                \t\t</band>
                \t</detail>
                </jasperReport>
                """.formatted(referencia);
    }

    @Test
    void linkMarcadorEMarkupChegamAoPdf() throws Exception {
        ContextoJasperRestrito contexto = ContextoJasperRestrito.semUrls();
        List<Map<String, ?>> pedidos = List.of(Map.of("codigo", "A1"), Map.of("codigo", "B2"));
        JasperPrint print = JasperFillManager.getInstance(contexto.paraOFill())
                .fill(new CompiladorJrxml().compilar(jrxml("\"https://exemplo.invalid/p/\" + $F{codigo}")), new HashMap<>(),
                        new JRMapCollectionDataSource(pedidos));

        JRPrintText pedido = (JRPrintText) print.getPages().get(0).getElements().stream()
                .filter(e -> "pedido".equals(e.getKey())).findFirst().orElseThrow();
        assertThat(pedido.getMarkup()).isEqualTo("html");
        assertThat(pedido.getHyperlinkType()).isEqualTo(HyperlinkTypeEnum.REFERENCE);
        assertThat(pedido.getHyperlinkReference()).isEqualTo("https://exemplo.invalid/p/A1");
        assertThat(pedido.getAnchorName()).isEqualTo("Pedido A1");
        assertThat(pedido.getParagraph().getLineSpacing()).isEqualTo(LineSpacingEnum.PROPORTIONAL);
        assertThat(pedido.getParagraph().getTabStops()).hasSize(1);

        ByteArrayOutputStream saida = new ByteArrayOutputStream();
        JasperExportManager.getInstance(contexto.paraOFill()).exportToPdfStream(print, saida);
        try (PDDocument pdf = Loader.loadPDF(saida.toByteArray())) {
            List<String> uris = new ArrayList<>();
            for (PDAnnotation a : pdf.getPage(0).getAnnotations()) {
                if (a instanceof PDAnnotationLink link && link.getAction() instanceof PDActionURI uri) {
                    uris.add(uri.getURI());
                }
            }
            // Com markup, o exportador põe uma anotação por trecho formatado (o negrito e o resto da linha).
            assertThat(uris.stream().distinct()).containsExactly("https://exemplo.invalid/p/A1", "https://exemplo.invalid/p/B2");

            List<String> marcadores = new ArrayList<>();
            for (PDOutlineItem item : pdf.getDocumentCatalog().getDocumentOutline().children()) {
                marcadores.add(item.getTitle());
            }
            assertThat(marcadores).containsExactly("Pedido A1", "Pedido B2");

            String texto = new PDFTextStripper().getText(pdf);
            assertThat(texto).contains("Pedido A1").contains("Total conferido").doesNotContain("<b>").doesNotContain("<style");
        }
    }

    @Test
    void g7EnxergaAExpressaoDoHyperlink() {
        assertThatThrownBy(() -> new CompiladorJrxml().compilar(jrxml("Runtime.getRuntime().exec(\"id\").toString()")))
                .isInstanceOf(ExpressaoProibida.class);
    }
}
