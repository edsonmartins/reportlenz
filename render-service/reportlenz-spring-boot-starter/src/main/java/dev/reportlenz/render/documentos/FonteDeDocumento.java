package dev.reportlenz.render.documentos;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Uma coisa imprimível da aplicação (ADR-028 §1): o tipo (contrato e
 * parâmetros) e a montagem dos dados. A aplicação registra um bean por tipo.
 *
 * <p>Tudo roda no thread da requisição, com o tenant e as permissões dela:
 * busque pela camada de aplicação, nunca por SQL avulso. Registro inexistente
 * ou fora do alcance do usuário → {@link DocumentoNaoEncontrado}.
 */
public interface FonteDeDocumento {

    TipoDeDocumento tipo();

    /**
     * O payload do documento (RFC-002), montado com os parâmetros de SELEÇÃO
     * já validados. Os parâmetros de apresentação não chegam aqui: o
     * ReportLenz os junta ao payload depois.
     */
    Map<String, Object> montar(ParametrosDoDocumento selecao);

    /**
     * Validação cruzada (ex.: início ≤ fim), sobre TODOS os parâmetros, depois
     * da validação por schema. Padrão: nenhuma violação.
     */
    default List<Violacao> validar(ParametrosDoDocumento parametros) {
        return List.of();
    }

    /**
     * Lista de valores de um parâmetro {@link Parametro#comListaDeValores()}.
     *
     * @param busca      texto digitado no campo; null ou vazio = as primeiras opções
     * @param informados os parâmetros que o usuário já informou (lista dependente)
     */
    default List<Opcao> opcoes(String parametro, String busca, ParametrosDoDocumento informados) {
        return List.of();
    }

    /**
     * Confere se um valor pertence à lista de valores (422 se não). Padrão:
     * procura em {@link #opcoes} sem busca; sobrescreva quando a lista é
     * grande ou paginada.
     */
    default Optional<Opcao> opcao(String parametro, Object valor, ParametrosDoDocumento informados) {
        String procurado = String.valueOf(valor);
        return opcoes(parametro, null, informados).stream()
                .filter(o -> Objects.equals(String.valueOf(o.valor()), procurado))
                .findFirst();
    }
}
