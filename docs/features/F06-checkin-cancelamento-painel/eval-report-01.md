# Relatório de Avaliação Independente — F06 (Rodada 01)

- **Feature:** `F06` — Check-in, Cancelamento Irreversível & Painel do Organizador
- **Data (UTC):** `2026-12-09T00:32:43Z`
- **Commit avaliado:** `dde54c80a421e8b7740d12d7f2f75c658ca37e58`
- **Branch:** `feat/f06-checkin-cancelamento-painel`
- **Árvore Git no início da avaliação:** limpa (`git status --short` vazio)
- **Ferramenta:** `Antigravity — subagente avaliador independente`
- **Modelo:** `Gemini (sessão isolada de avaliação)`
- **Veredito geral:** **APROVADO**

---

## Resumo por item do contrato

| Item | Descrição | Veredito |
|---|---|---|
| `C-F06-01` | Ordem estrita de 5 situações no check-in (`POST /api/organizer/events/:id/checkin` e `EventCheckinPanel.tsx`): `Ingresso inválido para este evento` → `Evento cancelado` → `Ingresso não confirmado` → `Entrada liberada` (`checkedIn = true`, `status = 'confirmed'`) → `Ingresso já utilizado`, incluindo proteção contra duplo check-in concorrente (`R10`, `CF-08`) | **APROVADO** |
| `C-F06-02` | Cancelamento irreversível (`POST /api/organizer/events/:id/cancel` e `EventCancelPanel.tsx`): remoção da vitrine (`GET /api/events`), recusa de novas compras (`EventNotAvailableError`), bloqueio `409` em `PATCH` e `/publish` (e bloqueio de edição na UI), transição em `< 10s` (`confirmed -> refunded`, `pending -> cancelled`, `payment_jobs -> ignored`) e resistência à resposta tardia do cartão `0003` (`R11`, `CF-07`, `CF-08`) | **APROVADO** |
| `C-F06-03` | Painel consolidado e receita histórica (`GET /api/organizer/events/:id/dashboard` e `EventDashboardPanel.tsx`): agregação vitrine + API com 2 compras a `R$ 100,00` + 1 compra a `R$ 150,00` e 1 check-in exibindo `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 1`, `Vagas disponíveis: 0`, `Receita: R$ 350,00`, `Estornados: 0`; e cenário pós-cancelamento exibindo `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00`, `Estornados: 1` (`R05`, `R12`, `CF-08`) | **APROVADO** |
| `C-F06-04` | Isolamento de acesso (`R13`, `CF-07`): Organizador B (`403 forbidden`), Participante (`403 forbidden`) e Visitante (`401 unauthorized`) bloqueados sem vazamento de dados nas 3 rotas (`/dashboard`, `/checkin`, `/cancel`), além de `404 event_not_found` para evento inexistente | **APROVADO** |
| `C-F06-05` | Gates verdes: `GATES_COMPOSE_PROJECT=catraca-gates-eval-f06 ./scripts/gates.sh` encerrou com código `0` (4 suítes / 15 testes da API incluindo `organizer-operations.test.ts` + typecheck/lint/build do Web) e zero contêineres residuais | **APROVADO** |

---

## Pré-verificação de Git e escopo do commit

**Comandos executados:**
```bash
git -C /private/tmp/catraca-wave4/f06 rev-parse HEAD
git -C /private/tmp/catraca-wave4/f06 branch --show-current
git -C /private/tmp/catraca-wave4/f06 status --short
git -C /private/tmp/catraca-wave4/f06 show --stat dde54c80a421e8b7740d12d7f2f75c658ca37e58
```

**Resultados observados:**
- `HEAD`: `dde54c80a421e8b7740d12d7f2f75c658ca37e58` (corresponde ao SHA esperado).
- Branch: `feat/f06-checkin-cancelamento-painel`.
- `git status --short`: saída vazia (worktree limpo antes do início da avaliação).
- Escopo do commit (`8 files changed, 1345 insertions(+)`):
  - `api/src/app.ts`
  - `api/src/routes/organizer-operations.ts`
  - `api/src/services/organizer-operations-service.ts`
  - `api/test/organizer-operations.test.ts`
  - `web/src/components/EventCancelPanel.tsx`
  - `web/src/components/EventCheckinPanel.tsx`
  - `web/src/components/EventDashboardPanel.tsx`
  - `web/src/pages/OrganizerEventManagePage.tsx`

