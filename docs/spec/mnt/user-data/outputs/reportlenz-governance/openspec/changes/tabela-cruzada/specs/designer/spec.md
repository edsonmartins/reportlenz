# Spec: designer (capability) — tabela cruzada (delta)

## ADDED Requirements

### Requirement: tabela cruzada no designer
O designer SHALL mostrar a crosstab como a grade que o engine monta (aproximação rotulada) e editar
grupos, medidas, totais e o conteúdo das células no painel.

#### Scenario: inserir da paleta
- **WHEN** o usuário escolhe "Tabela cruzada de $F{coleção}"
- **THEN** a crosstab entra com o primeiro campo texto na linha, o segundo na coluna, Sum do primeiro numérico e os totais no fim

#### Scenario: espaço da grade
- **WHEN** um grupo ou total entra pela paleta ou pelo painel
- **THEN** a largura do elemento nunca fica abaixo da grade de amostra, e a paleta usa a largura da coluna da página (a Library quebra as colunas que não cabem e recusa a grade sem espaço: "Not enough space to render the crosstab")

#### Scenario: células
- **WHEN** um total é ligado ou desligado, ou um grupo entra ou sai
- **THEN** as células de total acompanham, com `$V{medida_grupo_ALL}`; as que já existiam ficam como estão
