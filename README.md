# Catraca: do brief ao produto em modo agente

Desafio do módulo Desenvolvimento em modo agente do MBA em Engenharia de Software com IA da Full Cycle. Construí o MVP do zero a partir do brief da fundadora, estruturando especificação conectada entre features (PRD com `Provides`/`Consumes`, grafo de dependências e critérios cross-feature), entrega em waves com paralelismo real via PRs e avaliação independente com relatórios imutáveis.

## Como rodar

### Pré-requisitos

- Linux ou macOS (no Windows, usar WSL)
- Docker com Compose v2
- Git
- Node.js LTS (opcional para aliases `npm run`; toda a execução e os gates rodam dentro de containers Docker)
- Nenhuma chave externa de pagamento (o gateway roda em modo simulado por padrão)

### Comandos

```bash
./scripts/up.sh     # sobe Postgres, aplica migrations, roda seed idempotente e coloca API, worker e front no ar
./scripts/gates.sh  # roda typecheck, lint e testes automatizados (25 testes em 6 suítes) em Postgres efêmero isolado
./scripts/down.sh   # encerra todos os containers e libera a porta do produto
```

Também há aliases equivalentes em `package.json`: `npm run up`, `npm run gates` e `npm run down`.

Depois de `./scripts/down.sh`, rodar `./scripts/up.sh` novamente sobe sem erro e mantém as credenciais da seed funcionando.

## Endereços

- **Produto (`$WEB`):** `http://localhost:3000`
- **API de parceiros (`$API`):** `http://localhost:3000`

A API fica atrás do proxy reverso `/api/*` do Nginx na mesma origem (`3000`), evitando CORS no navegador e mantendo o contrato exato `/api/partner/*` acessível diretamente em `$API`.

## Credenciais

Todas as contas abaixo são carregadas automaticamente pela seed idempotente na subida:

| Perfil | E-mail | Senha |
|---|---|---|
| Organizador A | `org-a@catraca.dev` | `OrgA@1234` |
| Organizador B | `org-b@catraca.dev` | `OrgB@1234` |
| Participante (seed) | `participante@catraca.dev` | `Part@1234` |

- **Chave da API de parceiros (`X-Api-Key`):** `catraca-partner-dev-key-2026`

## Mapa dos artefatos

- **PRD (features, grafo, waves, R01–R13, critérios cross-feature e fora de escopo):** [`docs/prd.md`](docs/prd.md)
- **Arquivo de estado do projeto:** [`docs/prd_progress.json`](docs/prd_progress.json)
- **Guia de entrada para agentes:** [`AGENTS.md`](AGENTS.md) (com [`CLAUDE.md`](CLAUDE.md) apontando para ele)
- **Harness e scripts:** [`scripts/up.sh`](scripts/up.sh), [`scripts/down.sh`](scripts/down.sh), [`scripts/gates.sh`](scripts/gates.sh), [`docker-compose.yml`](docker-compose.yml), [`docker-compose.gates.yml`](docker-compose.gates.yml)

### Features (spec, plano, contrato e relatório imutável)

| ID | Wave | Pasta da feature | Relatório mais recente |
|---|---|---|---|
| `F01` | 1 | [`docs/features/F01-fundacao-harness-auth/`](docs/features/F01-fundacao-harness-auth/) | [`eval-report-01.md`](docs/features/F01-fundacao-harness-auth/eval-report-01.md) |
| `F02` | 2 | [`docs/features/F02-eventos-vitrine-gestao/`](docs/features/F02-eventos-vitrine-gestao/) | [`eval-report-01.md`](docs/features/F02-eventos-vitrine-gestao/eval-report-01.md) |
| `F03` | 3 | [`docs/features/F03-motor-vagas-compra-gateway/`](docs/features/F03-motor-vagas-compra-gateway/) | [`eval-report-01.md`](docs/features/F03-motor-vagas-compra-gateway/eval-report-01.md) |
| `F04` | 4 (paralela) | [`docs/features/F04-checkout-vitrine-ingressos/`](docs/features/F04-checkout-vitrine-ingressos/) | [`eval-report-01.md`](docs/features/F04-checkout-vitrine-ingressos/eval-report-01.md) |
| `F05` | 4 (paralela) | [`docs/features/F05-api-parceiros/`](docs/features/F05-api-parceiros/) | [`eval-report-01.md`](docs/features/F05-api-parceiros/eval-report-01.md) |
| `F06` | 4 (paralela) | [`docs/features/F06-checkin-cancelamento-painel/`](docs/features/F06-checkin-cancelamento-painel/) | [`eval-report-01.md`](docs/features/F06-checkin-cancelamento-painel/eval-report-01.md) |