---

## Ambiente ao vivo utilizado na avaliação

- Stack iniciada de forma isolada via:
  ```bash
  COMPOSE_PROJECT_NAME=catraca-f06 CATRACA_PORT=3106 ./scripts/up.sh
  ```
- Verificação de saúde ao vivo: `GET http://localhost:3106/api/health` → `200 {"status":"ok","db":"ok"}`.
- Verificação do bundle SPA servido em `http://localhost:3106/` (`/assets/index-DsvdPcAe.js`): confirmou presença em produção de todos os rótulos e avisos de UI de `F06` (`Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita`, `Estornados`, `Check-in de ingressos`, `Cancelamento do evento`, `Evento cancelado. Não é possível editar nem republicar.`).
- Encerramento limpo após a avaliação:
  ```bash
  COMPOSE_PROJECT_NAME=catraca-f06 ./scripts/down.sh
  ```
  Confirmado via `docker ps -a` que não restou nenhum contêiner `catraca-f06` ou `catraca-gates-eval-f06`.

---

## Evidências detalhadas por item

### `C-F06-01` — Ordem estrita de check-in (`R10`, `CF-08`)

**Veredito:** **APROVADO**

**Inspeção de código e UI:**
- `api/src/services/organizer-operations-service.ts:70-187`: `performCheckin` executa em transação após validar ownership (`EventNotFoundError` / `EventForbiddenError`), normaliza o código (`rawCode.trim().toUpperCase()`) e avalia rigorosamente na ordem exigida:
  1. `SELECT id, status, checked_in FROM tickets WHERE code = $1 AND event_id = $2` ausente → `200 { allowed: false, code: 'invalid_ticket', message: 'Ingresso inválido para este evento' }`.
  2. `event.status === 'cancelled'` (avaliado **antes** do status `refunded`/`cancelled` do ingresso) → `200 { allowed: false, code: 'event_cancelled', message: 'Evento cancelado' }`.
  3. `ticket.status !== 'confirmed'` → `200 { allowed: false, code: 'not_confirmed', message: 'Ingresso não confirmado' }`.
  4. `UPDATE tickets SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW() WHERE id = $1 AND status = 'confirmed' AND checked_in = FALSE` com `rowCount === 0` → `200 { allowed: false, code: 'already_checked_in', message: 'Ingresso já utilizado' }`.
  5. `rowCount === 1` + `COMMIT` → `200 { allowed: true, code: 'allowed', message: 'Entrada liberada' }`, preservando `status = 'confirmed'`.
- `web/src/components/EventCheckinPanel.tsx:28-95`: envia `POST /api/organizer/events/${eventId}/checkin`, exibe aviso visual quando `eventStatus === 'cancelled'`, renderiza exatamente `result.message` com `role="status"` (`alert-success` / `alert-error`) e aciona `onCheckinComplete()` para atualizar o painel em tempo real.

**Evidência ao vivo em `http://localhost:3106`:**
```text
1a ZZZZZZZZ: 200 { allowed: false, reason: 'invalid_ticket', code: 'invalid_ticket', message: 'Ingresso inválido para este evento' }
1b other event: 200 { allowed: false, reason: 'invalid_ticket', code: 'invalid_ticket', message: 'Ingresso inválido para este evento' }
3a pending: 200 { allowed: false, reason: 'not_confirmed', code: 'not_confirmed', message: 'Ingresso não confirmado' }
3b declined: 200 { allowed: false, reason: 'not_confirmed', code: 'not_confirmed', message: 'Ingresso não confirmado' }
4 first confirmed ("  evco...  "): 200 { allowed: true, reason: 'allowed', code: 'allowed', message: 'Entrada liberada' }
DB after check-in: confirmed|true
5 second confirmed: 200 { allowed: false, reason: 'already_checked_in', code: 'already_checked_in', message: 'Ingresso já utilizado' }
2 cancelled event (refunded ticket): 200 { allowed: false, reason: 'event_cancelled', code: 'event_cancelled', message: 'Evento cancelado' }
1 over 2 (wrong event ticket on cancelled event): 200 { allowed: false, reason: 'invalid_ticket', code: 'invalid_ticket', message: 'Ingresso inválido para este evento' }
```

