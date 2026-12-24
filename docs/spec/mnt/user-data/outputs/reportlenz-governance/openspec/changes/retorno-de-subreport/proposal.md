# Change: retorno-de-subreport

## Why
Um total calculado no sub-relatório (itens de cada pedido, entregas de cada cliente) muitas vezes precisa
aparecer no relatório principal. Hoje um subreport com `<returnValue>` é recusado com
`UNSUPPORTED_ELEMENT`, e um JRXML do Studio que usa o retorno não abre. REP-15 (épico REP-2).

## What Changes
- **Modelo:** `returnValues?: SubreportReturnValue[]` no subreport (`subreportVariable`, `toVariable`,
  `calculation` opcional, com o mesmo enum das variáveis). Escrito na forma do `JRXmlWriter` da 7.1.1.
- **Validação:** o retorno só cai numa variável declarada do relatório; as do engine (`PAGE_NUMBER` etc.)
  e nomes inexistentes são acusados.
- **Designer:**
  - seção "Retornos do sub-relatório" no painel: variável do filho, variável que recebe, cálculo e
    remover;
  - "+ retorno" fica desligado, com dica, enquanto o relatório não tiver variável.
- **IA:** objeto `subreportReturnValue` no catálogo, com a regra de uso (variável System, lida depois do
  subreport); a avaliação ao vivo ganha o caso "total do sub-relatório volta ao principal".

## Impact
- Affected specs: `elementos` (ADDED: retorno de subreport)
- Affected code: `jrxml-core` (model, parse, serialize, validate, ia), `jrxml-designer-react` (props,
  store, avaliacoes), `reportlenz-core` (teste).
- Jira: REP-15 (épico REP-2). Sem ADR novo: o sub-relatório continua o literal `"repo:<codename>"` do
  ADR-020; o retorno só troca valores entre variáveis.
