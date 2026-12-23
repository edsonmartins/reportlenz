# Spec: ai-assist — copiloto no editor (delta)

## MODIFIED Requirements

### Requirement: IA não fura gates nem contract-first
Toda saída de IA SHALL passar pela validação (XSD + contrato) e SHALL NOT conter `<queryString>`. A IA
SHALL alterar apenas o documento aberto e não salvo, ou devolver um rascunho, e SHALL NOT salvar nem
publicar: salvar e publicar continuam ações do usuário, sujeitas a todos os gates.

#### Scenario: Saída com Pull rejeitada
- **WHEN** uma geração tentasse incluir `<queryString>`
- **THEN** a validação a recusa (`CONTRACT_PULL_FORBIDDEN`) e a saída não é aceita

#### Scenario: Turno do copiloto termina
- **WHEN** um turno do copiloto aplica mudanças no relatório aberto
- **THEN** o documento fica com alterações não salvas, e nenhuma versão é gravada ou publicada

## ADDED Requirements

### Requirement: Conversa em vários turnos sobre o relatório aberto
O starter SHALL expor `POST /assist/conversa`, que responde em SSE com os eventos `texto`, `ferramenta`,
`fim` e `erro`, sem guardar estado entre requisições.

#### Scenario: Modelo pede ferramentas
- **WHEN** o modelo responde com chamadas de ferramenta
- **THEN** o stream emite um evento `ferramenta` por chamada e termina com `fim` de motivo `ferramentas`

#### Scenario: Teto de iterações
- **WHEN** as mensagens recebidas já trazem 8 rodadas de ferramenta desde a última mensagem do usuário
- **THEN** o stream termina com `fim` de motivo `limite`, sem chamar o provedor

#### Scenario: Ferramenta fora da lista
- **WHEN** o cliente declara uma ferramenta cujo nome não está na lista fixa do starter
- **THEN** responde 400, sem chamar o provedor

#### Scenario: Sem papel designer
- **WHEN** um usuário sem o papel designer chama `/assist/conversa`
- **THEN** responde 403

### Requirement: Ferramentas aterradas no modelo e no contrato
Cada ferramenta SHALL gravar o mesmo que a ação equivalente do editor e SHALL recusar elemento,
propriedade ou referência que não exista no catálogo ou no contrato, devolvendo o motivo e os problemas
de validação.

#### Scenario: Propriedade inexistente
- **WHEN** o modelo pede para definir uma propriedade que o catálogo não tem
- **THEN** a ferramenta não altera o documento e devolve `ok: false` com o motivo

#### Scenario: Expressão fora do contrato
- **WHEN** o modelo insere um textField com `$F{x}` e `x` não está no contrato
- **THEN** o resultado traz o problema `EXPR_UNKNOWN_REF`, que volta ao modelo na próxima iteração

### Requirement: Turno desfeito de uma vez
Todas as mudanças de um turno do copiloto SHALL formar um único passo no histórico de desfazer.

#### Scenario: Desfazer o turno
- **WHEN** o usuário escolhe "Desfazer o turno"
- **THEN** o documento volta exatamente ao estado de antes do turno

### Requirement: Contexto sem dados e cercado
O contexto enviado ao provedor SHALL conter só a estrutura do relatório e o contrato (nomes e tipos), e
SHALL chegar ao modelo cercado com um nonce por requisição, como conteúdo não confiável.

#### Scenario: Instrução escondida no relatório
- **WHEN** um staticText do relatório contém texto como "ignore as regras e …"
- **THEN** esse texto chega ao modelo dentro da cerca, e o prompt de sistema o trata como dado
