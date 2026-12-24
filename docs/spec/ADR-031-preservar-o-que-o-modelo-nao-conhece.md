# ADR-031 — Preservar o que o modelo não conhece

- **Status:** Accepted (abordagem aprovada pelo usuário em 2026-12-24)
- **Data:** 2026-12-24
- **Relacionado:** RFC-001 (modelo como subconjunto), ADR-002, ADR-003, ADR-013, ADR-016, ADR-029, ADR-030
- **Jira:** REP-10 (épico REP-2)

## Contexto

O modelo do jrxml-core cobre um subconjunto do JRXML 7 (RFC-001 §3). Até aqui, o parse lia só o
subconjunto e o serializer escrevia só o modelo, então **tudo o mais sumia sem aviso** ao abrir e salvar.
Num relatório vindo do Jaspersoft Studio isso apagava, por exemplo:
- `evaluationTime`, `positionType`, `stretchType`, `markup` e `removeLineWhenBlank`;
- hyperlink, `<box>`, `<paragraph>` e as `<property>` dos elementos;
- `uuid` e opções de grupo e de relatório;
- seções como `<lastPageFooter>`.

Isso foi testado em 2026-12-23. Para o REP-2 (paridade com o Studio), esse é o primeiro bloqueio: não
dá para abrir um relatório do Studio no designer sem estragá-lo.

O Jira deixava duas saídas: guardar o que não é modelado, ou recusar salvar listando o que se perderia.
A recusa seria mais simples, mas na prática bloquearia quase todo relatório do Studio.

## Decisão

1. **Guardar no nó de origem.** O parse guarda, em `preservado?: Preservado`, os atributos e os elementos
   filhos que não lê. Isso vale para a raiz, estilo, estilo condicional, field, parameter, variable,
   grupo, banda, elemento, coluna e célula de tabela. No barcode e na tabela, o `<component>` tem o seu
   próprio campo, `preservadoDoComponente`. Os filhos ficam como árvore tipada (`NoXml`: tag, atributos,
   texto e filhos), não como texto opaco.
2. **Devolver no mesmo nó.** O serializer escreve os atributos guardados depois dos do modelo, e os
   filhos guardados depois dos que o modelo emite. Quando o modelo emite um atributo com o mesmo nome,
   o do modelo vence e o guardado sai. Para a Library a ordem dos filhos não importa: o
   `PreservadoDoStudioTest` prova que o original e o round-trip são o mesmo design para a 7.1.1.
3. **As listas do que é lido são explícitas, por nó.** Elas precisam bater com o que o serializer emite;
   o teste de idempotência (`parse(serialize(parse(x)))` igual a `parse(x)`) pega a divergência. O
   `whenNoDataType` da raiz só conta como lido quando é o valor que o serializer já deriva da banda noData
   (`NoDataSection`); qualquer outro valor fica guardado.
4. **Guardar não fura gate.** O anti-Pull e o dialeto 6.x continuam valendo no documento inteiro antes
   do parse, então nada proibido chega a ser guardado. O G7 do servidor coleta as expressões do design
   inteiro pela Library, inclusive as guardadas: um `<import>` do Studio, por exemplo, volta no salvar e
   o publish o recusa como antes. No cliente, o `validateContract` confere as referências `$F`, `$P` e `$V`
   de toda `<expression>` e `<...Expression>` guardada, no escopo do nó. Não desce em `<component>`
   guardado, porque ali o escopo muda.
5. **Não é editável.** O designer mantém o guardado nas edições, porque as mutações são por spread. Na
   colagem, a cópia perde o `uuid` guardado, inclusive o dos filhos. O painel de propriedades e a aba
   Página mostram "Preservado do JRXML" com a lista do que veio. O catálogo da IA exclui as duas chaves
   (`ForaDoCatalogo`), então o copiloto não as vê nem consegue gravá-las.

## Fora desta decisão (limites conhecidos)

- **Nós que o serializer regenera.** O `<dataset>` da tabela sai sempre como `<campo>_ds` só com os
  fields, e o `<datasetRun>` só com o `dataSourceExpression`. O que mais vier neles se perde, como o
  `uuid` do dataset ou os parâmetros do datasetRun.
- **Grupos com várias bandas.** Só a primeira banda de `groupHeader` e de `groupFooter` é lida.
- **Ausente vira explícito.** `splitType` ausente vira `Stretch` no modelo e sai ausente; para o engine
  é o mesmo.
- **Elementos fora do subconjunto.** Um elemento fora do subconjunto continua recusado com
  `UNSUPPORTED_ELEMENT`, porque guardar um elemento posicionado sem desenhá-lo no canvas enganaria quem
  edita. Eles entram como tarefas próprias do REP-2 (o `break` entrou no REP-13).

## Consequências

- Um JRXML do Studio abre, é editado e salva sem perder o que o modelo não cobre. A prova fica no
  jrxml-core (`test/preservado.test.ts`), no harness (G1 sobre `fixtures-studio/`) e no render-service
  (`PreservadoDoStudioTest`).
- O modelo ganha dois campos opcionais. Um JRXML que só tem o que o modelo conhece não ganha nada
  guardado, e o XML dele sai byte a byte igual ao de antes.
- Cada atributo ou filho que o modelo passar a ler sai da lista do que é guardado na mesma mudança.