**Evidência na suíte automatizada (`api/test/organizer-operations.test.ts`):**
- Teste `aplica a ordem estrita de 5 situações no check-in sem alterar status confirmed (R10, CF-08)` passou em `465ms`, cobrindo ainda corrida concorrente (`Promise.all` com 2 tentativas simultâneas resultando exatamente em `['allowed', 'already_checked_in']`).

---

### `C-F06-02` — Cancelamento irreversível e resposta tardia do gateway (`R11`, `CF-07`, `CF-08`)

**Veredito:** **APROVADO**

**Inspeção de código e UI:**
- `api/src/services/organizer-operations-service.ts:189-276`: `cancelEvent` executa sob `SELECT * FROM events WHERE id = $1 FOR UPDATE` (mesmo lock exclusivo usado por `createPurchase` em `F03`):
  - Rejeita `draft` (`409 event_not_published`) e `cancelled` (`409 event_already_cancelled`).
  - Atualiza atomicamente na mesma transação: `events.status = 'cancelled'` + `cancelled_at = NOW()`, `tickets` `confirmed -> refunded`, `tickets` `pending -> cancelled` e `payment_jobs` `('queued','processing') -> 'ignored'`.
- `api/src/services/payment-worker.ts:121-134`: o worker de `F03` atualiza ingressos exclusivamente com `WHERE id = $1 AND status = 'pending'`; caso já estejam `cancelled`/`refunded`, `rowCount === 0` e o job é finalizado como `ignored` sem jamais sobrescrever `cancelled`.
- `api/src/services/event-service.ts:241-244, 308-311`: `updateOrganizerEvent` (`PATCH`) e `publishOrganizerEvent` (`POST /publish`) bloqueiam eventos `cancelled` com `EventConflictError('event_cancelled')` (`HTTP 409`).
- `api/src/services/purchase-service.ts:133-136`: `createPurchase` rejeita eventos com `status !== 'published'` lançando `EventNotAvailableError`.
- `web/src/components/EventCancelPanel.tsx:55-113` e `web/src/pages/OrganizerEventManagePage.tsx:168-174, 188-266`: exibe botão `Cancelar evento` com passo de confirmação (`role="alertdialog"`) apenas para evento `published`; quando `cancelled`, oculta o botão de republicar e substitui o formulário de edição pelo aviso `Evento cancelado. Não é possível editar nem republicar.`, atualizando o estado local e o painel após cancelamento.

**Evidência ao vivo em `http://localhost:3106`:**
```text
Cancel draft -> 409 { error: 'event_not_published', message: 'Apenas eventos publicados podem ser cancelados' }
Cancel published (4ms) -> 200 { event: { status: 'cancelled', occupiedSeats: 0, availableSeats: 0, cancelledAt: '2026-12-09T00:32:17.847Z' }, refundedCount: 1, cancelledCount: 1 }
Cancel again -> 409 { error: 'event_already_cancelled', message: 'Evento já está cancelado' }
Removed from GET /api/events: OK
PATCH after cancel -> 409 { error: 'event_cancelled', message: 'Evento cancelado não pode ser editado' }
Publish after cancel -> 409 { error: 'event_cancelled', message: 'Evento cancelado não pode ser republicado' }
Dashboard post-cancel -> 200 { dashboard: { confirmed: 0, pending: 0, checkedIn: 0, availableSeats: 0, revenueCents: 0, refunded: 1 } }
After 2.2s delay (past job 0003 due_at=1.5s) -> tickets: tkt_eval_c1:refunded, tkt_eval_p1:cancelled | job: ignored
```

**Evidência na suíte automatizada (`api/test/organizer-operations.test.ts`):**
- Teste `executa cancelamento irreversível e resiste à resposta tardia do cartão 0003 (R11, CF-07, CF-08)` passou em `1429ms`, confirmando `createPurchase` com `4000000000000003` em voo, `EventNotAvailableError` em nova compra pós-cancelamento e permanência em `cancelled` após espera além do atraso do gateway.

---

### `C-F06-03` — Painel consolidado e receita histórica (`R05`, `R12`, `CF-08`)

**Veredito:** **APROVADO**

