# ADR-033 — Tabela cruzada (crosstab)

- **Status:** Proposed (rascunho para revisão do usuário, 2026-12-24)
- **Data:** 2026-12-24
- **Relacionado:**
  - RFC-001 (modelo como subconjunto), RFC-004 §8 (editor de tabela)
  - ADR-003 (Push), ADR-016 (G7), ADR-021 (filtro de classes)
  - ADR-031 (preservar o desconhecido), ADR-032 (gráficos)
- **Jira:** REP-20 (épico REP-3)

## Contexto

O Jira pede uma tabela cruzada com grupos de linha e de coluna, medidas e totais, alimentada por coleção
do contrato, com um editor próprio de células (cabeçalhos, totais e cantos). É a maior tarefa do épico.

Hoje um `<element kind="crosstab">` vindo do Studio é recusado no parse do core.

Os fatos abaixo foram conferidos na 7.1.1 em 2026-12-24, com `JRXmlWriter`, `JRXmlLoader`, o
`CompiladorJrxml` do serviço e um fill com exportação para PDF, num script à parte:

1. **Sem dependência nova.** A tabela cruzada está no JAR principal (`net.sf.jasperreports.crosstabs`).
2. **Forma canônica:**

   ```xml
   <element kind="crosstab" x y width height>
     <dataset><datasetRun subDataset="itens_ds"><dataSourceExpression>…</dataSourceExpression></datasetRun></dataset>
     <rowGroup name="categoria" totalPosition="End" width="100">
       <bucket class="java.lang.String"><expression>$F{categoria}</expression></bucket>
       <header>elementos</header>
       <totalHeader>elementos</totalHeader>
     </rowGroup>
     <columnGroup name="mes" totalPosition="End" height="20">…igual…</columnGroup>
     <measure name="soma" calculation="Sum" class="java.math.BigDecimal"><expression>$F{valor}</expression></measure>
     <cell width="60" height="20"><contents>elementos</contents></cell>
     <cell width="60" height="20" rowTotalGroup="categoria"><contents>…</contents></cell>
     <cell width="60" height="20" columnTotalGroup="mes"><contents>…</contents></cell>
     <cell width="60" height="20" rowTotalGroup="categoria" columnTotalGroup="mes"><contents>…</contents></cell>
   </element>
   ```

   Com 3 linhas (A/jan 10, A/fev 5, B/jan 7), o fill dá os totais por linha (15 e 7), por coluna (5 e 17)
   e o geral (22).
3. **Escopo das células.** Dentro das células e dos cabeçalhos, `$F` não existe: o compile falha com
   "Field not found". Valem:
   - `$V{<grupo>}` (o valor do grupo);
   - `$V{<medida>}`;
   - os totais `$V{<medida>_<grupo>_ALL}` e `$V{<medida>_<grupoDeLinha>_<grupoDeColuna>_ALL}`.

   `$F` só aparece nas expressões do bucket e da medida.
4. **Ordem.** O bucket ordena pelo valor (ascendente por padrão): "fev" vem antes de "jan".
   `orderByExpression` e `comparatorExpression` mudam isso.
5. **Ponto de carga de classe sem cobertura (achado).** A medida aceita `incrementerFactoryClass` e
   `percentageCalculatorClass`. Hoje o G7 recusa `incrementerFactoryClass` só em `<variable>`.
   - Numa medida de crosstab, uma fábrica que exista no classpath compila sem aviso. Isso foi testado com
     `JRDistinctCountExtendedIncrementerFactory`.
   - O designer não chega lá, porque o core recusa a crosstab. Mas o serviço recebe JRXML direto pela API.
   - O alcance é limitado: só carrega classe que já está no classpath e implementa a interface. Mesmo
     assim, contraria o ADR-016 ("sem factory").

## Decisão

### 1. Fechar o achado primeiro, separado do REP-20

O G7 passa a recusar `incrementerFactoryClass` e `percentageCalculatorClass` em toda medida de crosstab,
como já faz na `<variable>`. O teste cobre as duas e também as crosstabs dentro de frame.

Isso vale com ou sem o REP-20, porque o serviço já aceita crosstab hoje. Vai num PR pequeno e próprio,
antes do resto.

### 2. Subconjunto do modelo

Um elemento `crosstab` com:

- **Origem dos dados**, com as duas formas do ADR-032 §3, ambas em Push:
  - **campo-coleção:** `datasetRun`, o caso que o Jira pede;
  - **linhas do relatório:** sem `datasetRun`. O validador aceita essa forma só no summary e no rodapé de
    grupo, como o gráfico.
- **Grupos de linha e de coluna** (ao menos um de cada):
  - `name`;
  - expressão do bucket (`class` vem do tipo do campo do contrato);
  - `order` (`Ascending` ou `Descending`) e `totalPosition` (`Start`, `End` ou `None`);
  - largura do grupo de linha ou altura do grupo de coluna;
  - as células `header` e `totalHeader`.
- **Medidas** (ao menos uma):
  - `name`, `calculation` e a expressão do valor;
  - `calculation` aceita `Sum`, `Count`, `DistinctCount`, `Average`, `Lowest`, `Highest`, `First` e
    `Nothing`;
  - `class` vem do cálculo e do tipo do valor.
- **Células:**
  - a de dados e as de total, cada uma com `width`, `height`, `rowTotalGroup` e `columnTotalGroup`;
  - o canto (`headerCell`).
- **Conteúdo das células:**
  - **aceitos:** `staticText`, `textField`, `line`, `rectangle` e `frame`;
  - **recusados:** tabela, lista, subreport, gráfico e outra crosstab dentro da célula.

