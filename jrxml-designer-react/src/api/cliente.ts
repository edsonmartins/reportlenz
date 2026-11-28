/**
 * Cliente do render-service injetado na instância do designer (ADR-025):
 * toda chamada do componente passa por aqui — nunca por `fetch` direto.
 */
/** Mesma assinatura do `fetch`, com caminho relativo ao render-service (ex.: `/render/preview`). */
export type ClienteDaApi = (caminho: string, init?: RequestInit) => Promise<Response>;

/** Token fornecido pela aplicação hospedeira (síncrono ou assíncrono; vazio = sem cabeçalho). */
export type ObterToken = () => string | null | undefined | Promise<string | null | undefined>;

/**
 * Cabeçalhos extras da aplicação hospedeira, pedidos a CADA requisição (ADR-027):
 * ex. `{ 'X-TENANT-ID': tenantAtual }` num backend multi-tenant. Não sobrescrevem
 * `Authorization` (vem de `getAccessToken`) nem `Content-Type`.
 */
export type ObterCabecalhos = () => Record<string, string> | Promise<Record<string, string>>;

export interface OpcoesDoCliente {
  /** Base do render-service (ex.: `https://relatorios.empresa.com.br`). Default: mesma origem. */
  apiBaseUrl?: string;
  /**
   * Chamado a CADA requisição (ADR-025 §4): o componente nunca guarda o token
   * — a aplicação o renova como quiser (refresh do Keycloak, MSAL…).
   */
  getAccessToken?: ObterToken;
  /** 401 do serviço: a aplicação decide (renovar sessão, redirecionar ao login…). */
  /** Cabeçalhos extras por requisição (ex.: `X-TENANT-ID`, ADR-027). */
  getHeaders?: ObterCabecalhos;
  onNaoAutorizado?: () => void;
}

/** Junta base e caminho sem barra dupla nem perdida. */
export function urlDoServico(apiBaseUrl: string | undefined, caminho: string): string {
  if (!apiBaseUrl) return caminho;
  return `${apiBaseUrl.replace(/\/+$/, '')}/${caminho.replace(/^\/+/, '')}`;
}

export function criarClienteDaApi(opcoes: OpcoesDoCliente = {}): ClienteDaApi {
  return async (caminho, init = {}) => {
    const headers = new Headers(init.headers);
    const extras = (await opcoes.getHeaders?.()) ?? {};
    for (const [nome, valor] of Object.entries(extras)) {
      const minusculo = nome.toLowerCase();
      if (minusculo === 'authorization' || headers.has(nome)) continue;
      headers.set(nome, valor);
    }
    const token = await opcoes.getAccessToken?.();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const resposta = await fetch(urlDoServico(opcoes.apiBaseUrl, caminho), { ...init, headers });
    if (resposta.status === 401) opcoes.onNaoAutorizado?.();
    return resposta;
  };
}

/**
 * Cliente da instância PADRÃO (fora de um provider): mesma origem, sem token.
 * Não importa o OIDC da SPA — a biblioteca não leva `oidc-client-ts` (ADR-025).
 */
export const clientePadrao: ClienteDaApi = criarClienteDaApi();
