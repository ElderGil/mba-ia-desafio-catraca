# Relatório de Avaliação Independente — F04 (Rodada 01)

- **Feature:** `F04` — Checkout na Vitrine & Meus Ingressos
- **Data (UTC):** `2026-12-09T00:32:43Z`
- **Commit avaliado:** `83f2d4e47943237020c3dfb159b8e0543e47655a` (`feat/f04-checkout-vitrine`)
- **Árvore Git no início da avaliação:** limpa (`git status --short` vazio)
- **Ferramenta:** `Antigravity — subagente avaliador independente`
- **Modelo:** `Gemini (sessão isolada de avaliação)`
- **Veredito geral:** **APROVADO**

---

## Resumo por item do contrato

| Item | Descrição | Veredito |
|---|---|---|
| `C-F04-01` | Cadastro de novo participante via `POST /api/auth/register` + compra na vitrine (`POST /api/events/:id/purchases` com `4000000000000001`) retornando `202` (`status: "pending"`, código único de 8 chars), listagem imediata como `pending` em `GET /api/me/tickets` e transição para `confirmed` em `<= 5s` (`R06`, `R08`, `R09`, `CF-03`, `CF-04`) | **APROVADO** |
| `C-F04-02` | Isolamento de ingressos em `GET /api/me/tickets` entre participantes distintos, bloqueio `401` sem sessão e `403` para organizador (`R09`, `CF-03`) | **APROVADO** |
| `C-F04-03` | Evento esgotado (inclusive com compra `pending` em andamento) retorna `409 {"error":"sold_out",...}`, `availableSeats: 0` em `GET /api/events`, e UI (`ShowcasePage.tsx` + `BuyTicketForm.tsx`) renderiza exatamente **`Ingressos esgotados`** tanto em `availableSeats <= 0` quanto em `409 sold_out` (com redirecionamento imediato para `/meus-ingressos` no `202`) (`R07`, `CF-04`) | **APROVADO** |
| `C-F04-04` | Mapeamento exato dos 5 rótulos de status em português (`pending -> pendente`, `confirmed -> confirmado`, `declined -> recusado`, `cancelled -> cancelado`, `refunded -> estornado`) em `web/src/utils/ticket-status.ts` e `web/src/pages/MyTicketsPage.tsx`, mantendo `checkedIn` separado do status (`R09`) | **APROVADO** |
| `C-F04-05` | `./scripts/gates.sh` encerrando com código `0` (4 suítes / 15 testes da API incluindo F04 + typecheck/lint/build do Web) e teardown limpo sem contêineres residuais | **APROVADO** |

---

## Pré-verificação de Git e ambiente isolado

**Comandos executados:**
```bash
cd /private/tmp/catraca-wave4/f04 && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD && git status --short
cd /private/tmp/catraca-wave4/f04 && COMPOSE_PROJECT_NAME=catraca-f04 CATRACA_PORT=3104 ./scripts/up.sh
```

**Resultados observados:**
- `git rev-parse HEAD`: `83f2d4e47943237020c3dfb159b8e0543e47655a` (exatamente o commit alvo).
- Branch: `feat/f04-checkout-vitrine`.
- `git status --short`: saída vazia antes da avaliação.
- Arquivos alterados no commit `83f2d4e47943237020c3dfb159b8e0543e47655a`:
  - `api/src/app.ts`
  - `api/src/routes/my-tickets.ts`
  - `api/src/routes/storefront-purchases.ts`
  - `api/test/storefront-purchases.test.ts`
  - `web/src/App.tsx`
  - `web/src/components/BuyTicketForm.tsx`
  - `web/src/pages/MyTicketsPage.tsx`
  - `web/src/pages/ShowcasePage.tsx`
  - `web/src/utils/ticket-status.ts`
- Stack isolada (`catraca-f04`) subiu saudável em `http://localhost:3104`:
  - `GET /api/health` → `200 {"status": "ok", "db": "ok"}`
  - `GET /` → `200` e `GET /meus-ingressos` → `200` (SPA servida corretamente via Nginx).

---

## Evidências detalhadas por item

### `C-F04-01` — Cadastro + compra pela vitrine nasce `pending` e confirma em `<= 5s` (`R06`, `R08`, `R09`, `CF-03`, `CF-04`)

**Veredito:** **APROVADO**

