package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIf;

import net.sf.jasperreports.engine.DefaultJasperReportsContext;
import net.sf.jasperreports.engine.design.JasperDesign;
import net.sf.jasperreports.engine.xml.JRXmlLoader;
import net.sf.jasperreports.engine.xml.JRXmlWriter;

/**
 * REP-10: um JRXML do Studio aberto e salvo pelo jrxml-core (parse → serialize) diz à Library o
 * mesmo que o original. O que o modelo não conhece (evaluationTime, positionType, box, hyperlink,
 * lastPageFooter, import, opções de grupo...) volta guardado, e a ordem diferente dos filhos não
 * muda nada para a Library.
 *
 * <p>Os dois arquivos vêm do {@code pnpm emit:fixtures} (o original e o resultado do round-trip).
 */
class PreservadoDoStudioTest {

    private static final Path FIXTURES = Path.of("../../tools/jr7-harness/fixtures-studio");

    static boolean fixturesDisponiveis() {
        return Files.exists(FIXTURES.resolve("studio_preservado.jrxml"));
    }

    private static String ler(String nome) throws Exception {
        return Files.readString(FIXTURES.resolve(nome + ".jrxml"));
    }

    /** O design como a Library o escreve de volta, sem os uuids que ela gera para quem não tem. */
    private static String comoALibraryLe(String jrxml) throws Exception {
        JasperDesign design = JRXmlLoader.load(new java.io.ByteArrayInputStream(jrxml.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        String escrito = new JRXmlWriter(DefaultJasperReportsContext.getInstance()).write(design, "UTF-8");
        return escrito.replaceAll(" uuid=\"[^\"]*\"", "");
    }

    @Test
    @EnabledIf("fixturesDisponiveis")
    void aLibraryLeOMesmoDesignNoOriginalENoRoundTrip() throws Exception {
        String original = comoALibraryLe(ler("studio_original"));
        String preservado = comoALibraryLe(ler("studio_preservado"));

        assertThat(preservado).isEqualTo(original);
        // Sentinelas: a comparação só vale se o que o modelo não conhece chegou à Library.
        assertThat(original)
                .contains("evaluationTime=\"Report\"", "positionType=\"Float\"", "removeLineWhenBlank=\"true\"",
                        "hyperlinkReferenceExpression", "lastPageFooter", "java.text.NumberFormat",
                        "keepTogether=\"true\"", "moduleWidth=\"1.0\"", "whenNoDataType=\"AllSectionsNoDetail\"");
    }

    @Test
    @EnabledIf("fixturesDisponiveis")
    void osGraficosDoStudioVoltamComOMesmoDesign() throws Exception {
        // REP-19 (ADR-032): o que o modelo lê do gráfico e o que fica guardado chegam iguais à Library.
        String original = comoALibraryLe(ler("studio_graficos_original"));
        String preservado = comoALibraryLe(ler("studio_graficos_preservado"));

        assertThat(preservado).isEqualTo(original);
        assertThat(original)
                .contains("chartType=\"pie\"", "chartType=\"bar\"", "chartType=\"line\"", "titleColor=\"#333333\"",
                        "legendPosition=\"Right\"", "categoryAxisLabelExpression", "resetGroup=\"cat\"",
                        "orientation=\"Horizontal\"", "seriesColor order=\"1\"");
    }

    @Test
    @EnabledIf("fixturesDisponiveis")
    void aCrosstabDoStudioVoltaComOMesmoDesign() throws Exception {
        // REP-20 (ADR-033): o que o modelo lê da crosstab e o que fica guardado chegam iguais à Library.
        String original = comoALibraryLe(ler("studio_crosstab_original"));
        String preservado = comoALibraryLe(ler("studio_crosstab_preservado"));

        assertThat(preservado).isEqualTo(original);
        assertThat(original)
                .contains("kind=\"crosstab\"", "repeatColumnHeaders=\"false\"", "orderByExpression", "percentageType=\"GrandTotal\"",
                        "<parameter name=\"moeda\"", "backcolor=\"#EEEEEE\"", "subDataset=\"itens_ds\"", "rowTotalGroup=\"linha\"");
    }

    @Test
    @EnabledIf("fixturesDisponiveis")
    void oQueFicouGuardadoContinuaPassandoPelosGates() throws Exception {
        // O <import> do Studio volta guardado, e o G7 (ADR-016) o recusa como recusaria no original.
        assertThatThrownBy(() -> new CompiladorJrxml().compilar(ler("studio_preservado")))
                .isInstanceOf(ErroDeRender.ExpressaoProibida.class)
                .hasMessageContaining("<import> não permitido");

        // Sem ele, o resto passa em G1, G2 e G7, inclusive a expressão guardada do hyperlink.
        String semImport = ler("studio_preservado").replaceAll("\\s*<import>.*?</import>", "");
        assertThat(semImport).contains("hyperlinkReferenceExpression");
        assertThat(new CompiladorJrxml().compilar(semImport)).isNotNull();
    }
}
