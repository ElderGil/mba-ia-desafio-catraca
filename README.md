# Catraca: do brief ao produto em modo agente

Desafio do módulo Desenvolvimento em modo agente do MBA em Engenharia de Software com IA da Full Cycle.

O problema aqui não é o domínio de venda de ingressos — o difícil é não repetir a falha que derrubou a primeira tentativa descrita no brief: features que parecem prontas sozinhas, mas quebram quando se encontram (evento cancelado deixando entrar gente no check-in, estorno somando na receita, pico de vendas vendendo acima da lotação). Comecei do zero, só com o brief, amarrando o contrato entre features no PRD, subindo tudo em waves (com a Wave 4 rodando em paralelo por PRs) e passando cada feature por um avaliador separado de quem escreveu o código.

## Como rodar

### Pré-requisitos

- Linux ou macOS (no Windows, usar WSL)
- Docker com Compose v2
- Git
- Node.js LTS (opcional, só se quiser usar os aliases `npm run`; a aplicação e os gates rodam inteiros dentro de containers)
- Nenhuma chave de pagamento — o gateway roda no modo simulado por padrão

### Comandos

```bash
./scripts/up.sh     # sobe Postgres, roda migrations e seed idempotente, e deixa API, worker e front no ar
./scripts/gates.sh  # roda typecheck, lint e 25 testes automatizados (6 suítes) em Postgres efêmero isolado
./scripts/down.sh   # derruba os containers do projeto e libera a porta
```

Se preferir, o `package.json` da raiz expõe `npm run up`, `npm run gates` e `npm run down` apontando para os mesmos scripts.

Derrubar com `./scripts/down.sh` e subir de novo com `./scripts/up.sh` funciona sem erro e mantém as contas da seed funcionando (a seed usa `ON CONFLICT (email) DO NOTHING`).

## Endereços

- **Produto (`$WEB`):** `http://localhost:3000`
- **API de parceiros (`$API`):** `http://localhost:3000`

O front roda em Nginx na porta `3000` fazendo proxy de `/api/*` para a API interna (`api:3001`). Na prática, `$WEB` e `$API` ficam na mesma origem: sem dor de cabeça com CORS no navegador e com as rotas `/api/partner/*` respondendo direto em `http://localhost:3000`.

## Credenciais

Carregadas automaticamente na subida pela seed idempotente:

| Perfil | E-mail | Senha |
|---|---|---|
| Organizador A | `org-a@catraca.dev` | `OrgA@1234` |
| Organizador B | `org-b@catraca.dev` | `OrgB@1234` |
| Participante (seed) | `participante@catraca.dev` | `Part@1234` |

- **Chave da API de parceiros (`X-Api-Key`):** `catraca-partner-dev-key-2026`

## Mapa dos artefatos

- **PRD** (6 features, `Provides`/`Consumes`, grafo com 8 arestas, 4 waves, critérios cross-feature `CF-01` a `CF-08`, `R01`–`R13` e fora de escopo): [`docs/prd.md`](docs/prd.md)
- **Estado do projeto** (status e relatório mais recente de cada feature): [`docs/prd_progress.json`](docs/prd_progress.json)
- **Porta de entrada para agentes:** [`AGENTS.md`](AGENTS.md) (e [`CLAUDE.md`](CLAUDE.md) apontando para ele)
- **Harness e Compose:** [`scripts/up.sh`](scripts/up.sh), [`scripts/down.sh`](scripts/down.sh), [`scripts/gates.sh`](scripts/gates.sh), [`docker-compose.yml`](docker-compose.yml), [`docker-compose.gates.yml`](docker-compose.gates.yml)

### Pastas das features (spec, plano, contrato e relatório)