**Evidência de execução ao vivo em `http://localhost:3104`:**
1. Login como Organizador A (`org-a@catraca.dev`), criação e publicação de evento com lotação `1`:
   ```text
   POST /api/auth/login -> 200 {"user": {"id": "usr_org_a", "name": "Organizador A", "email": "org-a@catraca.dev", "role": "organizer"}}
   POST /api/organizer/events -> 201 {"event": {"id": "evt_aee362a5a488", "name": "Evento Eval F04 Lotacao 1", "capacity": 1, "priceCents": 5000, "status": "draft", "availableSeats": 1}}
   POST /api/organizer/events/evt_aee362a5a488/publish -> 200 {"event": {"id": "evt_aee362a5a488", "status": "published", "availableSeats": 1}}
   GET /api/events -> 200 {"id": "evt_aee362a5a488", "name": "Evento Eval F04 Lotacao 1", "capacity": 1, "priceCents": 5000, "availableSeats": 1}
   ```
2. Cadastro de novo participante via `POST /api/auth/register`:
   ```text
   POST /api/auth/register -> 201 {"user": {"id": "usr_abd9d6a20a5d", "name": "Participante Eval F04", "email": "eval-f04-1796776308@catraca.dev", "role": "participant"}}
   ```
3. Compra pela vitrine com cartão aprovado rápido `4000000000000001`:
   ```text
   POST /api/events/evt_aee362a5a488/purchases -> 202 {"ticketId": "tkt_d7c110b9b11b", "code": "B7DHYG6L", "status": "pending"}
   ```
   - Status HTTP `202`, `status: "pending"` e `code: "B7DHYG6L"` (exatamente 8 caracteres).
4. Consulta imediata (`+0.01s`) a `GET /api/me/tickets`:
   ```text
   GET /api/me/tickets (+0.01s) -> 200 {"tickets": [{"ticketId": "tkt_d7c110b9b11b", "code": "B7DHYG6L", "status": "pending", "checkedIn": false, "priceCents": 5000, "eventId": "evt_aee362a5a488", "eventName": "Evento Eval F04 Lotacao 1", "eventStartsAt": "2026-12-20T20:00:00.000Z", "eventLocation": "Auditorio Eval F04", "createdAt": "2026-12-09T00:31:48.350Z"}]}
   ```
5. Reconsulta até confirmação (em `<= 5s`):
   ```text
   Poll +0.43s -> status=pending
   Poll +2.87s -> status=pending
   Poll +3.28s -> status=confirmed
   GET /api/me/tickets (+3.28s) -> {"ticketId": "tkt_d7c110b9b11b", "code": "B7DHYG6L", "status": "confirmed", "checkedIn": false, "priceCents": 5000, "eventId": "evt_aee362a5a488", "eventName": "Evento Eval F04 Lotacao 1", ...}
   ```
   - Confirmado em **`3.28s`** (dentro da janela `<= 5s`).

---

### `C-F04-02` — Isolamento em "Meus ingressos" (`R09`, `CF-03`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `api/src/routes/my-tickets.ts:6-13`: rota `GET /api/me/tickets` protegida por `preHandler: requireParticipant`, passando sempre `request.user?.id` da sessão autenticada para `listTicketsByParticipant(pool, participantId)`.
- `api/src/services/purchase-service.ts:221-237`: consulta filtrada estritamente por `WHERE t.participant_id = $1 ORDER BY t.created_at DESC`.

**Evidência de execução ao vivo em `http://localhost:3104`:**
- Sem sessão (anônimo):
  ```text
  GET /api/me/tickets (anon) -> 401 {"error": "unauthorized"}
  ```
- Como outro participante (`participante@catraca.dev`, `usr_part_1`):
  ```text
  POST /api/auth/login (participante@catraca.dev) -> 200 {"user": {"id": "usr_part_1", "role": "participant"}}
  GET /api/me/tickets (participante@catraca.dev) -> 200 {"tickets": []}
  ```
  - Não exibe o ingresso `tkt_d7c110b9b11b` / código `B7DHYG6L` pertencente a `usr_abd9d6a20a5d`.
- Como Organizador A (`org-a@catraca.dev`, verificação adicional de controle de acesso):
  ```text
  GET /api/me/tickets (organizer) -> 403 {"error": "forbidden"}
  ```

---

