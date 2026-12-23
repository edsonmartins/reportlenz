# Change: copiloto-no-editor

## Why
O assistente da Fase 4 gera um relatório inteiro a partir de uma descrição (`/assist/gerar-template`) ou
uma expressão (`/assist/gerar-expressao`), de uma vez só. O usuário quer um copiloto **dentro do editor**,
como no Mentors IPaaS e no ArchFlow: conversar com a IA para montar, alterar e corrigir o relatório
aberto, em vários turnos, vendo o resultado no canvas e podendo desfazer.

## What Changes
- **Endpoint de conversa** `POST /assist/conversa` (SSE) no starter, com function calling no provedor
  (OpenRouter por padrão). O servidor não guarda estado, o teto de iterações é conferido no servidor, e o
  contexto vindo do cliente chega cercado com nonce.
- **Ferramentas do editor** no `jrxml-designer-react`, sobre `store/mutacoes.ts`. Elas recusam o que não
  existe no catálogo ou no contrato e devolvem os problemas de validação do `jrxml-core` para o modelo se
  corrigir.
- **Catálogo** compacto e versionado de elementos e propriedades, gerado a partir do modelo do
  `jrxml-core`.
- **Painel de conversa** no designer: streaming, ações aplicadas, parar, e cada turno como **um passo de
  desfazer**, com "Manter / Desfazer o turno". Substitui o `AssistenteDrawer`.
- **Ações rápidas:** corrigir os erros do checker, sugerir propriedades do elemento selecionado, explicar
  o relatório e gerar expressão.
- `LimiteDaIa` passa a contar turnos do usuário.

## Impact
- Affected specs: `ai-assist` (MODIFIED: draft editável; ADDED: conversa no editor)
- Affected code: `reportlenz-spring-boot-starter` (pacote `assist`, `ClienteDeInferencia` com tools e
  stream, `LimiteDaIa`), `jrxml-core` (catálogo), `jrxml-designer-react` (ferramentas, painel,
  `recursos.assistente`).
- ADR: ADR-029 (emenda o ADR-014 §4 e a RFC-005 §4.4). Jira: épico REP-23.
- Compatibilidade: `/assist/gerar-template` e `/assist/gerar-expressao` continuam, e a API pública do
  componente ganha só uma opção nova.
