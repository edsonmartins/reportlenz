package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.Result;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.common.HybridBinarizer;

import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperPrintManager;

/**
 * REP-22: as simbologias novas, na forma que o jrxml-core emite, compilam pelos gates, preenchem no
 * contexto restrito e exportam PDF. As que o ZXing lê são decodificadas de volta; as postais (que o
 * ZXing não lê) só precisam passar pelo fill e pelo export sem erro.
 */
class SimbologiasTest {

    private static String jrxml(String tipo, String valor) {
        return """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="simbologia" pageWidth="400" pageHeight="200" columnWidth="360" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
                \t<title height="120">
                \t\t<element kind="component" x="20" y="10" width="300" height="90">
                \t\t\t<component kind="barcode4j:%s" textPosition="bottom">
                \t\t\t\t<codeExpression><![CDATA["%s"]]></codeExpression>
                \t\t\t</component>
                \t\t</element>
                \t</title>
                </jasperReport>
                """.formatted(tipo, valor);
    }

    @ParameterizedTest(name = "{0} com \"{1}\"")
    @CsvSource({
        // tipo, amostra (a mesma do preview do designer, dadosDeExemplo.ts), formato ZXing (vazio = postal,
        // que o ZXing não lê), começo do texto lido (UPC-A e UPC-E ganham o dígito verificador no fim).
        // Codabar: o barcode4j exige início e fim (a..d) em minúscula; o ZXing os remove na leitura.
        "UPCA, 03600029001, UPC_A, 03600029001",
        "UPCE, 0425001, UPC_E, 0425001",
        "Codabar, a1234001b, CODABAR, 1234001",
        "EAN128, 10LOTE001, CODE_128, 10LOTE001",
        "RoyalMailCustomer, SN34RD001, , ",
        "USPSIntelligentMail, 01234567094987650010, , ",
        "POSTNET, 12001, , ",
    })
    void preencheExportaELe(String tipo, String valor, String formato, String lido) throws Exception {
        ContextoJasperRestrito contexto = ContextoJasperRestrito.semUrls();
        JasperPrint print = JasperFillManager.getInstance(contexto.paraOFill())
                .fill(new CompiladorJrxml().compilar(jrxml(tipo, valor)), new HashMap<>(), new JREmptyDataSource(1));

        ByteArrayOutputStream pdf = new ByteArrayOutputStream();
        JasperExportManager.getInstance(contexto.paraOFill()).exportToPdfStream(print, pdf);
        assertThat(pdf.size()).isGreaterThan(500);

        if (formato == null) {
            return;
        }
        BufferedImage imagem = (BufferedImage) JasperPrintManager.getInstance(contexto.paraOFill()).printToImage(print, 0, 3f);
        Map<DecodeHintType, Object> dicas = new EnumMap<>(DecodeHintType.class);
        dicas.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
        dicas.put(DecodeHintType.POSSIBLE_FORMATS, List.of(BarcodeFormat.valueOf(formato)));
        Result r = new MultiFormatReader()
                .decode(new BinaryBitmap(new HybridBinarizer(new BufferedImageLuminanceSource(imagem))), dicas);
        assertThat(r.getBarcodeFormat()).isEqualTo(BarcodeFormat.valueOf(formato));
        assertThat(r.getText()).startsWith(lido);
    }
}