### `C-F04-03` — Esgotado na vitrine e `409 sold_out` (`R07`, `CF-04`)

**Veredito:** **APROVADO**

**Evidência de execução ao vivo em `http://localhost:3104`:**
- **Durante o estado `pending`** da primeira compra no evento de lotação `1` (`evt_aee362a5a488`):
  ```text
  GET /api/events (while pending) -> 200 {"id": "evt_aee362a5a488", "name": "Evento Eval F04 Lotacao 1", "capacity": 1, "availableSeats": 0}
  POST /api/events/evt_aee362a5a488/purchases (participante@catraca.dev) -> 409 {"error": "sold_out", "message": "Ingressos esgotados"}
  ```
- **Após confirmação (`confirmed`)**:
  ```text
  GET /api/events (after confirmed) -> 200 {"id": "evt_aee362a5a488", "name": "Evento Eval F04 Lotacao 1", "capacity": 1, "availableSeats": 0}
  POST /api/events/evt_aee362a5a488/purchases (participante@catraca.dev) -> 409 {"error": "sold_out", "message": "Ingressos esgotados"}
  ```

**Inspeção de código (Frontend e API):**
- `api/src/routes/storefront-purchases.ts:48-50`: captura `SoldOutError` e responde `409` com `{ error: 'sold_out', message: 'Ingressos esgotados' }`.
- `web/src/pages/ShowcasePage.tsx:39-54`: renderiza cada evento publicado exibindo `Vagas disponíveis: {evt.availableSeats}` e passa `event={evt}` e `onSoldOut={loadEvents}` para `<BuyTicketForm />`.
- `web/src/components/BuyTicketForm.tsx:20-26`: quando `event.availableSeats <= 0`, renderiza exatamente o texto **`Ingressos esgotados`** no lugar do botão de compra.
- `web/src/components/BuyTicketForm.tsx:49-65`:
  - Ao receber `202` de `POST /api/events/${event.id}/purchases`, executa imediatamente `navigate('/meus-ingressos')` (linha 57), permitindo visualizar o ingresso recém-criado com rótulo `pendente` antes da confirmação em até 5s.
  - Em corrida com resposta `409` / `sold_out`, define exatamente `setError('Ingressos esgotados')` (linha 60) e chama `await onSoldOut()` (linha 61) para recarregar `GET /api/events`.

---

### `C-F04-04` — Rótulos de status em português e separação de `checkedIn` (`R09`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `web/src/utils/ticket-status.ts:1-13`:
  ```ts
  export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

  export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
    pending: 'pendente',
    confirmed: 'confirmado',
    declined: 'recusado',
    cancelled: 'cancelado',
    refunded: 'estornado',
  };
  ```
  - Todos os 5 rótulos em português correspondem exatamente ao especificado (`pending -> pendente`, `confirmed -> confirmado`, `declined -> recusado`, `cancelled -> cancelado`, `refunded -> estornado`).
- `web/src/utils/ticket-status.ts:15-26` e `web/src/pages/MyTicketsPage.tsx:83-107`:
  - `ParticipantTicket` separa `status: TicketStatus` de `checkedIn: boolean`.
  - `MyTicketsPage.tsx` renderiza `ticket.eventName` (linha 87), `ticket.code` (linha 95), o badge de status via `getTicketStatusLabel(ticket.status)` (linhas 99–101) e um badge independente para `ticket.checkedIn` (`'Check-in realizado'` / `'Sem check-in'`, linhas 102–104), sem misturar `checkedIn` como status do ingresso.
- `web/src/App.tsx:26,60`: rota `/meus-ingressos` mapeada para `<MyTicketsPage />` e link "Meus ingressos" exibido na navbar para participantes autenticados.

---

### `C-F04-05` — Gates verdes e limpeza de ambiente

**Veredito:** **APROVADO**

**Comandos executados:**
```bash
cd /private/tmp/catraca-wave4/f04 && GATES_COMPOSE_PROJECT=catraca-gates-eval-f04 ./scripts/gates.sh
cd /private/tmp/catraca-wave4/f04 && COMPOSE_PROJECT_NAME=catraca-f04 ./scripts/down.sh
docker ps -a --format '{{.Names}}' | grep -E 'catraca-f04|catraca-gates-eval-f04' || echo "NO_REMAINING_CONTAINERS"
```

