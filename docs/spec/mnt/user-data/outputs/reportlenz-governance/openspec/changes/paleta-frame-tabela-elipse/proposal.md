# Change: paleta-frame-tabela-elipse

## Why
Frame, tabela e elipse já existem no modelo, no canvas e no painel, mas a paleta "+ Inserir" não os
oferece: hoje só entram por template ou bloco. REP-16 (épico REP-2).

## What Changes
- **Paleta:** "Elipse" e "Frame (contêiner)" nos básicos.
- **Tabela:** a seção "Tabela (campo-coleção do contrato)" lista um item por campo collection.
  - Uma tabela de `$F{itens}` nasce com uma coluna por campo do item: cabeçalho com o nome e `$F{...}`
    no detail, com pattern para decimal e data (a mesma coluna do "adicionar coluna" do editor de tabela,
    agora em `colunaDoCampo`).
  - Uma coleção sem campos de item aparece desligada, com o motivo.
  - Sem campo collection, a seção diz o que falta.

## Impact
- Affected specs: `designer` (ADDED: inserir frame, tabela e elipse)
- Affected code: `jrxml-designer-react` (palette, designer, store).
- Jira: REP-16 (épico REP-2). Sem mudança no core, no catálogo nem nas ferramentas do copiloto; a
  avaliação ao vivo não se aplica.
