# Spec — F02: Eventos, Vitrine Pública & Gestão do Organizador

## 1. Objetivo

Implementar o ciclo de vida de eventos (`draft` → `published`), a vitrine pública acessível sem login e a área autenticada do organizador com página de gestão por URL própria (`/organizer/events/:eventId`) e isolamento estrito entre organizadores (**R01, R02, R03 base, R04, R13**).

## 2. Decisões técnicas

- **Tabela `events` (`002_events.sql`):**
  - `id TEXT PRIMARY KEY` (formato `evt_<8 chars hex/base36>` — evita erro `22P02` para IDs arbitrários).
  - `organizer_id TEXT NOT NULL REFERENCES users(id)`.
  - `name TEXT NOT NULL`, `starts_at TIMESTAMPTZ NOT NULL`, `location TEXT NOT NULL`.
  - `capacity INTEGER NOT NULL CHECK (capacity >= 1)`.
  - `price_cents INTEGER NOT NULL CHECK (price_cents > 0)`.
  - `status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled'))`.
  - `cancelled_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
- **Regras de validação (`R01`, `R02`, `R03`):**
  - `name` e `location` obrigatórios não vazios; `capacity` inteiro `>= 1`; `priceCents` inteiro `> 0`.
  - `startsAt` deve ser data ISO válida estritamente no futuro (`new Date(startsAt).getTime() > Date.now()`) na criação e na edição.
  - Todo evento nasce `draft`. Publicar (`POST /api/organizer/events/:eventId/publish`) só permite transição `draft -> published` (rejeita `cancelled` com `409`).
  - Edição (`PATCH /api/organizer/events/:eventId`) rejeita evento `cancelled` com `409` e consulta `getOccupiedSeatsCount(client, eventId)` sob `SELECT ... FOR UPDATE` para bloquear redução de lotação abaixo das vagas ocupadas (`R03`, gancho consumido e completado em `F03`).
- **Isolamento (`R13`):**
  - `GET /api/organizer/events` filtra estritamente por `organizer_id = req.user.id`.
  - `GET/PATCH /api/organizer/events/:eventId` e `POST .../publish` exigem `requireOrganizer` e verificam `event.organizer_id === req.user.id`; caso contrário retornam `403 {"error":"forbidden"}` sem retornar nenhum campo do evento.
  - No front, `/organizer` e `/organizer/events/:eventId` verificam sessão e exibem tela de acesso negado/redirect para visitante, participante ou outro organizador sem renderizar dados do evento.
- **Vitrine pública (`R02`):**
  - `GET /api/events` (público, sem login) lista exclusivamente eventos com `status = 'published'`, trazendo `id`, `name`, `startsAt`, `location`, `priceCents`, `capacity` e `availableSeats` (calculado via `getOccupiedSeatsCount`).
