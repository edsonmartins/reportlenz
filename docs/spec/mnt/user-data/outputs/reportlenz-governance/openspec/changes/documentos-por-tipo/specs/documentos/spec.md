# Spec: documentos (capability) — tipos de documento, vínculo a modelos e parâmetros

## ADDED Requirements

### Requirement: Tipo de documento registrado pela aplicação
O starter SHALL expor como tipos de documento os beans `FonteDeDocumento` da aplicação, cada um com
código, contrato dos dados e parâmetros de seleção e de apresentação.

#### Scenario: Tipos listados para o designer
- **WHEN** o designer pede `GET /documentos/tipos`
- **THEN** recebe cada tipo com o `inputSchema` do contrato e a definição dos parâmetros

#### Scenario: Parâmetro de apresentação colidindo com campo
- **WHEN** um tipo declara um parâmetro de apresentação com o nome de um campo do contrato
- **THEN** a aplicação não sobe, e a mensagem diz o tipo e o nome

### Requirement: Dados montados pelo backend
A execução SHALL obter os dados só de `FonteDeDocumento.montar(...)`, com os parâmetros de seleção; dados
vindos do cliente SHALL NOT chegar ao template.

#### Scenario: Campo de dado enviado pelo cliente
- **WHEN** o corpo da execução traz em `parametros` um nome que é campo do contrato (ex.: `total`)
- **THEN** responde 422 `PARAMETROS_INVALIDOS`, e o template não renderiza

#### Scenario: Registro fora do alcance do usuário
- **WHEN** a fonte lança `DocumentoNaoEncontrado`
- **THEN** responde 404, igual para "não existe" e "não pode ver"

### Requirement: Vínculo compatível
Vincular um modelo a um tipo SHALL exigir compatibilidade: campos do template contidos no contrato, com o
mesmo tipo JSON, e `$P` do template contidos nos parâmetros de apresentação.

#### Scenario: Modelo incompatível
- **WHEN** o publicador vincula um template que usa um campo ausente do contrato
- **THEN** responde 422 com a lista dos campos

#### Scenario: Contrato mudou depois do vínculo
- **WHEN** a aplicação sobe com um tipo cujo contrato não comporta mais um modelo vinculado
- **THEN** o boot continua, o log lista o problema, e executar esse modelo responde 409 `VINCULO_INCOMPATIVEL`

#### Scenario: Vínculo do tenant sobre o global
- **WHEN** o tenant define vínculos próprios para um tipo que tem vínculos globais
- **THEN** valem só os do tenant; sem os dele, valem os globais

### Requirement: Resolução de parâmetros em camadas
O valor de cada parâmetro SHALL ser resolvido na ordem padrão do tipo, constante não fixa, tela, usuário,
`onAntesDeExecutar` e constante fixa, e o servidor SHALL validar o resultado contra o schema do tipo.

#### Scenario: Constante fixa
- **WHEN** o vínculo fixa `mostrarPrecos=false` e a tela envia `mostrarPrecos=true`
- **THEN** o documento sai sem preços

#### Scenario: Obrigatório ausente
- **WHEN** a execução chega sem um parâmetro obrigatório
- **THEN** responde 422 `PARAMETROS_INVALIDOS` com o nome do parâmetro

#### Scenario: Parâmetro de seleção não vai ao template
- **WHEN** o tipo recebe `id` como seleção
- **THEN** `montar` recebe o `id` e o template não recebe `$P{id}`

### Requirement: N parâmetros, parte conhecida, parte informada
Um tipo SHALL aceitar qualquer número de parâmetros. A tela SHALL poder passá-los travados (`parametros`)
ou sugeridos (`valoresIniciais`); o tipo SHALL poder declarar ordem, grupo, lista de valores e validação
cruzada.

#### Scenario: Travado não é editável
- **WHEN** a tela passa `parametros={{ id }}` e `valoresIniciais={{ inicio, fim }}`
- **THEN** o diálogo não mostra `id` e mostra `inicio` e `fim` preenchidos e editáveis

#### Scenario: Lista de valores dependente
- **WHEN** o usuário escolhe o estabelecimento e abre o campo vendedor
- **THEN** as opções vêm de `GET /documentos/{tipo}/parametros/vendedorId/opcoes` com o estabelecimento
  informado, respeitando permissão e tenant

#### Scenario: Valor fora da lista
- **WHEN** a execução chega com um `vendedorId` que a lista de valores não ofereceria
- **THEN** responde 422 `PARAMETROS_INVALIDOS`

#### Scenario: Validação cruzada
- **WHEN** `inicio` é posterior a `fim`
- **THEN** responde 422 com a violação nos dois parâmetros, e o diálogo a mostra junto aos campos

#### Scenario: Formulário em grupos
- **WHEN** o tipo declara os grupos "Período" e "Opções"
- **THEN** o diálogo mostra os campos agrupados, na ordem declarada

### Requirement: Componente de impressão
`<ReportLenzImprimir>` SHALL oferecer os modelos vinculados, perguntar o que falta ou o que está marcado
como `solicitar`, chamar `onAntesDeExecutar` antes de pedir ao servidor e mostrar o PDF com imprimir e
baixar.

#### Scenario: Formulário só com o que falta
- **WHEN** a tela passa `id` e o tipo tem `observacao` (solicitar) e `mostrarPrecos` (com padrão)
- **THEN** o diálogo pergunta só `observacao`

#### Scenario: Constante fixa no diálogo
- **WHEN** o modelo tem uma constante fixa
- **THEN** o diálogo a mostra como informação, sem campo editável

#### Scenario: Cancelamento no onAntesDeExecutar
- **WHEN** `onAntesDeExecutar` devolve `ctx.cancelar('motivo')`
- **THEN** nenhuma requisição de execução é feita e o motivo aparece

#### Scenario: Alteração no onAntesDeExecutar
- **WHEN** `onAntesDeExecutar` devolve `ctx.executar({...ctx.parametros, viaCliente: true})`
- **THEN** a execução vai com `viaCliente=true`

#### Scenario: Violação do servidor
- **WHEN** o servidor responde 422
- **THEN** as violações aparecem junto aos campos do formulário

### Requirement: Novo modelo a partir do tipo
O designer SHALL criar um template em branco com o contrato de um tipo: campos do `inputSchema` e `$P`
dos parâmetros de apresentação.

#### Scenario: Modelo nasce compatível
- **WHEN** um modelo criado por "Novo modelo para…" é publicado e vinculado ao tipo, sem edição do contrato
- **THEN** o vínculo é aceito

### Requirement: Auditoria de execução
Cada execução SHALL ser auditada com tenant, tipo, modelo e versão, ator do token e parâmetros de seleção;
valores de apresentação SHALL NOT ser gravados.

#### Scenario: Observação digitada
- **WHEN** o usuário imprime com uma observação digitada
- **THEN** a auditoria guarda o nome `observacao` e não o texto
