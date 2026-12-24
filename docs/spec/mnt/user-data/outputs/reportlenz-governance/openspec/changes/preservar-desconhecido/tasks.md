# Tasks — preservar-desconhecido

- [x] 1.1 ADR-031 (Accepted) + pacote OpenSpec
- [x] 2.1 Core: `Preservado`/`NoXml` no modelo; parse guarda e serializer devolve, nó a nó; catálogo da IA sem as chaves
- [x] 2.2 Core: `validateContract` sobre as expressões guardadas; testes de round-trip com fixture do Studio (`test/preservado.test.ts`)
- [x] 3.1 Designer: aviso "Preservado do JRXML" no elemento e na página; colar sem `uuid`; copiloto recusa o guardado (`test/preservado.test.tsx`)
- [x] 4.1 Harness e render-service: `emit:fixtures` grava `fixtures-studio/`; G1 no CI; `PreservadoDoStudioTest` compara os designs na Library
