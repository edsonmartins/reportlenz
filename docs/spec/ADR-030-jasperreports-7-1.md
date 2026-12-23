# ADR-030 — JasperReports Library 7.1.1 como engine embarcada

- **Status:** Accepted (aceito pelo usuário em 2026-12-23)
- **Data:** 2026-12-23
- **Relacionado:** ADR-002 (emenda), ADR-003, ADR-007, ADR-013, ADR-016, ADR-021, ADR-022, ADR-026
- **Jira:** REP-1 (REP-4 a REP-7)

## Contexto

O ADR-002 fixou a Library 7.0.7 e exige um ADR novo para um salto de minor, "avaliando quebras de
esquema". A 7.1.1 é a última versão (03/11/2026, no Maven Central). Entre ela e a 7.0.7 há:

- **7.0.8:**
  - a propriedade `net.sf.jasperreports.query.parameter.clause.enabled`, para `$P!{}` e `$X{}`;
  - um filtro de hyperlink no export HTML (`export.html.href.filter.enabled` e `href.allow.pattern.*`);
  - o tagging de PDF/A e PDF/UA, que passou para a edição Pro.
- **7.1.0:**
  - DPI no template;
  - exportador XML de metadados;
  - a extensão opcional `jasperreports-openpdf`;
  - Jackson 2 pedido em 2.22.
- **7.1.1:**
  - cor de fundo da página;
  - cancelamento de export longo.

## Avaliação de quebras (feita no PR #31)

**Modelo de relatório.** As classes de design de 7.0.7 e 7.1.1 foram comparadas nos jars:
- **Acréscimos:**
  - `dpi` em `JRReport`, `JasperDesign` e `JRTemplate`, que vira um atributo novo da raiz do JRXML;
  - `backcolor` e `dpi` no `JasperPrint` e no formato de página, vindos da propriedade de relatório
    `net.sf.jasperreports.page.backcolor`.
- **Remoção:** só o método interno `getDefaultLineWidth` dos pens e caixas. O ReportLenz não o usa, e o
  build passa.

Nenhum elemento ou atributo do dialeto 7.0.7 saiu ou mudou de sentido.

**Evidência executada.**

| Verificação | Resultado na 7.1.1 |
|---|---|
| Harness de load + compile (G1, ADR-013) | 15/15 modelos do catálogo aceitos |
| `reportlenz-core` | 158 testes |
| `reportlenz-app` (starter + serviço) | 147 testes; os 3 de MinIO rodam no CI |
| `exemplos/host-spring` (ADR-026) | 11 testes, nenhum pulado |
| E2E com render real (ADR-022) | PNGs do catálogo **idênticos** às imagens de referência da 7.0.7 |

**Jackson 2.** A 7.1.1 pede o 2.22.4. Nas aplicações Spring Boot, o BOM do 4.0.7 fixa o 2.21.4, e toda a
suíte acima rodou com ele.

## Decisão

1. **Embarcar a Library 7.1.1.** O dialeto-alvo continua sendo o **JRXML 7** do ADR-002, e o que
   muda é a versão da Library que é autoridade do G1.
2. **Jackson 2 do BOM** do Spring Boot, sem override no starter (REP-5).
3. **Consultas desligadas no contexto do ReportLenz** (REP-6), como terceira barreira contra Pull
   depois do anti-Pull e do Push:
   - o contexto restrito (ADR-016) registra um único bundle de executores, que recusa toda linguagem com
     `CONTRACT_PULL_FORBIDDEN`;
   - o contexto restrito também desliga `query.parameter.clause.enabled`;
   - o contexto **global** do engine não é tocado, porque o starter roda dentro da aplicação
     hospedeira, e os relatórios próprios dela podem usar SQL;
   - a 7.0.8 não traz chave para desligar executores: sobrescrever a fábrica só funciona no contexto
     global.
4. **Não adotar agora:**
   - o filtro de hyperlink HTML, porque o ReportLenz só exporta PDF e PNG;
   - o `jasperreports-openpdf`, porque o `jasperreports-pdf` atende;
   - o exportador XML de metadados.
5. **DPI e cor de fundo da página** entram no `jrxml-core` pelo REP-8. Até lá:
   - `dpi` é um atributo desconhecido para o parser; o REP-10 trata de preservar atributos desconhecidos
     no round-trip;
   - a cor de fundo já passa, porque é propriedade de relatório e o `jrxml-core` preserva
     `properties`;
   - a constante `JRXML_DIALECT_TARGET` do `jrxml-core` passa a `7.1.1` junto com o REP-8.

## Consequências

- O G1 passa a ser a 7.1.1. Um JRXML aceito pela 7.0.7 continua aceito, como mostram os 15/15
  modelos.
- Os metadados da cor de fundo e do DPI chegam ao PDF só quando o designer souber emiti-los (REP-8).
- As aplicações hospedeiras recebem a 7.1.1 pela dependência transitiva do starter, com a mesma
  Jackson do BOM delas.

## Política de atualização

Continua a do ADR-002:
- **patch (7.1.x):** adotado com a suíte, o harness e o E2E verdes;
- **minor ou major:** exige um ADR com a comparação do modelo de design entre os jars, como a feita
  acima.
