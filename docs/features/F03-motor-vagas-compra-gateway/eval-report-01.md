# Relatório de Avaliação Independente — F03 (Rodada 01)

- **Feature:** `F03` — Motor de Vagas, Compra Assíncrona & Gateway Simulado
- **Data (UTC):** `2026-12-09T00:12:15Z`
- **Commit avaliado:** `db087934202dbf3d14bf4f9b6fead4dc45f0a5d6`
- **Árvore Git no início da avaliação:** limpa (`git status --short` vazio)
- **Ferramenta:** `Antigravity — subagente avaliador independente`
- **Modelo:** `Gemini (sessão isolada de avaliação)`
- **Veredito geral:** **APROVADO**

---

## Resumo por item do contrato

| Item | Descrição | Veredito |
|---|---|---|
| `C-F03-01` | Criação assíncrona (`< 500ms`) com `status = 'pending'`, `code` único de 8 chars, snapshot `price_cents`, job durável em `payment_jobs`, redução imediata em `availableSeats` (inclusive em `GET /api/events`) e rejeição de cartão fora de 16 dígitos antes de tocar `tickets` (`R05`, `R06`, `R09`) | **APROVADO** |
| `C-F03-02` | Rejeição de compra em evento `draft` (`EventNotAvailableError`), bloqueio `409` (`capacity_below_occupied`) em `PATCH /api/organizer/events/:id` com `FOR UPDATE` ao tentar reduzir `capacity` abaixo de `pending + confirmed`, e preservação de snapshot de preço ao alterar `priceCents` (`R02`, `R03`, `CF-02`) | **APROVADO** |
| `C-F03-03` | Concorrência sob 30 compras simultâneas em 2 rodadas independentes com lotação `5`: `SELECT ... FOR UPDATE` na linha do evento garantindo exatamente `5` aceitas e `25` `SoldOutError` em ambas as rodadas (`R07`) | **APROVADO** |
| `C-F03-04` | Calibração padrão do gateway simulado (`0001` aprova 2–5s, `0002`/outros recusam 2–5s, `0003` aprova 30–40s, `0004` recusa 30–40s), ausência de vazamento de overrides em `docker-compose.yml` e liberação de `+1` em `availableSeats` após `declined` (`R08`) | **APROVADO** |
| `C-F03-05` | Worker concorrente (`FOR UPDATE SKIP LOCKED` + `Promise.all`) com atualização condicional `WHERE id = $1 AND status = 'pending'` preservando ingressos já `cancelled` frente a resposta tardia `approved` e marcando job como `ignored` (`R06`, `R11`) | **APROVADO** |
| `C-F03-06` | `./scripts/gates.sh` encerrando com código `0` (3 suítes / 11 testes da API + typecheck/lint/build do Web) e zero contêineres `catraca-gates` residuais | **APROVADO** |

---

## Pré-verificação de Git e escopo do commit

**Comandos executados:**
```bash
git rev-parse HEAD && git status --short
git show --stat HEAD
grep -rn "GATEWAY_" . --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist
```

**Resultados observados:**
- `git rev-parse HEAD`: `db087934202dbf3d14bf4f9b6fead4dc45f0a5d6` (exatamente o commit alvo).
- `git status --short`: saída vazia (árvore limpa antes da avaliação).
- Arquivos alterados no commit `db087934202dbf3d14bf4f9b6fead4dc45f0a5d6`:
  - `api/src/app.ts`
  - `api/src/db/migrations/003_tickets_and_payment_jobs.sql`
  - `api/src/services/event-seats.ts`
  - `api/src/services/gateway-simulator.ts`
  - `api/src/services/payment-worker.ts`
  - `api/src/services/purchase-service.ts`
  - `api/test/purchase-engine.test.ts`
- Busca por `GATEWAY_*`: confirmou que `GATEWAY_FAST_DELAY_MS` e `GATEWAY_SLOW_DELAY_MS` existem apenas como leitura opcional em `api/src/config.ts:31-32` e definidos exclusivamente em `docker-compose.gates.yml:28-29`. Em `docker-compose.yml:23-28`, apenas `GATEWAY_MODE: simulated` está presente, garantindo que o ambiente padrão de execução/avaliação opere sempre com as janelas reais de `2–5s` e `30–40s`.

---

## Evidências detalhadas por item

