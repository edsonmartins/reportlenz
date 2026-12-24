# Change: preservar-desconhecido

## Why
O parse do jrxml-core lia só o subconjunto do modelo, e o serializer escrevia só o modelo: ao abrir e
salvar um JRXML do Jaspersoft Studio, tudo o mais sumia sem aviso (`evaluationTime`, `positionType`,
`stretchType`, `markup`, `removeLineWhenBlank`, hyperlink, `<box>`, `<paragraph>`, `uuid`, opções de grupo,
`<lastPageFooter>`...). É o primeiro bloqueio do REP-2 (paridade com o Studio).

## What Changes
- **Modelo:** `Preservado` (atributos e filhos `NoXml`) opcional na raiz, estilo, estilo condicional,
  field, parameter, variable, grupo, banda, elemento, coluna e célula; `preservadoDoComponente` no barcode
  e na tabela.
- **Parse e serializer:** guardam e devolvem no mesmo nó; o atributo do modelo vence o guardado de mesmo
  nome; o `whenNoDataType` derivado da banda noData não é guardado.
- **Validação:** o `validateContract` confere as referências das expressões guardadas.
- **Designer:** aviso "Preservado do JRXML" no painel do elemento e na aba Página; colar não copia o
  `uuid` guardado.
- **IA:** o catálogo exclui as chaves do guardado, que ficam fora do alcance do copiloto.
- **Prova:** fixture sintético no formato do Studio, round-trip no TS, G1 no harness e comparação dos
  dois designs na Library 7.1.1.

## Impact
- Affected specs: `elementos` (ADDED: preservação do que o modelo não conhece)
- Affected code: `jrxml-core` (model, parse, serialize, validate, ia), `jrxml-designer-react` (props,
  store), `tools/jr7-harness` (fixtures-studio no CI), `reportlenz-core` (teste).
- ADR: ADR-031. Jira: REP-10 (épico REP-2).
- Compatibilidade: campos opcionais; JRXML só com o que o modelo conhece sai byte a byte igual.
