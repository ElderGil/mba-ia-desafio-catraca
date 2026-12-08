# Catraca — Guia de Entrada para Agentes

MVP de venda de ingressos para eventos pequenos (`api/` Fastify + TypeScript + `pg` + PostgreSQL 16; `web/` React + Vite + TypeScript servido por Nginx na porta `3000` com proxy `/api/*`). Gateway de pagamento roda em modo simulado por padrão.

## Comandos do harness

- Subir todo o produto (build, Postgres, migrations, seed idempotente, API, worker e front): `./scripts/up.sh` (ou `npm run up`)
- Derrubar tudo que a subida iniciou (containers e portas): `./scripts/down.sh` (ou `npm run down`)
- Rodar gates (typecheck, lint e testes automatizados em Postgres efêmero isolado): `./scripts/gates.sh` (ou `npm run gates`)

## Endereços e credenciais padrão (seed)

- Produto (`$WEB`) e API de parceiros (`$API`): `http://localhost:3000`
- Organizador A: `org-a@catraca.dev` / `OrgA@1234`
- Organizador B: `org-b@catraca.dev` / `OrgB@1234`
- Participante: `participante@catraca.dev` / `Part@1234`
- Chave de parceiro (`X-Api-Key`): `catraca-partner-dev-key-2026`

## Regras inegociáveis de arquitetura e processo

- **R07 (concorrência):** toda reserva de vaga usa `SELECT ... FOR UPDATE` na linha do evento em transação única no Postgres, contando `pending + confirmed` antes do `INSERT`. Nunca chamar o gateway dentro da transação.
- **R11 (cancelamento vs resposta tardia):** cancelamento trava o evento com `FOR UPDATE` e atualiza `confirmed -> refunded` e `pending -> cancelled` na mesma transação. O worker só aplica resultado do gateway com `UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'`.
- **R10 (ordem estrita do check-in):** 1) `Ingresso inválido para este evento` → 2) `Evento cancelado` → 3) `Ingresso não confirmado` → 4) `Ingresso já utilizado` → 5) `Entrada liberada`.
- **R13 (isolamento):** rotas de organizador exigem sessão de organizador e ownership (`event.organizer_id = req.user.id`); nunca vazar dados de evento de outro organizador.
- **API de parceiros:** ordem exata de erro: `401 unauthorized` → `422 invalid_request` → `404 event_not_available` → `409 sold_out` (e `404 ticket_not_found` na consulta).
- **Avaliação independente e imutabilidade:** quem implementou uma feature não a avalia. Todo relatório de avaliação (`eval-report-NN.md`) é gerado por agente com contexto separado e nunca é alterado após commitado (reavaliação gera arquivo novo).
- **Waves paralelas:** nunca usar `git rebase` após merge de outra branch da mesma wave; usar `git merge origin/main` e integrar via merge commit no PR.

## Mapa dos artefatos

- PRD (features, grafo, waves, R01–R13 e critérios cross-feature): `docs/prd.md`
- Estado do projeto (status e relatório mais recente por feature): `docs/prd_progress.json`
- Specs, planos, contratos e relatórios por feature:
  - `docs/features/F01-fundacao-harness-auth/`
  - `docs/features/F02-eventos-vitrine-gestao/`
  - `docs/features/F03-motor-vagas-compra-gateway/`
  - `docs/features/F04-checkout-vitrine-ingressos/`
  - `docs/features/F05-api-parceiros/`
  - `docs/features/F06-checkin-cancelamento-painel/`
- Scripts do harness e compose: `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh`, `docker-compose.yml`, `docker-compose.gates.yml`
- Visão geral, decisões e PRs da wave paralela: `README.md`