| Feature | Wave | Pasta | Relatório mais recente |
|---|---|---|---|
| `F01` — Fundação, Harness, Auth & Seed | 1 | [`docs/features/F01-fundacao-harness-auth/`](docs/features/F01-fundacao-harness-auth/) | [`eval-report-01.md`](docs/features/F01-fundacao-harness-auth/eval-report-01.md) |
| `F02` — Eventos, Vitrine & Gestão | 2 | [`docs/features/F02-eventos-vitrine-gestao/`](docs/features/F02-eventos-vitrine-gestao/) | [`eval-report-01.md`](docs/features/F02-eventos-vitrine-gestao/eval-report-01.md) |
| `F03` — Motor de Vagas, Compra & Gateway | 3 | [`docs/features/F03-motor-vagas-compra-gateway/`](docs/features/F03-motor-vagas-compra-gateway/) | [`eval-report-01.md`](docs/features/F03-motor-vagas-compra-gateway/eval-report-01.md) |
| `F04` — Checkout Vitrine & Meus Ingressos | 4 (paralela) | [`docs/features/F04-checkout-vitrine-ingressos/`](docs/features/F04-checkout-vitrine-ingressos/) | [`eval-report-01.md`](docs/features/F04-checkout-vitrine-ingressos/eval-report-01.md) |
| `F05` — API de Parceiros | 4 (paralela) | [`docs/features/F05-api-parceiros/`](docs/features/F05-api-parceiros/) | [`eval-report-01.md`](docs/features/F05-api-parceiros/eval-report-01.md) |
| `F06` — Check-in, Cancelamento & Painel | 4 (paralela) | [`docs/features/F06-checkin-cancelamento-painel/`](docs/features/F06-checkin-cancelamento-painel/) | [`eval-report-01.md`](docs/features/F06-checkin-cancelamento-painel/eval-report-01.md) |

### PRs da wave paralela (Wave 4)

As três features da Wave 4 saíram ao mesmo tempo em três `git worktree` distintos (`feat/f04-checkout-vitrine`, `feat/f05-api-parceiros` e `feat/f06-checkin-cancelamento-painel`), foram avaliadas em paralelo e entraram na `main` por merge commit. Os conflitos de registro de rota em `api/src/app.ts` foram resolvidos com `git merge origin/main` — sem `rebase`, para não reescrever data nem SHA dos commits já avaliados:

- **PR #1 (`F04` — Checkout na Vitrine & Meus Ingressos):** https://github.com/ElderGil/mba-ia-desafio-catraca/pull/1 (`2026-12-09T00:21:43Z` até `00:34:52Z`)
- **PR #2 (`F05` — API de Parceiros):** https://github.com/ElderGil/mba-ia-desafio-catraca/pull/2 (`2026-12-09T00:22:21Z` até `00:37:16Z`)
- **PR #3 (`F06` — Check-in, Cancelamento & Painel):** https://github.com/ElderGil/mba-ia-desafio-catraca/pull/3 (`2026-12-09T00:25:32Z` até `00:38:27Z`)

## Decisões

### Stack e por quê

- **PostgreSQL 16 + Fastify 5 + `pg` (SQL na mão) + React/Vite/TypeScript atrás de Nginx na porta `3000`**, tudo em Docker Compose.
- **SPA sem SSR (React + Vite em vez de Next.js):** para a **R13** (organizador B, participante ou visitante abrindo direto a URL de gestão de um evento do organizador A), não ter renderização no servidor nem cache de router tira da mesa o risco de vazar nome ou número do evento no HTML inicial. A página só pede dados à API depois de validar a sessão, e a API corta na raiz com `401`/`403` sem devolver nenhum campo do evento.
- **SQL explícito com `pg` em vez de ORM com `.save()`:** em **R07** e **R11**, o comportamento depende do lock exato no banco (`SELECT ... FOR UPDATE`) e de update condicional (`WHERE id = $1 AND status = 'pending'`). Com ORM, um `.save()` de objeto carregado em memória antes do cancelamento pode ressuscitar um ingresso já cancelado; em SQL direto isso não acontece.
- **IDs em `TEXT` prefixado (`evt_...`, `tkt_...`), não `UUID` cru no Postgres:** na API de parceiros, consultar `GET /api/partner/tickets/qualquer-coisa` precisa devolver `404 {"error":"ticket_not_found"}`, e não um `500` de erro `22P02` ao tentar converter texto em UUID.