**Inspeção de código e UI:**
- `api/src/services/organizer-operations-service.ts:278-332`: `getEventDashboard` agrega todos os registros de `tickets` do evento (sem filtrar por `participant_id`, consolidando vitrine + API de parceiros):
  - `confirmed`: `COUNT(*) FILTER (WHERE status = 'confirmed')` (inclui `checked_in = TRUE`).
  - `pending`: `COUNT(*) FILTER (WHERE status = 'pending')`.
  - `checkedIn`: `COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in = TRUE)`.
  - `availableSeats`: `computeAvailableSeats(event.status, event.capacity, confirmed + pending)` (`0` para `cancelled`).
  - `revenueCents`: `COALESCE(SUM(price_cents) FILTER (WHERE status = 'confirmed'), 0)` usando o snapshot histórico `tickets.price_cents`.
  - `refunded`: `COUNT(*) FILTER (WHERE status = 'refunded')`.
- `web/src/components/EventDashboardPanel.tsx:76-101`: renderiza os 6 rótulos exatos de `R12` (`Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` formatada em BRL via `formatBrl(dashboard.revenueCents)` → `R$ 350,00` / `R$ 0,00`, e `Estornados`), com botão de atualização manual e recarga reativa via `refreshKey`.

**Evidência ao vivo em `http://localhost:3106`:**
- Evento publicado com lotação `3` e preço inicial `10000` (`R$ 100,00`), 2 ingressos confirmados (`usr_part_1` vitrine + `NULL` parceiro), reajuste via `PATCH` para `15000` (`R$ 150,00`), 3º ingresso confirmado a `15000` e 1 check-in:
```text
Dashboard historical revenue -> 200 {
  dashboard: { confirmed: 3, pending: 0, checkedIn: 1, availableSeats: 0, revenueCents: 35000, refunded: 0 }
}
```
- Evento cancelado com 1 `confirmed -> refunded` e 1 `pending -> cancelled`:
```text
Dashboard post-cancel -> 200 {
  dashboard: { confirmed: 0, pending: 0, checkedIn: 0, availableSeats: 0, revenueCents: 0, refunded: 1 }
}
```

**Evidência na suíte automatizada (`api/test/organizer-operations.test.ts`):**
- Teste `consolida vitrine + API e preserva receita histórica após reajuste de preço (R05, R12, CF-08)` passou em `422ms`.

---

### `C-F06-04` — Isolamento de acesso (`R13`, `CF-07`)

**Veredito:** **APROVADO**

**Inspeção de código e UI:**
- `api/src/routes/organizer-operations.ts:28-76`: todas as 3 rotas (`/checkin`, `/cancel`, `/dashboard`) usam `{ preHandler: requireOrganizer }` (bloqueando visitante com `401 unauthorized` e participante com `403 forbidden`) e delegam verificação de ownership (`event.organizer_id !== organizerId` → `403 forbidden`, evento inexistente → `404 event_not_found`) ao serviço antes de qualquer consulta a `tickets` ou mutação.
- `web/src/pages/OrganizerEventManagePage.tsx:69-100`: exibe bloqueio explícito para visitante, participante e `403`/`404` sem renderizar nenhum dos painéis (`EventDashboardPanel`, `EventCheckinPanel`, `EventCancelPanel`).

**Evidência ao vivo em `http://localhost:3106`:**
```text
GET /api/organizer/events/:id/dashboard -> OrgB:403(forbidden) Part:403(forbidden) Visitor:401(unauthorized)
POST /api/organizer/events/:id/checkin -> OrgB:403(forbidden) Part:403(forbidden) Visitor:401(unauthorized)
POST /api/organizer/events/:id/cancel -> OrgB:403(forbidden) Part:403(forbidden) Visitor:401(unauthorized)
GET /evt_nonexistent/dashboard -> 404(event_not_found)
POST /evt_nonexistent/checkin -> 404(event_not_found)
POST /evt_nonexistent/cancel -> 404(event_not_found)
```
Verificado também que nenhuma resposta bloqueada vazou nome do evento, código de ingresso ou receita, e que o evento de Organizador A permaneceu `published` após todas as tentativas não autorizadas.

**Evidência na suíte automatizada (`api/test/organizer-operations.test.ts`):**
- Teste `isola check-in, cancelamento e painel entre Organizador B, Participante e Visitante (R13, CF-07)` passou integralmente.

---

### `C-F06-05` — Gates verdes

