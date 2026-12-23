#!/usr/bin/env bash
# Compara modelos na avaliação ao vivo do copiloto (copiloto-no-editor/5.4).
#   OPENROUTER_API_KEY=... avaliacoes/comparar-modelos.sh google/gemini-3.8-flash deepseek/deepseek-v4.1-flash
# Para cada modelo: sobe o render-service (jar já construído) num diretório
# temporário, sem segurança e em portas próprias, roda a avaliação e derruba.
# A chave só passa por variável de ambiente; nunca é impressa.
set -euo pipefail
: "${OPENROUTER_API_KEY:?defina OPENROUTER_API_KEY (chave do provedor)}"
[ $# -gt 0 ] || { echo "uso: $0 <modelo> [<modelo>...]" >&2; exit 2; }
DESIGNER="$(cd "$(dirname "$0")/.." && pwd)"
JAR="$(ls "$DESIGNER"/../render-service/reportlenz-app/target/reportlenz-render-service-*.jar | head -1)"
PORTA="${COPILOTO_PORTA:-8187}"
SAIDAS="$(mktemp -d)"
falhas=0
for modelo in "$@"; do
  trabalho="$(mktemp -d)"
  ( cd "$trabalho" && REPORTLENZ_SEGURANCA_HABILITADA=false REPORTLENZ_LLM_MODEL="$modelo" SERVER_PORT="$PORTA" \
      REPORTLENZ_MANAGEMENT_PORT=$((PORTA + 11)) exec java -jar "$JAR" > servico.log 2>&1 ) &
  pid=$!
  for _ in $(seq 1 90); do curl -sf "http://localhost:$((PORTA + 11))/actuator/health" >/dev/null && break; sleep 2; done
  echo "== $modelo"
  saida="$SAIDAS/$(echo "$modelo" | tr '/:' '__').json"
  COPILOTO_SERVICO="http://localhost:$PORTA" COPILOTO_SAIDA="$saida" \
    npm --prefix "$DESIGNER" run --silent avaliar:copiloto || falhas=$((falhas + 1))
  kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true
  rm -rf "$trabalho"
done
echo "== resumo (resultados em $SAIDAS)"
for f in "$SAIDAS"/*.json; do
  node -e 'const r=require(process.argv[1]);console.log(`${r.modelo}: ${(r.taxa*100).toFixed(0)}% (limiar ${(r.limiar*100).toFixed(0)}%), ${r.tokens} tokens`)' "$f"
done
exit "$falhas"
