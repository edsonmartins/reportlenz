# ADR-034 — Textos do designer em português simples

- **Status:** Accepted (pedido do usuário em 2026-12-31)
- **Data:** 2026-12-31
- **Relacionado:** ADR-024 (rótulos da aba de preview), RFC-004 §7, RFC-006 §3, I-8 (preview honesto)

## Contexto

O designer embutido é usado por quem administra a empresa, e não por quem desenvolve. A tela falava a língua do
código: "Renderizar (Jasper)", "gates de governança (G1–G8)", "Contrato de dados · Push", "dialeto 7", `staticText`,
e tooltips com número de ADR e de RFC.

## Decisão

1. Texto que a pessoa lê sai em português simples, sem sigla de documento, nome de biblioteca nem `kind` do modelo.
2. Os rótulos do ADR-024 mudam; o comportamento, não:

| Antes | Agora |
|---|---|
| Preview (Jasper) | Prévia |
| Renderizar (Jasper) | Ver prévia |
| Renderizar novamente | Atualizar prévia |
| verdade do engine | como vai sair |
| Aproximação — a verdade é o render Jasper | Aproximação. O resultado de verdade está em Prévia |
| Contrato de dados · Push | Dados do relatório |
| Publicar — gates de governança (G1–G8) | Conferência antes de publicar |
| Publicar e gerar pacote | Publicar esta versão |
| Novo template | Novo modelo |

3. Os códigos G1 a G8 seguem no selo de cada conferência: são a referência do suporte. O título ao lado diz o que
   foi conferido.
4. A I-8 continua valendo: o canvas segue rotulado como aproximação, e a prévia, como o resultado.

## Consequências

- Nada muda na API pública do pacote, nos `data-testid`, nas conferências nem no JRXML.
- Teste de aplicação que localiza o botão pelo texto antigo precisa trocar o nome.
- As mensagens de erro que vêm do serviço e do parser ainda são técnicas; ficam fora desta decisão.