### PRs da wave paralela (Wave 4)

As três features da Wave 4 foram implementadas e avaliadas em paralelo em três `git worktree` separados (`feat/f04-checkout-vitrine`, `feat/f05-api-parceiros`, `feat/f06-checkin-cancelamento-painel`) e integradas à `main` por merge commit (resolvendo conflito em `api/src/app.ts` via `git merge origin/main`, sem `rebase`, preservando os SHAs avaliados e a imutabilidade dos relatórios):

- **PR #1 (`F04` — Checkout na Vitrine & Meus Ingressos):** https://github.com/ElderGil/mba-ia-desafio-catraca/pull/1 (`2026-12-09T00:21:43Z` → `00:34:52Z`)
- **PR #2 (`F05` — API de Parceiros):** https://github.com/ElderGil/mba-ia-desafio-catraca/pull/2 (`2026-12-09T00:22:21Z` → `00:37:16Z`)
- **PR #3 (`F06` — Check-in, Cancelamento & Painel):** https://github.com/ElderGil/mba-ia-desafio-catraca/pull/3 (`2026-12-09T00:25:32Z` → `00:38:27Z`)

## Decisões

### Stack e por quê

- **PostgreSQL 16 + Fastify 5 + `pg` (SQL explícito) + React/Vite/TypeScript atrás de Nginx (porta `3000`), tudo em Docker Compose.**
- Evitei SSR/Next.js de propósito: na regra **R13** (acesso direto à URL de gestão de evento de outro organizador), uma SPA pura consultando API protegida elimina qualquer risco de vazar dados em HTML/hydration ou cache de roteador.
- Evitei ORM pesado com `.save()`: usar `pg` com SQL explícito deixa o controle transacional cristalino tanto no lock de lotação (`SELECT ... FOR UPDATE`) quanto na transição condicional do gateway (`WHERE status = 'pending'`).
- IDs de evento e ingresso são strings prefixadas (`evt_...`, `tkt_...`) em colunas `TEXT`, evitando erro de cast UUID (`22P02` → `500`) quando a API de parceiros recebe IDs arbitrários como `tkt_inexistente`.
- Tudo roda em containers (inclusive `./scripts/gates.sh`, em projeto Compose efêmero `catraca-gates` com `tmpfs` e `trap EXIT`), então o clone limpo só precisa de Docker sem exigir `psql` nem instalação manual na máquina.

### Como R07 foi garantida sob concorrência

Toda compra — venha da vitrine ou da API de parceiros — passa pela mesma função `createPurchase` ([`api/src/services/purchase-service.ts`](api/src/services/purchase-service.ts)):

1. Valida e-mail e cartão de 16 dígitos antes de abrir conexão/transação.
2. Abre transação no Postgres e executa `SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE`, serializando disputas apenas na linha daquele evento (sem bloquear compras em eventos diferentes e sem gerar erro de serialização `40001`).
3. Confere `status = 'published'` e conta `pending + confirmed` dentro do mesmo lock; se `occupied >= capacity`, faz `ROLLBACK` e responde `409 {"error":"sold_out"}`.
4. Insere o ingresso (`status = 'pending'`, código único de 8 caracteres e snapshot `price_cents` vigente) e o job de pagamento em `payment_jobs`, faz `COMMIT` e responde `202` imediatamente.

