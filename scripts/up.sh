#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT="${COMPOSE_PROJECT_NAME:-catraca}"
PORT="${CATRACA_PORT:-3000}"
PARTNER_KEY="${PARTNER_API_KEY:-catraca-partner-dev-key-2026}"

cd "$ROOT_DIR"

if ! docker info >/dev/null 2>&1; then
  echo "[up] Erro: Docker daemon não está acessível. Inicie o Docker e tente novamente." >&2
  exit 1
fi

echo "[up] Subindo Catraca (projeto=${PROJECT}, porta=${PORT})..."
CATRACA_PORT="$PORT" PARTNER_API_KEY="$PARTNER_KEY" \
  docker compose -p "$PROJECT" -f docker-compose.yml up -d --build --wait

echo "[up] Aguardando verificação final de saúde em http://localhost:${PORT}/api/health..."
for _ in $(seq 1 30); do
  if curl -sf "http://localhost:${PORT}/api/health" >/dev/null 2>&1; then
    echo ""
    echo "Catraca no ar:"
    echo "  Produto (\$WEB):     http://localhost:${PORT}"
    echo "  API parceiro (\$API): http://localhost:${PORT}"
    echo "  Chave parceiro:     ${PARTNER_KEY}"
    echo "  Organizador A:      org-a@catraca.dev / OrgA@1234"
    echo "  Organizador B:      org-b@catraca.dev / OrgB@1234"
    echo "  Participante seed:  participante@catraca.dev / Part@1234"
    echo ""
    exit 0
  fi
  sleep 1
done

echo "[up] Erro: aplicação não respondeu saudável em http://localhost:${PORT}/api/health." >&2
docker compose -p "$PROJECT" -f docker-compose.yml logs --tail=50 >&2 || true
exit 1
