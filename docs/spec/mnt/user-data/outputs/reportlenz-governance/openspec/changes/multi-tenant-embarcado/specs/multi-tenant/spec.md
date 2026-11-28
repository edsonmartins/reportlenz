# Spec: multi-tenant (capability) — registro e batch por tenant no starter embarcado

## ADDED Requirements

### Requirement: Tenant fornecido pela aplicação
O starter SHALL obter o tenant de um bean `ProvedorDeTenant` da aplicação; sem o bean, SHALL usar o
escopo global `""`.

#### Scenario: Sem provedor
- **WHEN** a aplicação não registra `ProvedorDeTenant`
- **THEN** todo template e todo job ficam no escopo global, como antes do ADR-027

#### Scenario: Requisição sem tenant
- **WHEN** o provedor lança `TenantAusente`
- **THEN** o endpoint responde 400 `TENANT_AUSENTE`

### Requirement: Templates isolados por tenant com modelos globais
O registro SHALL isolar templates por tenant e SHALL expor ao tenant, só para leitura, os templates do
escopo global que ele não tem.

#### Scenario: Modelo global visto pelo tenant
- **WHEN** um tenant lista um codename que só existe no escopo global
- **THEN** recebe as versões globais com `global: true`
- **AND** publicar ou deprecar uma delas responde 403 `TEMPLATE_DE_OUTRO_ESCOPO`

#### Scenario: Personalização
- **WHEN** o tenant salva um codename que só existe no global
- **THEN** nasce a versão 1 do template do tenant, que encobre o global para ele e só para ele

#### Scenario: Template de outro tenant
- **WHEN** um tenant consulta um codename que só existe em outro tenant
- **THEN** responde 404 e o codename continua livre para ele

#### Scenario: Published com personalização em andamento
- **WHEN** o tenant tem só um draft do codename e o global tem uma published
- **THEN** batch e subreport usam a published global

### Requirement: Lotes isolados por tenant
O batch SHALL gravar o tenant do lote, SHALL tratar a `idempotencyKey` como única por tenant e SHALL
processar o lote no tenant que o submeteu.

#### Scenario: Mesma chave em tenants diferentes
- **WHEN** dois tenants submetem a mesma `idempotencyKey`
- **THEN** são criados dois jobs; o reenvio no mesmo tenant devolve o mesmo job

#### Scenario: Job de outro tenant
- **WHEN** um tenant consulta o job de outro
- **THEN** responde 404

### Requirement: Subreport resolvido no tenant do render
A resolução `repo:<codename>` SHALL usar o tenant de quem pediu o render, em qualquer profundidade de
subreport e também no worker do batch.

#### Scenario: Subreport aninhado
- **WHEN** um mestre referencia um subreport global que referencia uma folha que o tenant personalizou
- **THEN** o render do tenant usa a folha dele, e o de outro tenant usa a global

#### Scenario: Motor chamado pela aplicação
- **WHEN** a aplicação chama `MotorReportLenz.renderizarPdf` no thread de uma requisição do tenant
- **THEN** os subreports resolvem no tenant da requisição

### Requirement: Cabeçalhos da aplicação no componente
O componente React SHALL enviar em cada chamada os cabeçalhos de `getHeaders`, sem substituir
`Authorization` nem os cabeçalhos do próprio componente.

#### Scenario: Tenant no cabeçalho
- **WHEN** `getHeaders` devolve `{ 'X-TENANT-ID': t }`
- **THEN** toda chamada leva o `X-TENANT-ID` atual