**Veredito:** **APROVADO**

**Comando executado:**
```bash
cd /private/tmp/catraca-wave4/f06 && GATES_COMPOSE_PROJECT=catraca-gates-eval-f06 ./scripts/gates.sh
```

**Saída observada:**
- Exit code: **`0`** (duração total `34s`).
- API (`catraca-gates-eval-f06-api-gates`):
  - `npm run typecheck` (`tsc --noEmit`): passou sem erros.
  - `npm run lint` (`eslint src test`): passou sem violações.
  - `npm test` (`vitest run`): **`Test Files 4 passed (4)`**, **`Tests 15 passed (15)`** em `8.71s`:
    - `test/organizer-operations.test.ts`: **4 passed** (`3181ms`)
    - `test/purchase-engine.test.ts`: **4 passed** (`2613ms`)
    - `test/events.test.ts`: **3 passed** (`610ms`)
    - `test/auth-and-health.test.ts`: **4 passed** (`727ms`)
- Web (`catraca-gates-eval-f06-web-gates`):
  - `npm run typecheck` (`tsc --noEmit`): passou sem erros.
  - `npm run lint` (`eslint src`): passou sem violações.
  - `npm run build` (`vite build`): `52 modules transformed`, `✓ built in 2.43s`.
- Mensagem final: `[gates] Todos os gates passaram (zero violações).`

---

## Rastreabilidade PRD → Contrato → Avaliação

| Critério no PRD | Regras / Fluxo | Itens do contrato | Evidência principal | Status |
|---|---|---|---|---|
| `CA-F06-01` | `R10` | `C-F06-01` | `organizer-operations-service.ts:70-187` + `EventCheckinPanel.tsx` + validação ao vivo em `http://localhost:3106` das 5 mensagens exatas + teste de corrida dupla em `organizer-operations.test.ts` | **ATENDIDO** |
| `CA-F06-02` | `R11` | `C-F06-02` | `organizer-operations-service.ts:189-276` (`FOR UPDATE`, cancelamento em `4ms`) + `payment-worker.ts:121-134` + `EventCancelPanel.tsx` + validação ao vivo de remoção de `GET /api/events`, bloqueio `409` em `PATCH`/`publish` e proteção contra resposta tardia `0003` | **ATENDIDO** |
| `CA-F06-03` | `R12` | `C-F06-03` | `organizer-operations-service.ts:278-332` + `EventDashboardPanel.tsx` + validação ao vivo com `R$ 350,00` (`35000` centavos, `Confirmados: 3`, `Check-ins: 1`) e pós-cancelamento (`R$ 0,00`, `Estornados: 1`) | **ATENDIDO** |
| `CA-F06-04` | `R13` | `C-F06-04` | `organizer-operations.ts:28-76` + `OrganizerEventManagePage.tsx` + validação ao vivo de `403`/`403`/`401` sem vazamento de dados nas 3 rotas | **ATENDIDO** |
| `CF-07` | `F06 -> F02` | `C-F06-02`, `C-F06-04` | Integração com `event-service.ts` (`PATCH`/`publish` retornando `409` pós-cancelamento, saída de `GET /api/events`) e bloqueio de edição na UI de gestão + isolamento por organizador | **ATENDIDO** |
| `CF-08` | `F06 -> F03` | `C-F06-01`, `C-F06-02`, `C-F06-03`, `C-F06-05` | Integração com `tickets`, `payment_jobs`, `purchase-service.ts` e `payment-worker.ts` (check-in sem alterar `status`, receita histórica de `tickets.price_cents`, proteção à resposta tardia `0003`) + `./scripts/gates.sh` verde (15/15) | **ATENDIDO** |

---

## Conclusão

Todos os cinco itens do contrato (`C-F06-01` a `C-F06-05`) e todos os critérios de aceite e integrações do PRD (`CA-F06-01` a `CA-F06-04`, `CF-07`, `CF-08`) foram verificados de forma independente contra o commit `dde54c80a421e8b7740d12d7f2f75c658ca37e58`, combinando inspeção de código (API e UI), execução ao vivo em ambiente Docker isolado (`http://localhost:3106`) e execução completa da suíte oficial `./scripts/gates.sh`. Nenhuma falha, regressão ou violação foi encontrada. **Feature `F06` APROVADA.**
