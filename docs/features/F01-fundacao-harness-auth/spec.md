# Spec — F01: Fundação, Harness, Autenticação & Seed

## 1. Objetivo

Estabelecer a fundação executável e determinística do projeto Catraca: containers Docker (`postgres`, `api`, `web`), scripts de ciclo de vida (`up.sh`, `down.sh`, `gates.sh`), migrations SQL versionadas, seed idempotente, autenticação por sessão para participantes/organizadores, guards de autorização por papel e middleware de autenticação por `X-Api-Key`.

## 2. Decisões técnicas

- **Orquestração Docker:** `docker-compose.yml` sem `container_name` fixo, com projeto configurável via `COMPOSE_PROJECT_NAME` (padrão `catraca`) e porta configurável via `CATRACA_PORT` (padrão `3000`).
  - `postgres`: `postgres:16-alpine` com healthcheck `pg_isready`.
  - `api`: Node 22 LTS + Fastify 5 + TypeScript + `pg` (`Pool` com `max: 40`, `connectionTimeoutMillis: 15000`), roda migrations + seed idempotente no startup antes de aceitar tráfego na porta interna `3001`.
  - `web`: React 19 + Vite 6 + TypeScript compilado em build multi-stage e servido por `nginx:1.27-alpine` na porta `3000` com proxy reverso `/api/*` → `http://api:3001` e fallback SPA `try_files $uri /index.html`.
- **Origem única (`http://localhost:3000`):** `$WEB` e `$API` compartilham a mesma origem, permitindo cookie de sessão `HttpOnly; SameSite=Lax; Path=/` sem conflitos de CORS.
- **Autenticação e papéis:**
  - Tabela `users` (`id TEXT PRIMARY KEY`, `name TEXT NOT NULL`, `email TEXT NOT NULL UNIQUE`, `password_hash TEXT NOT NULL`, `role TEXT NOT NULL CHECK (role IN ('organizer', 'participant'))`, `created_at TIMESTAMPTZ`).
  - Senhas com `crypto.scryptSync` + salt aleatório e comparação com `crypto.timingSafeEqual`.
  - Sessões persistidas em tabela `sessions` (`token TEXT PRIMARY KEY`, `user_id TEXT REFERENCES users(id)`, `expires_at TIMESTAMPTZ`) entregues via cookie `catraca_session`.
  - Autocadastro (`POST /api/auth/register`) cria exclusivamente papel `participant`. Não existe endpoint de cadastro de organizador.
  - Guards: `requireAuth` (`401`), `requireOrganizer` (`401` sem sessão / `403` se `role !== 'organizer'`), `requireParticipant` (`401` / `403`), `requirePartnerApiKey` (`401 {"error":"unauthorized"}` via comparação constante contra `PARTNER_API_KEY`).
- **Seed idempotente (`ON CONFLICT (email) DO NOTHING`):**
  - Organizador A: `org-a@catraca.dev` / `OrgA@1234` (`usr_org_a`)
  - Organizador B: `org-b@catraca.dev` / `OrgB@1234` (`usr_org_b`)
  - Participante: `participante@catraca.dev` / `Part@1234` (`usr_part_1`)
  - Chave de parceiro padrão: `catraca-partner-dev-key-2026` (`PARTNER_API_KEY`).
- **Gates isolados (`scripts/gates.sh` + `docker-compose.gates.yml`):**
  - Executa `tsc --noEmit`, `eslint` e `vitest run` dentro de container Docker usando Postgres efêmero próprio (`COMPOSE_PROJECT_NAME=catraca-gates`), com `trap cleanup EXIT` garantindo limpeza sem tocar no ambiente principal.