O pool do Postgres sobe com `max: 40` e `connectionTimeoutMillis: 15000` para absorver rajadas sem timeout. No clone limpo, duas rodadas com `seq 30 | xargs -P 30` em eventos novos de lotação 5 (E4 e E5) resultaram em exatamente **`5×202` e `25×409`** em ambas, com os 5 ingressos confirmando em menos de 5 segundos.

### Como a resposta assíncrona do gateway foi implementada

- Em vez de `setTimeout` solto em memória, a compra grava um registro em `payment_jobs` com o desfecho simulado (`approved`/`declined`) e `due_at = NOW() + delayMs` (guardando só `card_last4`, nunca o número inteiro do cartão).
- No modo padrão (`docker-compose.yml`), a calibração respeita a tabela do brief: `0001` aprova em `2,7s–3,3s` (garante `pendente` visível logo após o redirecionamento para `/meus-ingressos` e `confirmado` em até 5s, inclusive para 5 compras em paralelo no Passo 15); `0002` e demais finais recusam em `2,3s–3,3s`; `0003` aprova e `0004` recusa em `31,5s–36,5s` (permanecem `pending` abaixo de 30s e concluem abaixo de 45s). O override rápido (`GATEWAY_FAST_DELAY_MS` / `GATEWAY_SLOW_DELAY_MS`) existe apenas em `docker-compose.gates.yml` para os testes automatizados.
- O [`PaymentWorker`](api/src/services/payment-worker.ts) busca lotes vencidos com `FOR UPDATE SKIP LOCKED LIMIT 50` e aplica todos os desfechos do lote em paralelo (`Promise.all`), sobrevivendo a reinício do container.
- Para a **R11**, o cancelamento (`cancelEvent`) trava a mesma linha de `events` com `FOR UPDATE`, marca o evento como `cancelled`, converte `confirmed -> refunded` e `pending -> cancelled` na mesma transação (`< 10ms`) e marca jobs em aberto como `ignored`. Mesmo que uma resposta tardia do gateway (`0003`) tente aplicar o resultado depois, o worker executa `UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'` — encontrando `0` linhas afetadas e preservando `cancelled` e `refunded`.

### Como a avaliação foi isolada do implementador

- Para cada feature (`F01` a `F06`), após o commit da implementação, foi lançado um subagente avaliador novo com contexto vazio (sem histórico da sessão que implementou) e proibido de alterar qualquer arquivo de código, teste ou script.
- O avaliador leu apenas o contrato e a spec da feature, subiu a aplicação em instância/porta isolada (`3000` nas waves sequenciais e `3104`/`3105`/`3106` em paralelo na Wave 4), executou cada item verificável ao vivo e rodou `./scripts/gates.sh` em projeto Docker isolado.
- Cada avaliação gerou um arquivo `eval-report-01.md` com data, SHA completo do commit avaliado, ferramenta, modelo, veredito por item e evidências reais, commitado uma única vez e protegido no `.prettierignore` para nunca ser alterado depois (`git log` confirma exatamente 1 commit para cada um dos 6 relatórios).

### Validação ponta a ponta na `main`

Após o merge dos 3 PRs da Wave 4, rodei os **18 passos completos do Fluxo do avaliador** contra um clone limpo da `main` (sem override de atraso do gateway), validando subida com um comando, seed idempotente, vitrine, compra pendente→confirmada em `3,5s`, recusa lenta (`0004`) após 45s liberando vaga, redução de lotação rejeitada, receita histórica (`R$ 350,00`), todas as 5 situações do check-in (`R10`), isolamento entre organizadores (`R13`), cancelamento irreversível resistindo ao cartão `0003` após 45s (`R11`), `5×202` + `25×409` em E4 e E5 (`R07`), contrato `401/422/404` da API de parceiros, `gates.sh` (6 suítes / 25 testes), `down.sh` + novo `up.sh` e imutabilidade dos 6 relatórios.
