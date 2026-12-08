# Spec — F03: Motor de Vagas, Compra Assíncrona & Gateway Simulado

## 1. Objetivo

Implementar o núcleo transacional de ingressos, reserva atômica de vagas sob alta concorrência (**R05, R06, R07**), snapshot de preço (**R03**), código único (**R09**), processamento assíncrono resiliente com gateway simulado (**R08**) e proteção condicional contra respostas tardias após cancelamento (**R11**).

## 2. Decisões técnicas

- **Tabelas (`003_tickets_and_payments.sql`):**
  - `tickets`:
    - `id TEXT PRIMARY KEY` (`tkt_<10 chars>`).
    - `event_id TEXT NOT NULL REFERENCES events(id)`.
    - `participant_id TEXT REFERENCES users(id)` (`NULL` para compras via API de parceiros).
    - `buyer_email TEXT NOT NULL`.
    - `code TEXT NOT NULL UNIQUE` (8 caracteres alfanuméricos maiúsculos sem ambiguidade, gerados via `crypto.randomBytes` com retry em colisão).
    - `price_cents INTEGER NOT NULL` (snapshot imutável do preço do evento no momento da compra — `R03`/`R12`).
    - `status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded'))`.
    - `checked_in BOOLEAN NOT NULL DEFAULT FALSE`.
    - `checked_in_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
  - `payment_jobs`:
    - `id TEXT PRIMARY KEY` (`job_<10 chars>`).
    - `ticket_id TEXT NOT NULL UNIQUE REFERENCES tickets(id)`.
    - `card_last4 TEXT NOT NULL` (nunca persiste número completo do cartão em texto puro além dos 4 dígitos necessários à simulação).
    - `status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'done', 'ignored'))`.
    - `run_after TIMESTAMPTZ NOT NULL`.
    - `created_at TIMESTAMPTZ`, `finished_at TIMESTAMPTZ`.
- **Garantia de R07 sob concorrência (`createPurchase`):**
  - Valida cartão `/^\d{16}$/` e e-mail antes de abrir transação.
  - Em transação única com `pg`:
    1. `SELECT id, status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE` — serializa todas as compras (e edições de lotação / cancelamento) apenas para aquele evento, sem erro `40001` de `SERIALIZABLE` e sem bloquear outros eventos.
    2. Se não encontrado ou `status !== 'published'` → erro `EventNotAvailableError` (`404 event_not_available`).
    3. `SELECT COUNT(*)::int AS occupied FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`.
    4. Se `occupied >= event.capacity` → erro `SoldOutError` (`409 sold_out`).
    5. `INSERT INTO tickets (...)` com `status = 'pending'` e `price_cents = event.price_cents`.
    6. `INSERT INTO payment_jobs (...)` com `run_after = NOW() + delay_ms`.
    7. `COMMIT`.
  - Após `COMMIT`, agenda o worker em memória (non-blocking) e mantém poller periódico a cada `250ms` para processar jobs pendentes mesmo após reinício da API.
- **Gateway simulado e calibração de atrasos:**
  - Modo padrão (`GATEWAY_MODE=simulated`, sem override de atraso):
    - Final `0001`: `approved`, delay aleatório em `[2600ms, 3300ms]` (garante visualização de `pendente` imediata e `confirmado` em `<= 5s`, e 5 confirmações paralelas em `<= 10s`).
    - Final `0002` ou qualquer outro final: `declined`, delay em `[2200ms, 3300ms]`.
    - Final `0003`: `approved`, delay em `[31500ms, 36500ms]` (`> 30s` e `< 40s`, seguro para `45s`).
    - Final `0004`: `declined`, delay em `[31500ms, 36500ms]` (`> 30s` e `< 40s`, seguro para `45s`).
  - Somente em testes automatizados (`GATEWAY_FAST_DELAY_MS` / `GATEWAY_SLOW_DELAY_MS` definidos explicitamente no ambiente de teste, nunca no `docker-compose.yml` padrão) os atrasos podem ser reduzidos.
- **Worker concorrente e proteção de R11:**
  - Processa até 50 jobs vencidos (`run_after <= NOW()`) em paralelo usando `FOR UPDATE SKIP LOCKED` ao reivindicar jobs.
  - Aplica o resultado exclusivamente com:
    `UPDATE tickets SET status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending'`
  - Se o evento já foi cancelado (`status` já é `'cancelled'` ou `'refunded'`), `rowCount === 0` e o ingresso nunca é alterado.
- **Integração com F02 (`seat-counter.ts` e `R03`):**
  - `getOccupiedSeatsCount(client, eventId)` passa a contar `tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`.
  - `availableSeats` retorna `0` se `event.status === 'cancelled'`, senão `Math.max(0, event.capacity - occupied)`.
  - `PATCH /api/organizer/events/:eventId` bloqueia `capacity < occupied` sob `FOR UPDATE` retornando `409 {"error":"capacity_below_occupied"}`.
