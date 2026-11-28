# Change: documentos-por-tipo

## Why
As aplicações que embarcam o ReportLenz precisam imprimir a partir das próprias telas: a cópia do pedido
na tela do pedido, a listagem do período na tela da listagem. Hoje cada tela chamaria o motor à mão, ou
mandaria ao preview os dados do navegador, o que contraria o Push (ADR-003) e passa por cima das
permissões da aplicação. A tela também precisa passar parâmetros, que podem ser constantes do modelo,
dados da tela ou o que o usuário informa na hora, e a aplicação precisa de um momento antes de executar.

## What Changes
- **Tipo de documento** (SPI `FonteDeDocumento`): contrato dos dados + parâmetros de seleção e de
  apresentação; `montar(...)` busca pela aplicação, com permissão e tenant.
- **Vínculo tipo → modelos** por tenant (queda no global, ADR-027): padrão, constantes (fixas ou não) e
  compatibilidade conferida com o contrato.
- **N parâmetros:** travados ou sugeridos pela tela, o resto pelo usuário; ordem e grupos, lista de
  valores do backend (dependente de outros parâmetros) e validação cruzada.
- **Resolução de parâmetros em camadas** (padrão → constante → tela → usuário → `onAntesDeExecutar` →
  constante fixa), validada no servidor.
- **`<ReportLenzImprimir>`**: menu de modelos, formulário gerado do schema, `onAntesDeExecutar`, modal
  com PDF, imprimir e baixar.
- **Designer "Novo modelo para…"**: template em branco com o contrato do tipo.
- **Auditoria de execução** e papel `reportlenz-impressor`.

## Impact
- Affected specs: `documentos` (nova capability)
- Affected code: `reportlenz-spring-boot-starter` (pacote `documentos`, migração V4, segurança),
  `jrxml-core` (inputSchema → DataContract), `jrxml-designer-react` (componente e galeria por tipo).
- ADR: ADR-028. Versão: 0.3.0.