### `C-F03-01` — Criação assíncrona com snapshot, código único e vaga ocupada (`R05`, `R06`, `R09`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `api/src/services/purchase-service.ts:113-118`: `createPurchase` valida `isValidEmail(buyerEmail)` e `isValidCardNumber(cardNumber)` (`/^\d{16}$/` em `api/src/services/gateway-simulator.ts:12-16`) **antes** de abrir conexão (`pool.connect()`) ou transação (`BEGIN`), lançando `InvalidPurchaseRequestError` sem tocar em `tickets` ou `payment_jobs`.
- `api/src/services/purchase-service.ts:74-106`: `insertTicketWithUniqueCode` gera ID `tkt_<12 hex>` e código de 8 caracteres sem ambiguidade (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789` em `api/src/lib/ids.ts:7-17`), protegido por `UNIQUE` na coluna `tickets.code` (`003_tickets_and_payment_jobs.sql:6`) e retry com `SAVEPOINT sp_insert_ticket` em caso de colisão (`23505`).
- `api/src/services/purchase-service.ts:144-158`: persiste `tickets` com `status = 'pending'` e `price_cents = event.price_cents` (snapshot imutável), cria registro durável em `payment_jobs` armazenando somente `card_last4` (nunca o PAN completo), `status = 'queued'`, `scheduled_outcome` e `due_at = NOW() + ($5::int * interval '1 millisecond')`, executando `COMMIT` imediatamente sem aguardar o gateway.
- `api/src/services/event-seats.ts:5-37`: `getOccupiedSeatsCount` e `getOccupiedSeatsMap` contabilizam `WHERE status IN ('pending', 'confirmed')`, alimentando diretamente `listPublicEvents` (`api/src/services/event-service.ts:170-183`) exposto em `GET /api/events` (`api/src/routes/events.ts:36-39`).

**Evidência de execução independente (sonda efêmera em contêiner `catraca-eval-f03` com Fastify `buildApp` + Postgres 16):**
- 4 cartões inválidos (`'123'`, `'400000000000000a'`, `'40000000000000019'`, `''`) lançaram `InvalidPurchaseRequestError` e mantiveram `COUNT(*) = 0` em `tickets`.
- `createPurchase` com configuração padrão `{}` e cartão lento `4000000000000003` (atraso agendado de `32265ms`) retornou em **`2.9ms`** (`< 500ms`) com `status = 'pending'`, `code = 'RKSDWKJD'` (8 chars) e `priceCents = 12500`, criando registro `queued` em `payment_jobs` com `card_last4 = '0003'`.
- `GET /api/events` imediatamente após `createPurchase` refletiu redução de `availableSeats` de **`4 -> 3`**.
```text
[C-F03-01] OK elapsedMs=2.9ms code=RKSDWKJD availableSeats=4->3 jobDelayMs=32265
```

---

### `C-F03-02` — Rejeição em rascunho, bloqueio de redução de lotação e snapshot de preço (`R02`, `R03`, `CF-02`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `api/src/services/purchase-service.ts:127-136`: trava a linha do evento com `FOR UPDATE` e rejeita eventos inexistentes ou com `status !== 'published'` realizando `ROLLBACK` e lançando `EventNotAvailableError`.
- `api/src/services/event-service.ts:228-272`: `updateOrganizerEvent` executa em transação com `SELECT * FROM events WHERE id = $1 FOR UPDATE`, consulta `getOccupiedSeatsCount(client, row.id)` (`pending + confirmed`) e, se `valid.capacity < occupiedSeats`, executa `ROLLBACK` e lança `EventConflictError('capacity_below_occupied', ...)`.
- `api/src/routes/events.ts:27-29, 79-99`: `PATCH /api/organizer/events/:eventId` mapeia `EventConflictError` para HTTP `409` com `{ error: 'capacity_below_occupied', message }`.
- Como `tickets.price_cents` é gravado na inserção (`purchase-service.ts:90-92, 148`) sem `UPDATE` posterior quando `events.price_cents` muda, alterações de preço afetam apenas compras subsequentes.

**Evidência de execução (suíte automatizada + sonda independente HTTP):**
- Na suíte `api/test/purchase-engine.test.ts` (`760ms`), passou integralmente a validação de rascunho, bloqueio `EventConflictError` (`2 -> 1`), aumento para `3` + preço `15000` e preservação de `t1.price_cents = 10000` frente a `t3.price_cents = 15000`.
- Na sonda independente via `app.inject` autenticado como `org-a@catraca.dev`:
  - `createPurchase` em rascunho → `EventNotAvailableError`.
  - Após publicar e ocupar 2 vagas (`pending`), `PATCH /api/organizer/events/:id` com `{ capacity: 1 }` retornou **HTTP `409`** (`capacity_below_occupied`).
  - `PATCH /api/organizer/events/:id` com `{ capacity: 3, priceCents: 15000 }` retornou **HTTP `200`** (`availableSeats = 1`).
  - 3ª compra gravou `price_cents = 15000`, mantendo os 2 ingressos anteriores em `10000`.
```text
[C-F03-02] OK draft=EventNotAvailableError patch(2->1)=HTTP 409 (capacity_below_occupied) patch(2->3,15000)=HTTP 200 snapshots=[10000,10000,15000]
```

---

### `C-F03-03` — Concorrência sob 30 compras simultâneas em lotação 5 (`R07`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `api/src/services/purchase-service.ts:127-142`: adquire bloqueio exclusivo de linha (`SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE`) antes de contar vagas ocupadas (`getOccupiedSeatsCount`) e inserir o novo ingresso, serializando todas as disputas concorrentes sobre o mesmo evento dentro do Postgres.
- `api/src/db/pool.ts:4-9`: pool configurado com `max: 40`, suportando folgadamente as 30 transações simultâneas sem starvation.

**Evidência de execução:**
- Em `./scripts/gates.sh` (`api/test/purchase-engine.test.ts:184-222`):
  ```text
  ✓ F03 — Motor de Vagas, Compra Assíncrona e Gateway Simulado > garante exatamente 5 aceitas e 25 sold_out em 2 rodadas de 30 compras simultâneas com lotação 5 (R07)  439ms
  ```
- Na sonda independente extra (2 rodadas × 30 `Promise.allSettled` contra eventos novos de lotação `5`):
  ```text
  [C-F03-03] Round 1 OK accepted=5 soldOut=25 dbCount=5 uniqueCodes=5
  [C-F03-03] Round 2 OK accepted=5 soldOut=25 dbCount=5 uniqueCodes=5
  ```
  Em ambas as rodadas, exatamente `5` compras foram aceitas (com 5 códigos únicos distintos e `COUNT(*) = 5` no Postgres), `25` falharam com `SoldOutError` e `0` erros inesperados ocorreram.

---

### `C-F03-04` — Gateway simulado e liberação de vaga em recusa (`R08`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `api/src/services/gateway-simulator.ts:22-65`:
  - Final `0001`: `approved`, atraso padrão `randomBetween(2700, 3300)` (dentro de `2000..5000ms`).
  - Final `0002`: `declined`, atraso padrão `randomBetween(2300, 3300)` (dentro de `2000..5000ms`).
  - Final `0003`: `approved`, atraso padrão `randomBetween(31500, 36500)` (dentro de `30000..40000ms`).
  - Final `0004`: `declined`, atraso padrão `randomBetween(31500, 36500)` (dentro de `30000..40000ms`).
  - Qualquer outro final: `declined`, atraso padrão `randomBetween(2300, 3300)` (dentro de `2000..5000ms`).
- `docker-compose.yml:23-28`: **não define** `GATEWAY_FAST_DELAY_MS` nem `GATEWAY_SLOW_DELAY_MS`, garantindo fidelidade total às faixas temporais no ambiente padrão.

**Evidência de execução (100 amostras por caso com configuração padrão `{}` + liberação de vaga via `GET /api/events`):**
```text
[C-F03-04] Calibration 0001: outcome=approved observed=[2716ms..3299ms] (spec [2000..5000])
[C-F03-04] Calibration 0002: outcome=declined observed=[2300ms..3293ms] (spec [2000..5000])
[C-F03-04] Calibration 0003: outcome=approved observed=[31500ms..36451ms] (spec [30000..40000])
[C-F03-04] Calibration 0004: outcome=declined observed=[31506ms..36393ms] (spec [30000..40000])
[C-F03-04] Calibration 9999: outcome=declined observed=[2300ms..3285ms] (spec [2000..5000])
[C-F03-04] Decline release OK status=declined availableSeats=0->1
```
Também validado na suíte `api/test/purchase-engine.test.ts:63-89, 159-163` (`t2` com final `0004` transita para `declined` e `getOccupiedSeatsCount` cai de `2` para `1`).

---

### `C-F03-05` — Proteção contra resposta tardia e durabilidade do worker (`R06`, `R11`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `api/src/services/payment-worker.ts:22-56`: na inicialização, `recoverStaleJobs()` reverte jobs eventualmente presos em `processing` com `finished_at IS NULL` para `queued`, assegurando recuperação após restart; o loop de polling roda a cada `200ms` em produção (`api/src/app.ts:23`) e é encerrado graciosamente no hook `onClose` (`api/src/app.ts:26-28`).
- `api/src/services/payment-worker.ts:76-113`: reclama lotes de até `50` jobs vencidos (`WHERE status = 'queued' AND due_at <= NOW() ORDER BY due_at ASC FOR UPDATE SKIP LOCKED LIMIT $1`) e marca-os como `processing` antes de liberar a transação de claim.
- `api/src/services/payment-worker.ts:118-136`: aplica o lote em paralelo com `Promise.all` executando atualização condicional estrita:
  ```sql
  UPDATE tickets
  SET status = $2, updated_at = NOW()
  WHERE id = $1 AND status = 'pending'
  ```
  Quando `rowCount === 0` (ex.: ingresso já `cancelled` ou `refunded`), o ticket não é sobrescrito e o job recebe `status = 'ignored'` com `finished_at = NOW()`.

**Evidência de execução:**
- Na suíte `./scripts/gates.sh` (`api/test/purchase-engine.test.ts:224-252`):
  ```text
  ✓ F03 — Motor de Vagas, Compra Assíncrona e Gateway Simulado > não sobrescreve ingresso já cancelado quando resposta tardia do gateway chega (R11)  1207ms
  ```
- Na sonda independente (ingresso criado com cartão `0003`, marcado como `cancelled` antes de `due_at`, aguardado `1100ms`):
  ```text
  [C-F03-05] Late response protection OK ticketStatus=cancelled jobStatus=ignored
  ```

---

### `C-F03-06` — Gates verdes e limpeza de ambiente

**Veredito:** **APROVADO**

**Comandos executados:**
```bash
./scripts/gates.sh
docker ps -a --format "table {{.Names}}\t{{.Status}}"
```

**Saída resumida observada:**
- Exit code de `./scripts/gates.sh`: **`0`** (duração total `14s`).
- API (`catraca-gates-api-gates`):
  - `npm run typecheck` (`tsc --noEmit`): passou sem erros.
  - `npm run lint` (`eslint src test`): passou sem violações.
  - `npm test` (`vitest run`): **`Test Files 3 passed (3)`**, **`Tests 11 passed (11)`** em `4.03s`:
    - `test/purchase-engine.test.ts`: **4 passed** (`2526ms`)
    - `test/events.test.ts`: **3 passed** (`306ms`)
    - `test/auth-and-health.test.ts`: **4 passed** (`392ms`)
- Web (`catraca-gates-web-gates`):
  - `npm run typecheck` (`tsc --noEmit`): passou sem erros.
  - `npm run lint` (`eslint src`): passou sem violações.
  - `npm run build` (`vite build`): `49 modules transformed`, `✓ built in 1.17s`.
- Mensagem final: `[gates] Todos os gates passaram (zero violações).`
- Verificação `docker ps -a`: **zero** contêineres `catraca-gates` ou `catraca-eval-f03` remanescentes.

---

## Rastreabilidade PRD → Contrato → Avaliação

| Critério no PRD | Regras / Fluxo | Itens do contrato | Evidência principal | Status |
|---|---|---|---|---|
| `CA-F03-01` | `R05`, `R06`, `R09` | `C-F03-01` | `purchase-service.ts` + `event-seats.ts` + sonda (`2.9ms`, `code` 8 chars, `availableSeats 4->3`, cartão inválido rejeitado com 0 rows) | **ATENDIDO** |
| `CA-F03-02` | `R07` | `C-F03-03` | `SELECT ... FOR UPDATE` em `purchase-service.ts:127-130` + 2×30 compras simultâneas (`5` aceitas / `25` `SoldOutError`) em Vitest e sonda independente | **ATENDIDO** |
| `CA-F03-03` | `R08` | `C-F03-04` | `gateway-simulator.ts` (100 amostras por final dentro de 2–5s / 30–40s), ausência de overrides em `docker-compose.yml` e recusa liberando `availableSeats 0->1` | **ATENDIDO** |
| `CA-F03-04` | `R03` | `C-F03-02` | `event-service.ts:231,255-262` (`FOR UPDATE` + `409 capacity_below_occupied`), `PATCH` HTTP validado e snapshot `price_cents` preservado (`10000` vs `15000`) | **ATENDIDO** |
| `CA-F03-05` | `R06`, `R11` | `C-F03-05` | `payment-worker.ts` (`FOR UPDATE SKIP LOCKED`, `Promise.all`, `WHERE id = $1 AND status = 'pending'`) mantendo `cancelled` e gravando job `ignored` | **ATENDIDO** |
| `CF-02` | `F03 -> F02` | `C-F03-01`, `C-F03-02`, `C-F03-06` | Integração `tickets` ↔ `event-seats.ts` ↔ `GET /api/events` / `PATCH /api/organizer/events/:id` + `./scripts/gates.sh` verde (11/11 testes) | **ATENDIDO** |

---

## Conclusão

Todos os seis itens verificáveis (`C-F03-01` a `C-F03-06`) e todos os critérios de aceite do PRD (`CA-F03-01` a `CA-F03-05` e `CF-02`) foram verificados de forma independente por inspeção de código, execução da suíte oficial `./scripts/gates.sh` e sonda de validação end-to-end contra Postgres 16 e Fastify. Não foram encontradas violações, regressões ou desvios. **Feature `F03` APROVADA.**
