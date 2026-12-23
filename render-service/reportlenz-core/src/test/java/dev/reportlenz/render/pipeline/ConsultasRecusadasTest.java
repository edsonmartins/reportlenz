package dev.reportlenz.render.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import net.sf.jasperreports.engine.DefaultJasperReportsContext;
import net.sf.jasperreports.engine.JRParameter;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.JasperReportsContext;
import net.sf.jasperreports.engine.util.JRQueryExecuterUtils;

/**
 * Terceira barreira contra Pull (REP-6): no contexto do ReportLenz, nenhum
 * executor de consulta existe. O relatório é compilado DIRETO pelo engine,
 * sem anti-Pull, como se viesse envenenado do cache, e recebe uma conexão.
 */
class ConsultasRecusadasTest {

    private static JasperReport comConsulta(String linguagem) throws Exception {
        String jrxml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <jasperReport name="pull" pageWidth="595" pageHeight="842" columnWidth="555" \
                leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
                \t<query language="%s"><![CDATA[SELECT * FROM clientes]]></query>
                \t<field name="nome" class="java.lang.String"/>
                \t<detail><band height="20">
                \t\t<element kind="textField" x="0" y="0" width="555" height="20">
                \t\t\t<expression><![CDATA[$F{nome}]]></expression>
                \t\t</element>
                \t</band></detail>
                </jasperReport>
                """.formatted(linguagem);
        return JasperCompileManager.compileReport(new ByteArrayInputStream(jrxml.getBytes(StandardCharsets.UTF_8)));
    }

    /** Conexão falsa que conta qualquer uso: se a consulta rodasse, ela seria chamada. */
    private static Connection conexaoQueConta(AtomicInteger usos) {
        return (Connection) Proxy.newProxyInstance(Connection.class.getClassLoader(), new Class<?>[] {Connection.class},
                (proxy, metodo, args) -> {
                    usos.incrementAndGet();
                    throw new SQLException("conexão de teste: " + metodo.getName());
                });
    }

    private static Map<String, Object> comConexao(Connection c) {
        Map<String, Object> p = new HashMap<>();
        p.put(JRParameter.REPORT_CONNECTION, c);
        return p;
    }

    @Test
    void fillComConexaoNoContextoDoReportLenzNaoChegaAoBanco() throws Exception {
        AtomicInteger usos = new AtomicInteger();
        JasperReportsContext contexto = ContextoJasperRestrito.semUrls().paraOFill();
        JasperReport report = comConsulta("sql");

        assertThatThrownBy(() -> JasperFillManager.getInstance(contexto).fill(report, comConexao(conexaoQueConta(usos))))
                .hasStackTraceContaining(ConsultasRecusadas.CODIGO)
                .hasStackTraceContaining("consulta 'sql' desligada");
        assertThat(usos).hasValue(0);
    }

    /** Controle: sem o contexto restrito, o mesmo fill CHEGA à conexão — o teste acima prova algo. */
    @Test
    void controle_noContextoGlobalOEngineUsariaAConexao() throws Exception {
        AtomicInteger usos = new AtomicInteger();
        JasperReport report = comConsulta("sql");

        assertThatThrownBy(() -> JasperFillManager.getInstance(DefaultJasperReportsContext.getInstance())
                .fill(report, comConexao(conexaoQueConta(usos))));
        assertThat(usos.get()).isPositive();
    }

    @ParameterizedTest(name = "linguagem {0} recusada")
    @ValueSource(strings = {"sql", "SQL", "xPath", "csv", "json", "jsonql", "hql", "qualquer"})
    void todaLinguagemERecusadaNoContextoRestrito(String linguagem) {
        JasperReportsContext contexto = ContextoJasperRestrito.semUrls().paraOFill();
        assertThatThrownBy(() -> JRQueryExecuterUtils.getInstance(contexto).getExecuterFactory(linguagem))
                .hasMessageContaining(ConsultasRecusadas.CODIGO);
    }

    @Test
    void contextoGlobalDoEngineFicaIntacto_aplicacaoHospedeiraSegueComSql() throws Exception {
        ContextoJasperRestrito.semUrls();
        assertThat(JRQueryExecuterUtils.getInstance(DefaultJasperReportsContext.getInstance()).getExecuterFactory("sql"))
                .isNotNull();
    }

    @Test
    void clausulasDeConsultaDesligadas() {
        assertThat(ContextoJasperRestrito.semUrls().paraOFill()
                .getProperty(ContextoJasperRestrito.PROPRIEDADE_CLAUSULAS_DE_CONSULTA)).isEqualTo("false");
    }
}
