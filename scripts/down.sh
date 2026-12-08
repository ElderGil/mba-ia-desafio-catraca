#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT="${COMPOSE_PROJECT_NAME:-catraca}"

cd "$ROOT_DIR"

echo "[down] Derrubando Catraca (projeto=${PROJECT})..."
docker compose -p "$PROJECT" -f docker-compose.yml down --remove-orphans
echo "[down] Containers e rede encerrados."
