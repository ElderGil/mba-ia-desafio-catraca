# Plano — F01: Fundação, Harness, Autenticação & Seed

1. **Estrutura de projetos e Docker:** criar `package.json` raiz, `api/` (Fastify + TS + `pg` + ESLint + Vitest + `Dockerfile`), `web/` (React + Vite + TS + Nginx + ESLint + `Dockerfile`), `docker-compose.yml` e `docker-compose.gates.yml`.
2. **Migrations e Seed:** implementar `api/src/db/pool.ts`, `api/src/db/migrate.ts` com `001_init_auth.sql` (`users`, `sessions`, `schema_migrations`) e `api/src/db/seed.ts` idempotente executado automaticamente no startup da API.
3. **Autenticação e Middlewares:** implementar `api/src/lib/password.ts`, `api/src/middleware/auth.ts` (`requireAuth`, `requireOrganizer`, `requireParticipant`, `requirePartnerApiKey`) e `api/src/routes/auth.ts` (`/api/health`, `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`, além de rota de verificação `/api/organizer/ping` e `/api/partner/ping` temporárias ou testes de middleware).
4. **Shell Web (Auth UI):** implementar cliente HTTP, contexto de autenticação e páginas `/login`, `/cadastro` e navegação por perfil (visitante, participante, organizador) bloqueando acesso indevido à rota `/organizer`.
5. **Scripts do harness:** implementar `scripts/up.sh`, `scripts/down.sh` e `scripts/gates.sh` executáveis (`chmod +x`), validando clone limpo, reinício idempotente e limpeza completa de containers/portas.
6. **Testes automatizados:** criar testes de integração em `api/test/f01-auth.test.ts` cobrindo saúde, seed idempotente, registro/login/logout, bloqueio de área de organizador (R13) e `X-Api-Key`.
