package dev.reportlenz.render.assist;

/**
 * Erros do assistente de IA (RFC-005, ADR-014): indisponibilidade degrada sem
 * quebrar o designer (o front trata 503 como "IA indisponível", padrão do
 * copiloto do mentors-ipaas-admin).
 */
public sealed class ErroDoAssistente extends RuntimeException {

    public ErroDoAssistente(String mensagem, Throwable causa) {
        super(mensagem, causa);
    }

    public ErroDoAssistente(String mensagem) {
        super(mensagem);
    }

    /** Sem chave configurada ou provedor fora do ar → 503 IA_INDISPONIVEL. */
    public static final class IaIndisponivel extends ErroDoAssistente {
        public IaIndisponivel(String mensagem, Throwable causa) {
            super(mensagem, causa);
        }

        public IaIndisponivel(String mensagem) {
            super(mensagem);
        }
    }

    /** O modelo respondeu algo que não é o JSON esperado → 502 IA_RESPOSTA_INVALIDA. */
    public static final class RespostaInvalida extends ErroDoAssistente {
        public RespostaInvalida(String mensagem, Throwable causa) {
            super(mensagem, causa);
        }
    }

    /** Pedido do copiloto fora do formato ou dos limites (ADR-029) → 400 IA_REQUISICAO_INVALIDA. */
    public static final class RequisicaoInvalida extends ErroDoAssistente {
        public RequisicaoInvalida(String mensagem) {
            super(mensagem);
        }
    }

    /** O modelo configurado não aceita function calling (ADR-029 D7) → 422 IA_MODELO_SEM_FERRAMENTAS. */
    public static final class ModeloSemFerramentas extends ErroDoAssistente {
        public ModeloSemFerramentas(String mensagem) {
            super(mensagem);
        }
    }

    /** O modelo tentou embutir fonte de dados num argumento de ferramenta (ADR-003) → CONTRACT_PULL_FORBIDDEN. */
    public static final class PullNaFerramenta extends ErroDoAssistente {
        public PullNaFerramenta(String ferramenta) {
            super("CONTRACT_PULL_FORBIDDEN: a IA tentou embutir fonte de dados em " + ferramenta + "; turno recusado");
        }
    }

    /** Limite de uso da IA atingido (ADR-018 §3) → 429 IA_LIMITE_EXCEDIDO com Retry-After. */
    public static final class LimiteExcedido extends ErroDoAssistente {
        private final long retryAposSegundos;

        public LimiteExcedido(String mensagem, long retryAposSegundos) {
            super(mensagem);
            this.retryAposSegundos = retryAposSegundos;
        }

        public long retryAposSegundos() {
            return retryAposSegundos;
        }
    }
}
