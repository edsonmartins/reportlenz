# Change: texto-rico

## Why
Relatórios do Studio usam texto com marcação (negrito no meio da frase), entrelinha e recuo, links para
o sistema de origem e sumário (marcadores) no PDF. O ReportLenz só guardava esses atributos (ADR-031),
sem deixar editar, validar ou o copiloto usar. REP-21 (épico REP-3).

## What Changes
- **Modelo:**
  - `TextoRico` (staticText e textField): `markup` (`none` | `styled` | `html` | `rtf`) e `paragraph`
    (`lineSpacing`, `lineSpacingSize`, recuos, espaçamentos, `tabStopWidth`, `tabStops`), com o guardado
    do `<paragraph>`;
  - `Link` (textField e image): `linkType` (`None` | `Reference` | `LocalAnchor` | `LocalPage` |
    `RemoteAnchor` | `RemotePage`), `linkTarget`, as quatro `hyperlink*Expression`,
    `anchorNameExpression` e `bookmarkLevel`.
- **Dialeto 7.1.1:** os atributos são `linkType`/`linkTarget` (o `JRXmlWriter` confirma); os nomes antigos
  `hyperlinkType`/`hyperlinkTarget` continuam desconhecidos e guardados. `Null` e `Custom` ficam fora do
  subconjunto.
- **Validação:** expressões de link no escopo do contrato; cada tipo de link exige a expressão de
  destino que usa; `bookmarkLevel` exige `anchorNameExpression`.
- **Catálogo da IA:** propriedades de texto rico e link; objetos `paragraph` e `tabStop`.
- **Designer:** painel com marcação, entrelinha (com o fator ou os pt quando cabe), recuos, tipo de link
  com só as expressões que o tipo usa, janela, dica, âncora e nível no sumário; o canvas mostra o texto
  styled/html sem as tags (aproximação, I-8).
- **Allowlist de hyperlink (REP-6):** segue a decisão do ADR-030 §4: o filtro da 7.0.8 é do export HTML,
  e o ReportLenz só exporta PDF e PNG. As expressões de link passam pelo G7 como as demais.

## Impact
- Affected specs: `jrxml-core` (ADDED: texto rico e hyperlink), `designer` (ADDED: painel de texto e link)
- Affected code: `jrxml-core` (model, parse, serialize, validate, ia), `jrxml-designer-react` (props,
  canvas, mutações, avaliação), `reportlenz-core` (teste).
- ADR-031: os testes do guardado passam a usar `hyperlinkType` (nome antigo, ainda desconhecido) como
  exemplo, no lugar de `markup`.
- Jira: REP-21 (épico REP-3). Avaliação ao vivo: caso novo "logo com link e título no sumário do PDF".
