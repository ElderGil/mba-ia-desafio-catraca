#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GATES_PROJECT="${GATES_COMPOSE_PROJECT:-catraca-gates}"

cd "$ROOT_DIR"

if ! docker info >/dev/null 2>&1; then
  echo "[gates] Erro: Docker daemon não está acessível. Inicie o Docker e tente novamente." >&2
  exit 1
fi

cleanup() {
  docker compose -p "$GATES_PROJECT" -f docker-compose.gates.yml down -v --remove-orphans >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[gates] Construindo imagens de verificação (api-gates e web-gates)..."
docker compose -p "$GATES_PROJECT" -f docker-compose.gates.yml build api-gates web-gates

echo "[gates] Subindo Postgres efêmero isolado (${GATES_PROJECT})..."
docker compose -p "$GATES_PROJECT" -f docker-compose.gates.yml up -d --wait postgres-gates

echo "[gates] Rodando typecheck, lint e testes automatizados da API..."
docker compose -p "$GATES_PROJECT" -f docker-compose.gates.yml run --rm --no-deps \
  -e DATABASE_URL=postgres://catraca:catraca@postgres-gates:5432/catraca_test \
  api-gates sh -c "npm run typecheck && npm run lint && npm test"

echo "[gates] Rodando typecheck, lint e build do Web..."
docker compose -p "$GATES_PROJECT" -f docker-compose.gates.yml run --rm --no-deps \
  web-gates sh -c "npm run typecheck && npm run lint && npm run build"

echo "[gates] Todos os gates passaram (zero violações)."