### Como R07 foi garantida sob concorrência

Vitrine e API de parceiros passam pela mesma `createPurchase` em [`api/src/services/purchase-service.ts`](api/src/services/purchase-service.ts):

1. Valida e-mail e cartão de 16 dígitos (`/^\d{16}$/`) antes de abrir transação.
2. Abre transação no Postgres e trava só a linha do evento com `SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE`. Isso serializa disputas no mesmo evento sem travar eventos diferentes e sem o erro `40001` de `SERIALIZABLE` sem retry.
3. Confere `status = 'published'` e conta `pending + confirmed` sob o mesmo lock; se `occupied >= capacity`, faz `ROLLBACK` e responde `409 {"error":"sold_out"}`.
4. Grava o ingresso (`status = 'pending'`, código único de 8 caracteres e o `price_cents` vigente naquele instante) e o job na tabela `payment_jobs`, faz `COMMIT` e devolve `202` sem esperar o gateway.

O pool (`api/src/db/pool.ts`) usa `max: 40` e `connectionTimeoutMillis: 15000` (o padrão de `10` do `pg` gargala em rajada de 30 requests). No clone limpo da `main`, o comando do Passo 15 (`seq 30 | xargs -P 30 ...`) rodou em dois eventos novos de lotação 5 (`E4` e `E5`) e deu **`5 202` e `25 409`** nos dois, com os 5 confirmados em menos de 5 segundos.

### Como a resposta assíncrona do gateway foi implementada

- Em vez de `setTimeout` em memória, cada compra grava um registro em `payment_jobs` com o desfecho simulado, o `due_at` e só os 4 últimos dígitos (`card_last4`).
- No `docker-compose.yml` padrão (modo do avaliador), os atrasos seguem a tabela do brief com margem contra corrida:
  - `0001`: aprovado em `2,7s–3,3s` (dá tempo de cair em `/meus-ingressos` e enxergar `pendente`, e confirma dentro de 5s — inclusive com 5 compras ao mesmo tempo no Passo 15);
  - `0002` e outros finais: recusado em `2,3s–3,3s`;
  - `0003` (aprovado) e `0004` (recusado): `31,5s–36,5s` (ainda `pending` antes de 30s, resolvidos bem antes de 45s).
  - As variáveis `GATEWAY_FAST_DELAY_MS` e `GATEWAY_SLOW_DELAY_MS` só entram no `docker-compose.gates.yml` dos testes automatizados — nunca no ambiente padrão.
- O worker ([`api/src/services/payment-worker.ts`](api/src/services/payment-worker.ts)) pega até 50 jobs vencidos por vez com `FOR UPDATE SKIP LOCKED` e aplica todos em paralelo (`Promise.all`). Na inicialização, também devolve para `queued` qualquer job que tenha ficado preso em `processing` se o container cair no meio.
- Para a **R11**, `cancelEvent` ([`api/src/services/organizer-operations-service.ts`](api/src/services/organizer-operations-service.ts)) disputa o mesmo `FOR UPDATE` da linha do evento, marca o evento como `cancelled`, passa `confirmed -> refunded` e `pending -> cancelled` na mesma transação (`< 10ms`) e marca os jobs em aberto como `ignored`. Mesmo que uma resposta tardia do cartão `0003` passe pelo worker depois, o SQL faz `UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'` — zero linhas afetadas, status intacto.

### Como a avaliação foi isolada do implementador

- Depois do commit de cada feature (`F01` a `F06`), abri um subagente avaliador novo, com contexto vazio e sem histórico da sessão que escreveu o código, proibido de mexer em qualquer arquivo de produto, teste ou script.
- Cada avaliador leu só a spec e o contrato da sua feature, subiu o ambiente em porta e projeto Docker próprios (`3000` nas waves 1–3; `3104`, `3105` e `3106` em paralelo na Wave 4), executou os itens do contrato ao vivo, rodou `./scripts/gates.sh` e gravou o `eval-report-01.md` com data, SHA completo do commit avaliado, ferramenta, modelo e evidências.
- Cada relatório foi commitado uma única vez e protegido no `.prettierignore` para não sofrer edição acidental.

