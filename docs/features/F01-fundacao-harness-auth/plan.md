# Plano — F01: Fundação, Harness, Autenticação & Seed

1. Criar `package.json` na raiz com aliases `up`, `down` e `gates` delegando para `scripts/up.sh`, `scripts/down.sh` e `scripts/gates.sh`.
2. Configurar `api/` (Fastify 5, TypeScript, `pg`, Vitest, ESLint 9) com `Dockerfile`, `tsconfig.json`, `eslint.config.mjs`, pool Postgres (`max: 40`), runner de migrations SQL (`001_users_sessions.sql`) e seed idempotente (`api/src/db/seed.ts`).
3. Implementar autenticação de sessão (`api/src/routes/auth.ts`, `api/src/services/auth-service.ts`), middlewares de papel (`requireAuth`, `requireOrganizer`, `requireParticipant`) e middleware `requirePartnerApiKey` (`api/src/middleware/auth.ts`), além de `GET /api/health` e rota protegida de verificação `/api/organizer/ping`.
4. Configurar `web/` (React 19 + Vite + React Router + TypeScript + ESLint 9 + `Dockerfile` multi-stage + `nginx.conf` com proxy `/api/*`) com layout base, telas de Login, Cadastro de Participante, botão Sair e indicador do usuário logado.
5. Criar `docker-compose.yml`, `docker-compose.gates.yml` e scripts executáveis `scripts/up.sh`, `scripts/down.sh` e `scripts/gates.sh`.
6. Escrever testes automatizados em `api/test/auth-and-health.test.ts` cobrindo registro, login, logout, bloqueio de papel (`R13`), seed idempotente e `X-Api-Key` (`401 unauthorized`).
7. Executar `./scripts/up.sh`, `./scripts/gates.sh`, `./scripts/down.sh` e novamente `./scripts/up.sh`, deixando o commit pronto para o avaliador independente.