O resto fica guardado pela regra do ADR-031:
- `orderByExpression`, `comparatorExpression` e `percentageType`;
- `<parameter>` da crosstab;
- `repeatColumnHeaders`/`repeatRowHeaders`, `columnBreakOffset` e `runDirection`;
- estilos de célula (`<box>` e `style` da célula).

As expressões guardadas continuam passando pelo G7 e pelo `validateContract`.

### 3. Validação (core)

- **Escopo de bucket e medida:** os `$F` da origem, ou seja, o item da coleção ou o relatório.
- **Escopo de células e cabeçalhos:** só as variáveis da crosstab:
  - `$V{grupo}`, `$V{medida}` e as combinações `_ALL` de cada medida com cada grupo, e com cada par de
    grupos;
  - mais os parâmetros built-in.

  Um `$F` numa célula sai como erro, antes do compile, com a mensagem de que a célula só enxerga
  grupos, medidas e totais.
- **Nomes:** únicos entre grupos e medidas.
- **Totais:** todo `rowTotalGroup`/`columnTotalGroup` aponta para um grupo existente. Cada total ligado
  (`totalPosition` diferente de `None`) tem a sua célula.
- **Limite do V1:** até 3 grupos de linha e 3 de coluna. As combinações de total crescem como
  (L+1)·(C+1) células.

### 4. Designer: editor de células no painel e grade no canvas

- **Canvas.** A crosstab aparece como a grade que o engine vai montar:
  - canto, cabeçalhos de coluna, cabeçalhos de linha, a célula de dados e as de total;
  - cada célula mostra o texto ou a expressão do primeiro elemento;
  - com o rótulo de aproximação (I-8): o número de colunas e linhas reais só existe no fill.
  - O canvas não edita a célula diretamente; clicar numa célula seleciona a crosstab e abre aquela
    célula no painel.
- **Painel (`EditorDeCrosstab`).** No espírito do `EditorDeTabela` (RFC-004 §8):
  - origem dos dados;
  - grupos de linha e de coluna: acrescentar, remover, reordenar, campo, ordem e posição do total;
  - medidas: campo, cálculo e formato (pattern do campo, como na tabela);
  - a grade de células, em que cada célula edita o texto ou a expressão. O autocomplete oferece só as
    variáveis que valem ali.
  - Ligar ou desligar um total cria ou remove as células correspondentes.
- **Paleta:** "Tabela cruzada de $F{coleção}" e "Tabela cruzada das linhas do relatório", pré-preenchidas
  com:
  - o primeiro campo texto como linha e o segundo como coluna;
  - `Sum` do primeiro numérico;
  - totais no fim, e todas as células com `$V{medida}` e o pattern do campo.
- Arrastar elementos livremente dentro da célula fica para depois. A célula do V1 tem um campo e um
  texto, como a da tabela.

### 5. Copiloto

O catálogo da IA ganha `crosstab`, `crosstabGroup`, `crosstabMeasure` e `crosstabCell`. A regra do
escopo das células vai no catálogo ("dentro da célula, use $V{grupo}, $V{medida} e $V{medida_grupo_ALL};
$F não existe").

O resumo do catálogo hoje tem 16.968 caracteres para um teto de 18 mil, e a crosstab não cabe sem mexer
nisso. A decisão é:
- enxugar as descrições existentes;
- se ainda não couber, subir o teto para 20 mil (~5k tokens), registrado no PR.

A avaliação ao vivo ganha um caso, por exemplo "total por categoria e mês numa tabela cruzada no summary".

### 6. Entrega em partes

| PR | Conteúdo |
|---|---|
| 1 | G7 da medida (§1), sozinho |
| 2 | core: modelo, parse, serialize, validação e catálogo; fixture do Studio no harness; teste de engine com fill e totais |
| 3 | designer (canvas, painel, paleta e mutações) e o caso da avaliação ao vivo |

O REP-20 fecha no PR 3.

## Consequências

- **Cobertura:** um relatório do Studio com crosstab simples abre e salva sem perder nada. A crosstab
  com elementos fora do subconjunto dentro das células continua recusada, e a mensagem diz o quê.
- **Escopo próprio:** o validador ganha o escopo de variáveis da crosstab, distinto do relatório e do
  item.
- **Designer:** ganha o seu editor mais complexo. Os testes do painel ficam em arquivos separados, por
  causa da limitação conhecida do jsdom com vários Select do Mantine por teste.
- **Catálogo:** o resumo pode passar do teto atual (§5).
- **Fora do escopo:**
  - ordenação por medida (`orderByExpression`) e percentuais, que ficam guardados;
  - várias medidas por célula com layout livre;
  - quebra de colunas entre páginas configurável (o padrão do engine vale).

## Alternativas consideradas

- **Só a origem por coleção, como diz o Jira.** É mais simples, mas deixaria de fora o caso clássico do
  Studio (crosstab no summary sobre as linhas). O gráfico já aceita as duas formas, e o validador e a
  paleta reaproveitam a mesma lógica.
- **Editar a célula direto no canvas.** É a experiência do Studio, mas exige seleção, arraste e snap
  dentro de uma grade com tamanho variável. O ganho do V1 está na estrutura (grupos, medidas e totais),
  não no layout livre da célula. Fica para uma tarefa futura, se for pedida.
- **Esconder a crosstab atrás do guardado (ADR-031),** sem modelar. Abriria o relatório, mas não
  permitiria criar nem editar, e o Jira pede as duas coisas.
