package dev.reportlenz.render.pipeline;

import net.sf.jasperreports.engine.JRException;
import net.sf.jasperreports.engine.query.JRQueryExecuterFactoryBundle;
import net.sf.jasperreports.engine.query.QueryExecuterFactory;

/**
 * Executores de consulta DESLIGADOS no contexto do ReportLenz (ADR-003, REP-6).
 *
 * É a terceira barreira contra Pull. As duas primeiras:
 * - o anti-Pull do load e do publish recusa `<query>` e `connectionExpression`;
 * - o pipeline sempre preenche com o datasource do payload.
 *
 * Esta vale para o que escapar delas, como um JasperReport envenenado no cache
 * de compilação compartilhado (ADR-021) ou um subdataset que receba uma
 * conexão. O engine procura o executor da linguagem (`sql`, `xPath`, `csv`,
 * `json`…) neste bundle, que é o ÚNICO registrado no contexto restrito, e toda
 * linguagem é recusada.
 *
 * Vale só no contexto do ReportLenz: o contexto global do engine fica intacto,
 * então os relatórios próprios da aplicação hospedeira continuam usando os
 * executores dela.
 */
final class ConsultasRecusadas implements JRQueryExecuterFactoryBundle {

    static final String CODIGO = "CONTRACT_PULL_FORBIDDEN";

    @Override
    public String[] getLanguages() {
        return new String[0];
    }

    @Override
    public QueryExecuterFactory getQueryExecuterFactory(String linguagem) throws JRException {
        throw new JRException(CODIGO + ": consulta '" + linguagem
                + "' desligada no ReportLenz — os dados vêm só do payload (Push, ADR-003)");
    }
}
