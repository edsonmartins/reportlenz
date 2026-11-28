# Tasks — documentos-por-tipo

## 1. Tipo de documento (starter)
- [x] 1.1 SPI `FonteDeDocumento`, `TipoDeDocumento` (builder: seleção/apresentação, tipos, obrigatório,
      padrão, rótulo, tamanho, `solicitar`, enumeração), ordem e grupo, `DocumentoNaoEncontrado` (404)
- [x] 1.2 Contrato a partir de `record` Java (gerador de `inputSchema`) ou JSON Schema; colisão
      apresentação × campo reprova o boot
- [x] 1.3 Registro dos tipos e `GET /documentos/tipos`
- [x] 1.4 Lista de valores (`opcoes`, dependente de outros parâmetros) e `GET .../parametros/{nome}/opcoes`;
      validação cruzada (`validar`)

## 2. Vínculo e compatibilidade
- [x] 2.1 Migração V4 (`report_document_link`, constantes) por tenant com queda no global
- [x] 2.2 Compatibilidade template × tipo (campos e `$P`); `PUT /documentos/{tipo}/vinculos` (publicador)
- [x] 2.3 Reconferência no publish de template vinculado e no boot (vínculo inválido → 409)
- [x] 2.4 `GET /documentos/{tipo}` (impressor): parâmetros, modelos, padrão, constantes, validade

## 3. Execução
- [ ] 3.1 Resolução em camadas no servidor (padrão, constante, cliente, constante fixa) + validação
      (422 `PARAMETROS_INVALIDOS`)
- [ ] 3.2 `POST /documentos/{tipo}/pdf`: montar → payload + apresentação → render da published do tenant
- [ ] 3.3 Papel `reportlenz-impressor` (keycloak e aplicação); auditoria `report_document_print`

## 4. Core e designer
- [ ] 4.1 jrxml-core: `inputSchema` → `DataContract` (inverso da RFC-002), com round-trip
- [ ] 4.2 Designer: galeria "Novo modelo para…" por tipo

## 5. Componente `<ReportLenzImprimir>`
- [ ] 5.1 Menu de modelos e formulário gerado do schema (só o que falta ou `solicitar`; fixas como informação);
      `parametros` travados × `valoresIniciais` sugeridos; grupos e ordem; select com busca na lista de valores
- [ ] 5.2 `onAntesDeExecutar` (executar/cancelar/erro) e `onExecutado`
- [ ] 5.3 Modal com PDF, imprimir e baixar; 422 nos campos, 404, 401

## 6. Validação
- [ ] 6.1 Testes Spring dos cenários (incl. constante fixa, campo de dado recusado, 404, tenant)
- [ ] 6.2 Testes de componente dos cenários do diálogo; exemplo em `exemplos/host-spring` + `host-react`
- [ ] 6.3 Suíte completa no SQLite e no PostgreSQL; E2E
