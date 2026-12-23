# Tasks — copiloto-no-editor (Jira: REP-23)

## 1. Decisão
- [x] 1.1 ADR-029, emenda à RFC-005 (§8) e esta change (REP-24). Pendente: aceite do usuário (ADR em Proposed)

## 2. Catálogo (REP-25)
- [ ] 2.1 Catálogo de elementos, propriedades, tipos, enums e bandas gerado do modelo do `jrxml-core`, com
      hash de versão e sem campos só de UI
- [ ] 2.2 Teste que quebra quando um `kind` ou propriedade do modelo fica fora do catálogo

## 3. Starter (REP-26)
- [ ] 3.1 `ClienteDeInferencia` com `tools` e `stream: true` (OpenAI-compatível); erro claro para modelo
      sem function calling
- [ ] 3.2 `POST /assist/conversa` (SSE: `texto`, `ferramenta`, `fim`, `erro`), lista fixa de nomes de
      ferramenta, teto de tamanho e de iterações, contagem de tokens
- [ ] 3.3 Cerca com nonce para o contexto e os resultados de ferramenta; prompt de sistema do copiloto
- [ ] 3.4 `LimiteDaIa` por turno do usuário; `IA_INDISPONIVEL` antes e depois do início do stream

## 4. Designer (REP-27, REP-28, REP-29, REP-30)
- [ ] 4.1 Ferramentas sobre `store/mutacoes.ts`, com recusa do desconhecido e resultado com problemas
- [ ] 4.2 Turno da IA como um passo de desfazer (agrupar mutações no histórico do store)
- [ ] 4.3 Resumo do relatório aberto para o contexto, com teto de tamanho
- [ ] 4.4 Painel de conversa (streaming, ações aplicadas, parar, Manter / Desfazer o turno, aviso de envio
      ao provedor), ligado por `recursos.assistente`, no lugar do `AssistenteDrawer`
- [ ] 4.5 Ações rápidas: corrigir erros do checker, sugerir propriedades (só campos vazios), explicar,
      gerar expressão

## 5. Testes e documentação (REP-31, REP-32)
- [ ] 5.1 Starter: loop com modelo falso (iterações, limite, cerca, chave ausente, nome de ferramenta fora da lista)
- [ ] 5.2 Designer: ferramentas (recusa, desfazer por turno) e painel
- [ ] 5.3 E2E Playwright com provedor de IA simulado
- [ ] 5.4 Evals ao vivo opcionais (`OPENROUTER_API_KEY`) sobre cenários do ADR-022, com comparação de modelos e limiar de aceite
- [ ] 5.5 README do designer e do starter, e `docs/CLAUDE.md`
