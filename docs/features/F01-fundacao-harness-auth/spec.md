# Spec — F01: Fundação, Harness, Autenticação & Seed

## Decisões técnicas

- **Orquestração Docker (`docker-compose.yml`):** três serviços sem `container_name` fixo (`postgres:16-alpine` com healthcheck `pg_isready`, `api` Node 22 + Fastify + TypeScript + `pg`, `web` React + Vite + TypeScript servido por Nginx na porta `${CATRACA_PORT:-3000}` com proxy reverso `/api/*` → `http://api:3001`).
- **Porta única (`http://localhost:3000`):** elimina CORS e permite cookie de sessão `HttpOnly; SameSite=Lax; Path=/` na mesma origem para `$WEB` e `$API`.
- **Migrations e Seed idempotentes:** migrations SQL versionadas em `api/src/db/migrations/` aplicadas via tabela `schema_migrations` na subida da API (e em testes), seguidas pelo seed idempotente (`ON CONFLICT (email) DO NOTHING`) que cria:
  - Organizador A (`usr_org_a`): `org-a@catraca.dev` / `OrgA@1234` (`role = 'organizer'`)
  - Organizador B (`usr_org_b`): `org-b@catraca.dev` / `OrgB@1234` (`role = 'organizer'`)
  - Participante (`usr_part_1`): `participante@catraca.dev` / `Part@1234` (`role = 'participant'`)
- **Senhas e sessão:** hash com `crypto.scrypt` + salt aleatório; sessões armazenadas em tabela `sessions` (`id`, `user_id`, `expires_at`) com cookie assinado/opaco `catraca_session`.
- **Guards e autenticação:**
  - `POST /api/auth/register`: cria exclusivamente `role = 'participant'` (`name`, `email`, `password >= 6 chars`), abre sessão e retorna `201`. Nunca permite cadastro de `organizer`.
  - `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
  - `requireParticipant`: `401` sem sessão, `403` se não for `participant`.
  - `requireOrganizer`: `401` sem sessão, `403` se não for `organizer` (base de `R13`).
  - `requirePartnerApiKey`: compara `X-Api-Key` via `crypto.timingSafeEqual` contra `PARTNER_API_KEY` (default `catraca-partner-dev-key-2026`); ausente ou inválida → `401 {"error":"unauthorized"}`.
- **Pool Postgres:** `pg.Pool({ max: 40, connectionTimeoutMillis: 15000 })` já dimensionado para suportar picos concorrentes de `F03`/`F05`.
- **Gates isolados (`scripts/gates.sh` + `docker-compose.gates.yml`):** sobe projeto Compose separado (`catraca-gates`) com Postgres efêmero e roda `tsc --noEmit`, ESLint e Vitest dentro do container, com `trap cleanup EXIT` garantindo limpeza sem tocar no banco principal.
- **Healthcheck:** `GET /api/health` verifica `SELECT 1` no Postgres e retorna `200 {"status":"ok","db":"ok"}`.