## O que fiz além do mínimo

- **Wave 4 com 3 features em paralelo (não só 2):** `F04`, `F05` e `F06` rodaram ao mesmo tempo em 3 worktrees, com 3 implementadores e depois 3 avaliadores rodando simultaneamente em stacks Docker isoladas (`3104`, `3105`, `3106`), gerando 3 PRs reais com sobreposição de timestamps comprovada em todos os pares.
- **Fila de pagamento persistida no Postgres:** `payment_jobs` + `FOR UPDATE SKIP LOCKED` + recuperação de jobs presos no startup, em vez de `setTimeout` volátil, guardando só `card_last4` (sem armazenar número completo de cartão no banco).
- **Gates rodando 100% em Docker efêmero isolado (`docker-compose.gates.yml`):** `./scripts/gates.sh` sobe um Postgres próprio em `tmpfs` sob o projeto `catraca-gates`, roda `tsc --noEmit`, ESLint, 25 testes de integração/concorrência e build do Vite, e limpa tudo no `trap EXIT` — sem exigir `npm install` ou `psql` na máquina e sem apagar os dados de quem já está com `./scripts/up.sh` rodando na porta `3000`.
- **Check-in atômico contra duplo envio simultâneo:** o check-in não faz "lê e depois grava"; ele usa `UPDATE tickets SET checked_in = TRUE ... WHERE id = $1 AND status = 'confirmed' AND checked_in = FALSE`, então mesmo dois cliques no mesmo milissegundo liberam só um e devolvem `Ingresso já utilizado` no outro.
- **Ordem estrita de erros da API de parceiros antes mesmo do JSON:** o plugin `/api/partner` aplica `X-Api-Key` no hook `onRequest` (antes do parse do corpo) e converte erro de JSON quebrado em `422 {"error":"invalid_request"}` via error handler escopado, evitando o `400` padrão do Fastify.
- **Sondas extras e validação completa dos 18 passos em clone limpo:** na avaliação independente, a `F03` teve amostragem de 100 chamadas por final de cartão na calibração padrão e uma rajada extra de 2×30; depois do último merge, rodei os **18 passos inteiros do Fluxo do avaliador** num clone limpo da `main` com as janelas reais de 45s (`0004` e `0003`), `E4` e `E5` com `xargs -P 30` (`5×202` + `25×409`), `gates.sh` (6 suítes / 25 testes), `down.sh` + novo `up.sh` e checagem de commit único nos 6 relatórios.

## Observação: revisão em par com o agent-revisor

Esta entrega passou também pela revisão em par que uso nos meus projetos com o [agent-revisor](https://github.com/ElderGil/agent-revisor): o Antigravity construiu, o Claude auditou o commit `9c4f40d` de forma independente (rodando os 18 passos em clone limpo, build `--no-cache`, `3×100` compras simultâneas com `5×202`, cancelamento sob rajada, `20×` check-in simultâneo com `1` liberado, restart da API preservando jobs `0003` e R13 por URL direta no navegador) e eu aprovei no portão.

- **Rodada 1 (`9c4f40d`):** aprovada sem bloqueadores, com ressalvas pontuais. Em seguida, apliquei os ajustes técnicos anotados nas ressalvas: versionamento de `api/package-lock.json` e `web/package-lock.json` (build Docker passando a usar `npm ci`), validação de limite `INT4` (`<= 2.147.483.647`) em `capacity` e `priceCents` retornando `422`, proteção contra corrida entre check-in e cancelamento simultâneo (`FOR KEY SHARE` + releitura de status em `performCheckin`), suporte a separador de milhar (`1.000,00`) em `parseBrlToCents` e limpeza do campo de código após cada validação de check-in.

