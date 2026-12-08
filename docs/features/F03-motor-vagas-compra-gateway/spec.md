# Spec — F03: Motor de Vagas, Compra Assíncrona & Gateway Simulado

## Decisões técnicas

- **Modelo de dados (`003_tickets_and_payment_jobs.sql`):**
  - `tickets`:
    - `id TEXT PRIMARY KEY` (`tkt_` + 10 chars aleatórios base36)
    - `event_id TEXT NOT NULL REFERENCES events(id)`
    - `participant_id TEXT NULL REFERENCES users(id)` (`NULL` para compras via API de parceiros)
    - `buyer_email TEXT NOT NULL`
    - `code TEXT NOT NULL UNIQUE` (8 caracteres alfanuméricos maiúsculos sem ambiguidade, ex. `K7Q2M9XA`, com retry em colisão)
    - `price_cents INTEGER NOT NULL` (snapshot imutável do `events.price_cents` no momento da compra — garante `R03` + `R12`)
    - `status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded'))`
    - `checked_in BOOLEAN NOT NULL DEFAULT FALSE`, `checked_in_at TIMESTAMPTZ NULL`
    - `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`
    - Índice em `(event_id, status)`.
  - `payment_jobs`:
    - `id TEXT PRIMARY KEY`, `ticket_id TEXT NOT NULL UNIQUE REFERENCES tickets(id)`
    - `card_last4 TEXT NOT NULL` (nunca persiste PAN completo)
    - `status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'done', 'ignored'))`
    - `scheduled_outcome TEXT NOT NULL CHECK (scheduled_outcome IN ('approved', 'declined'))`
    - `due_at TIMESTAMPTZ NOT NULL`
    - `created_at TIMESTAMPTZ`, `finished_at TIMESTAMPTZ NULL`
- **Reserva atômica sob concorrência (`R07`):**
  - `createPurchase(input)` executa em transação Postgres explícita:
    1. Valida `cardNumber` (`/^\d{16}$/`) e `buyerEmail` antes de abrir transação.
    2. `SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE`.
    3. Se inexistente ou `status !== 'published'` → rollback e lança `EventNotAvailableError` (`404 event_not_available`).
    4. `SELECT COUNT(*)::int AS occupied FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`.
    5. Se `occupied >= event.capacity` → rollback e lança `SoldOutError` (`409 sold_out`).
    6. `INSERT INTO tickets (...) VALUES (...)` com `status = 'pending'` e `price_cents = event.price_cents`.
    7. `INSERT INTO payment_jobs (...)` com `due_at = NOW() + delay` e `scheduled_outcome`.
    8. `COMMIT` e só então notifica o worker assíncrono (`R06`: nunca chama o gateway dentro da transação).
- **Calibração do gateway simulado (`R08`):**
  - Final `0001`: `approved`, atraso padrão aleatório em `[2700ms, 3300ms]` (dentro de 2–5s; garante `pendente` visível após redirecionamento e `confirmado` em `<= 5s`, inclusive com 5 compras simultâneas no Passo 15 em `<= 10s`).
  - Final `0002` ou qualquer outro final: `declined`, atraso padrão em `[2300ms, 3300ms]` (dentro de 2–5s).
  - Final `0003`: `approved`, atraso padrão em `[31500ms, 36500ms]` (dentro de 30–40s).
  - Final `0004`: `declined`, atraso padrão em `[31500ms, 36500ms]` (dentro de 30–40s).
  - Variável `GATEWAY_SPEED_MODE=fast` aceita **exclusivamente** no compose/ambiente de testes automatizados (nunca ligada no `docker-compose.yml` padrão).
- **Worker concorrente e proteção contra resposta tardia (`R06`, `R08`, `R11`):**
  - Loop em processo com polling a cada `200ms` (e wakeup imediato após `COMMIT`) fazendo `SELECT ... FROM payment_jobs WHERE status = 'queued' AND due_at <= NOW() FOR UPDATE SKIP LOCKED LIMIT 50`, processando em paralelo (`concurrency >= 30`) e sobrevivendo a restart porque `due_at` está no Postgres.
  - Aplica desfecho com `UPDATE tickets SET status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending'` — se o ingresso já foi movido para `cancelled` ou `refunded` por `F06`, nenhuma linha é alterada (`R11`).
- **Integração com `F02` (`R03`, `R05`):**
  - `getOccupiedSeatsCount(client, eventId)` passa a consultar `COUNT(*) FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`.
  - `computeAvailableSeats` retorna `0` se `event.status === 'cancelled'`, senão `Math.max(0, capacity - occupied)`.
  - `PATCH /api/organizer/events/:id` (de `F02`) já trava o evento com `FOR UPDATE` e chama `getOccupiedSeatsCount`, rejeitando automaticamente qualquer redução de lotação abaixo de `pending + confirmed` (`R03`).
