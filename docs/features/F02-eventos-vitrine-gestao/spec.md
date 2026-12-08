# Spec — F02: Eventos, Vitrine Pública & Gestão do Organizador

## Decisões técnicas

- **Modelo `events` (`002_events.sql`):**
  - `id TEXT PRIMARY KEY` (prefixo `evt_` + 10 chars aleatórios base36 — evita `22P02` de UUID em parâmetros arbitrários)
  - `organizer_id TEXT NOT NULL REFERENCES users(id)`
  - `name TEXT NOT NULL`, `starts_at TIMESTAMPTZ NOT NULL`, `location TEXT NOT NULL`
  - `capacity INTEGER NOT NULL CHECK (capacity >= 1)`
  - `price_cents INTEGER NOT NULL CHECK (price_cents >= 1)`
  - `status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'cancelled')) DEFAULT 'draft'`
  - `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`, `cancelled_at TIMESTAMPTZ NULL`
- **Validação `R01`:**
  - `name` e `location` obrigatórios não vazios; `capacity` inteiro `>= 1`; `priceCents` inteiro `>= 1` (UI aceita reais `> 0`, ex. `100,00` → `10000`); `startsAt` ISO válida estritamente no futuro (`startsAt > now`) tanto ao criar quanto ao editar.
- **Ciclo de vida `R02`/`R03`:**
  - Evento nasce `draft`. `POST /api/organizer/events/:id/publish` transita `draft -> published` (rejeita se já `cancelled` com `409 event_cancelled`, ou se `starts_at <= now` com `422`).
  - `PATCH /api/organizer/events/:id` bloqueia evento `cancelled` (`409 event_cancelled`), trava a linha com `SELECT ... FOR UPDATE` e consulta o gancho `getOccupiedSeatsCount(client, eventId)` (retorna `0` na F02 e passa a contar `pending + confirmed` na F03) para impedir `capacity < occupied` (`409 capacity_below_occupied`).
- **Vitrine pública (`GET /api/events`):** lista apenas `status = 'published'` ordenados por `starts_at ASC`, retornando `id`, `name`, `startsAt`, `location`, `capacity`, `priceCents`, `availableSeats`.
- **Isolamento estrito `R13` (`R04`):**
  - `GET /api/organizer/events`: filtra estritamente `WHERE organizer_id = $1`.
  - `GET/PATCH /api/organizer/events/:id` e `POST /api/organizer/events/:id/publish`: exigem `requireOrganizer` e verificam `event.organizer_id === req.user.id`; caso contrário retornam `403 {"error":"forbidden"}` (ou `404 {"error":"event_not_found"}`) sem retornar nenhum campo do evento.
  - Front SPA sem SSR em `/organizer/events/:eventId`: redireciona visitante para login, exibe bloqueio genérico para participante ou organizador não dono sem exibir nome, números ou ingressos.
