# Tasks — retorno-de-subreport

- [x] 1.1 Pacote OpenSpec
- [x] 2.1 Core: `SubreportReturnValue` no modelo, parse (fim da recusa), serializer e validação + testes (`test/retornoDeSubreport.test.ts`)
- [x] 3.1 Designer: seção "Retornos do sub-relatório"; `definirRetornosDoSubreport` + testes (`test/retornoDeSubreport.test.tsx`)
- [x] 4.1 Engine: `RetornoDeSubreportTest` (o total de cada execução soma no principal, fill restrito com o filho pelo registro); G1 do harness verde
- [x] 4.2 IA: objeto `subreportReturnValue` e regra no catálogo; caso "total do sub-relatório volta ao principal"
- [x] 4.3 IA: avaliação ao vivo (`avaliacoes/comparar-modelos.sh`): google/gemini-3.8-flash 13/13 (100%), 190.973 tokens