**Saída resumida observada:**
- Exit code de `./scripts/gates.sh`: **`0`** (duração total `18s`).
- API (`catraca-gates-eval-f04-api-gates`):
  - `npm run typecheck` (`tsc --noEmit`): passou sem erros.
  - `npm run lint` (`eslint src test`): passou sem violações.
  - `npm test` (`vitest run`): **`Test Files 4 passed (4)`**, **`Tests 15 passed (15)`** em `5.29s`:
    - `test/storefront-purchases.test.ts`: **4 passed** (`1236ms`) — cobertura direta de `F04`
    - `test/purchase-engine.test.ts`: **4 passed** (`2608ms`)
    - `test/events.test.ts`: **3 passed** (`253ms`)
    - `test/auth-and-health.test.ts`: **4 passed** (`323ms`)
- Web (`catraca-gates-eval-f04-web-gates`):
  - `npm run typecheck` (`tsc --noEmit`): passou sem erros.
  - `npm run lint` (`eslint src`): passou sem violações.
  - `npm run build` (`vite build`): `52 modules transformed`, `✓ built in 1.63s`.
- Mensagem final: `[gates] Todos os gates passaram (zero violações).`
- Teardown (`./scripts/down.sh`): removeu `catraca-f04-web-1`, `catraca-f04-api-1`, `catraca-f04-postgres-1` e rede `catraca-f04_default`.
- Verificação final `docker ps -a`: `NO_REMAINING_CONTAINERS` (zero contêineres residuais de `catraca-f04` ou `catraca-gates-eval-f04`).

---

## Rastreabilidade PRD → Contrato → Avaliação

| Critério no PRD | Regras / Fluxo | Itens do contrato | Evidência principal | Status |
|---|---|---|---|---|
| `CA-F04-01` | `R06`, `R08`, `R09` | `C-F04-01` | Fluxo ao vivo em `http://localhost:3104`: cadastro via `/api/auth/register`, compra `POST /api/events/:id/purchases` retornando `202` (`pending`, código 8 chars `B7DHYG6L`), visível imediatamente em `GET /api/me/tickets` (`+0.01s`) e confirmado em `3.28s` (`<= 5s`); `BuyTicketForm.tsx` redireciona para `/meus-ingressos` no `202` | **ATENDIDO** |
| `CA-F04-02` | `R07` | `C-F04-03` | Evento lotação `1` com compra `pending` e `confirmed` apresentou `availableSeats: 0` em `GET /api/events` e `409 {"error":"sold_out","message":"Ingressos esgotados"}`; `BuyTicketForm.tsx` exibe exatamente `Ingressos esgotados` tanto em `availableSeats <= 0` quanto em `409 sold_out` | **ATENDIDO** |
| `CA-F04-03` | `R09` | `C-F04-02`, `C-F04-04` | `GET /api/me/tickets` isolado por `participant_id` (`participante@catraca.dev` recebeu `[]`), `401` sem sessão e `403` para organizador; 5 rótulos exatos em português em `ticket-status.ts` + `checkedIn` separado em `MyTicketsPage.tsx` | **ATENDIDO** |
| `CF-03` | `F04 -> F01` | `C-F04-01`, `C-F04-02` | Integração de autenticação de novo participante (`/api/auth/register`) e guarda `requireParticipant` em `/api/events/:eventId/purchases` e `/api/me/tickets` validados ao vivo e em Vitest | **ATENDIDO** |
| `CF-04` | `F04 -> F03` | `C-F04-01`, `C-F04-03`, `C-F04-05` | Delegação de `storefront-purchases.ts` para `createPurchase` de `F03`, reserva imediata em `pending`, transição assíncrona via worker (`3.28s`) e `./scripts/gates.sh` verde (15/15 testes) | **ATENDIDO** |

---

## Conclusão

Todos os cinco itens verificáveis (`C-F04-01` a `C-F04-05`) e todos os critérios de aceite do PRD (`CA-F04-01` a `CA-F04-03`, `CF-03` e `CF-04`) foram verificados de forma independente contra a aplicação executando ao vivo em ambiente Docker isolado (`http://localhost:3104`), por inspeção de código-fonte e pela execução integral de `./scripts/gates.sh`. Nenhuma violação ou regressão foi encontrada. **Feature `F04` APROVADA.**
