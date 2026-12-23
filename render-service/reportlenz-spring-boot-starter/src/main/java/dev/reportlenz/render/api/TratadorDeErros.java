package dev.reportlenz.render.api;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import dev.reportlenz.render.pipeline.ErroDeRender;

/**
 * Mapeamento HTTP dos erros do pipeline (RFC-003 §4, tarefa phase-1/2.3):
 * - 400: JRXML inválido ou Pull (`CONTRACT_PULL_FORBIDDEN`) — erro do template;
 * - 500: falha de fill/export — erro do serviço;
 * - 422 (payload × inputSchema) chega com as tarefas 4.x.
 */
/**
 * Escopado aos controllers do ReportLenz (ADR-026): não captura erros da aplicação hospedeira.
 *
 * <p>Precedência máxima (0.2.1): embarcado, a aplicação costuma ter um advice global para {@code Exception}, que venceria este
 * e transformaria 404/409/422 do ReportLenz em 500. Como este é escopado aos controllers do ReportLenz, ir primeiro não
 * afeta as rotas da aplicação.
 */
@org.springframework.core.annotation.Order(org.springframework.core.Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(basePackageClasses = TratadorDeErros.class)
public class TratadorDeErros {

    /** Corpo de erro estruturado, alinhado aos códigos do jrxml-core. */
    public record ErroResponse(String codigo, String mensagem) {}

    @ExceptionHandler(ErroDeRender.PullProibido.class)
    public ResponseEntity<ErroResponse> pullProibido(ErroDeRender.PullProibido e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(new ErroResponse("CONTRACT_PULL_FORBIDDEN", e.getMessage()));
    }

    @ExceptionHandler(ErroDeRender.JrxmlInvalido.class)
    public ResponseEntity<ErroResponse> jrxmlInvalido(ErroDeRender.JrxmlInvalido e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(new ErroResponse("JRXML_INVALIDO", e.getMessage()));
    }

    /** G7 (ADR-016): expressão/estrutura fora da allowlist — erro do template. */
    @ExceptionHandler(ErroDeRender.ExpressaoProibida.class)
    public ResponseEntity<ErroValidacaoResponse> expressaoProibida(ErroDeRender.ExpressaoProibida e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(new ErroValidacaoResponse("EXPRESSAO_PROIBIDA", e.getMessage(), e.violacoes()));
    }

    @ExceptionHandler(ErroDeRender.FalhaDeRender.class)
    public ResponseEntity<ErroResponse> falhaDeRender(ErroDeRender.FalhaDeRender e) {
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(new ErroResponse("FALHA_DE_RENDER", e.getMessage()));
    }

    /** published é imutável (RFC-006 §2) — mutação indevida → 409. */
    @ExceptionHandler(dev.reportlenz.render.publish.RepositorioDeTemplates.VersaoImutavel.class)
    public ResponseEntity<ErroResponse> versaoImutavel(dev.reportlenz.render.publish.RepositorioDeTemplates.VersaoImutavel e) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new ErroResponse("VERSAO_IMUTAVEL", e.getMessage()));
    }

    /** Registro inexistente ou fora do alcance do usuário (ADR-028 §1) — sem distinguir os dois. */
    @ExceptionHandler(dev.reportlenz.render.documentos.DocumentoNaoEncontrado.class)
    public ResponseEntity<ErroResponse> documentoNaoEncontrado(dev.reportlenz.render.documentos.DocumentoNaoEncontrado e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(new ErroResponse("DOCUMENTO_NAO_ENCONTRADO", "documento não encontrado"));
    }

    /** Corpo de erro com a lista de problemas (vínculos, ADR-028 §2). */
    public record ErroComProblemasResponse(String codigo, String mensagem, java.util.List<String> problemas) {}

    @ExceptionHandler(dev.reportlenz.render.documentos.VinculosDeDocumentos.VinculosInvalidos.class)
    public ResponseEntity<ErroComProblemasResponse> vinculosInvalidos(dev.reportlenz.render.documentos.VinculosDeDocumentos.VinculosInvalidos e) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                .body(new ErroComProblemasResponse("VINCULOS_INVALIDOS", "vínculos recusados", e.problemas()));
    }

    /** Corpo do 422 de parâmetros (ADR-028 §3): uma violação por parâmetro. */
    public record ErroDeParametrosResponse(String codigo, String mensagem,
            java.util.List<dev.reportlenz.render.documentos.Violacao> violacoes) {}

    @ExceptionHandler(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.ParametrosInvalidos.class)
    public ResponseEntity<ErroDeParametrosResponse> parametrosInvalidos(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.ParametrosInvalidos e) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                .body(new ErroDeParametrosResponse("PARAMETROS_INVALIDOS", "parâmetros inválidos", e.violacoes()));
    }

    @ExceptionHandler(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.TipoInexistente.class)
    public ResponseEntity<ErroResponse> tipoInexistente(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.TipoInexistente e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ErroResponse("TIPO_INEXISTENTE", e.getMessage()));
    }

    @ExceptionHandler(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.ModeloNaoVinculado.class)
    public ResponseEntity<ErroResponse> modeloNaoVinculado(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.ModeloNaoVinculado e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ErroResponse("MODELO_NAO_VINCULADO", e.getMessage()));
    }

    @ExceptionHandler(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.SemModelo.class)
    public ResponseEntity<ErroResponse> semModelo(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.SemModelo e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ErroResponse("SEM_MODELO", e.getMessage()));
    }

    @ExceptionHandler(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.VinculoIncompativel.class)
    public ResponseEntity<ErroComProblemasResponse> vinculoIncompativel(dev.reportlenz.render.documentos.ExecucaoDeDocumentos.VinculoIncompativel e) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new ErroComProblemasResponse("VINCULO_INCOMPATIVEL", "o modelo vinculado não serve ao tipo", e.problemas()));
    }

    /** Requisição sem tenant resolvível (ADR-027). */
    @ExceptionHandler(dev.reportlenz.render.tenant.TenantAusente.class)
    public ResponseEntity<ErroResponse> tenantAusente(dev.reportlenz.render.tenant.TenantAusente e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(new ErroResponse("TENANT_AUSENTE", e.getMessage()));
    }

    /** Publicar/deprecar o modelo da plataforma (ou de outro tenant) — ADR-027. */
    @ExceptionHandler(dev.reportlenz.render.publish.RepositorioDeTemplates.VersaoDeOutroEscopo.class)
    public ResponseEntity<ErroResponse> versaoDeOutroEscopo(dev.reportlenz.render.publish.RepositorioDeTemplates.VersaoDeOutroEscopo e) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(new ErroResponse("TEMPLATE_DE_OUTRO_ESCOPO", e.getMessage()));
    }

    /** IA indisponível degrada sem quebrar o designer (RFC-005/ADR-014). */
    @ExceptionHandler(dev.reportlenz.render.assist.ErroDoAssistente.IaIndisponivel.class)
    public ResponseEntity<ErroResponse> iaIndisponivel(dev.reportlenz.render.assist.ErroDoAssistente.IaIndisponivel e) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(new ErroResponse("IA_INDISPONIVEL", e.getMessage()));
    }

    /** O modelo fugiu do formato pedido — o front oferece "tentar de novo". */
    @ExceptionHandler(dev.reportlenz.render.assist.ErroDoAssistente.RespostaInvalida.class)
    public ResponseEntity<ErroResponse> respostaInvalida(dev.reportlenz.render.assist.ErroDoAssistente.RespostaInvalida e) {
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(new ErroResponse("IA_RESPOSTA_INVALIDA", e.getMessage()));
    }

    /** Pedido do copiloto fora do formato ou dos limites (ADR-029). */
    @ExceptionHandler(dev.reportlenz.render.assist.ErroDoAssistente.RequisicaoInvalida.class)
    public ResponseEntity<ErroResponse> requisicaoDoCopilotoInvalida(
            dev.reportlenz.render.assist.ErroDoAssistente.RequisicaoInvalida e) {
        return ResponseEntity.badRequest().body(new ErroResponse("IA_REQUISICAO_INVALIDA", e.getMessage()));
    }

    /** O modelo configurado não aceita function calling: erro de configuração (ADR-029 D7). */
    @ExceptionHandler(dev.reportlenz.render.assist.ErroDoAssistente.ModeloSemFerramentas.class)
    public ResponseEntity<ErroResponse> modeloSemFerramentas(
            dev.reportlenz.render.assist.ErroDoAssistente.ModeloSemFerramentas e) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(new ErroResponse("IA_MODELO_SEM_FERRAMENTAS", e.getMessage()));
    }

    /** Limite de uso do copiloto (ADR-018 §3, ADR-029 D8). */
    @ExceptionHandler(dev.reportlenz.render.assist.ErroDoAssistente.LimiteExcedido.class)
    public ResponseEntity<ErroResponse> limiteDaIaExcedido(dev.reportlenz.render.assist.ErroDoAssistente.LimiteExcedido e) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", String.valueOf(e.retryAposSegundos()))
                .body(new ErroResponse("IA_LIMITE_EXCEDIDO", e.getMessage()));
    }

    /** Corpo do 422: a lista de violações do inputSchema (RFC-002 §5). */
    public record ErroValidacaoResponse(String codigo, String mensagem, java.util.List<String> violacoes) {}

    @ExceptionHandler(ErroDeRender.PayloadForaDoContrato.class)
    public ResponseEntity<ErroValidacaoResponse> payloadForaDoContrato(ErroDeRender.PayloadForaDoContrato e) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                .body(new ErroValidacaoResponse("PAYLOAD_FORA_DO_CONTRATO", e.getMessage(), e.violacoes()));
    }
}
