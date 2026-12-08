# Spec — F06: Check-in, Cancelamento Irreversível & Painel do Organizador

## Decisões técnicas

- **Autorização e ownership (`R13`):**
  - Todas as rotas (`POST /api/organizer/events/:eventId/checkin`, `POST /api/organizer/events/:eventId/cancel`, `GET /api/organizer/events/:eventId/dashboard`) passam por `requireOrganizer` e verificam `event.organizer_id === req.user.id` (`403 {"error":"forbidden"}` para outro organizador, `404` se inexistente, sem vazar dados).
- **Check-in (`POST /api/organizer/events/:eventId/checkin` — `R10`):**
  - Recebe `{ code }` (normalizado com `.trim().toUpperCase()`).
  - Avalia em transação, **rigorosamente nesta ordem**:
    1. Ingresso não encontrado com `code = $1 AND event_id = $2` → `200 { allowed: false, code: "invalid_ticket", message: "Ingresso inválido para este evento" }`.
    2. Evento com `status === 'cancelled'` → `200 { allowed: false, code: "event_cancelled", message: "Evento cancelado" }`.
    3. Ingresso com `status !== 'confirmed'` → `200 { allowed: false, code: "not_confirmed", message: "Ingresso não confirmado" }`.
    4. Update condicional atômico `UPDATE tickets SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW() WHERE id = $1 AND status = 'confirmed' AND checked_in = FALSE` — se `rowCount === 0` (já utilizado) → `200 { allowed: false, code: "already_checked_in", message: "Ingresso já utilizado" }`.
    5. Se `rowCount === 1` → `200 { allowed: true, code: "allowed", message: "Entrada liberada" }`.
  - Mantém o status do ingresso como `confirmed` (não altera `status`; `checked_in` é coluna booleana à parte).
- **Cancelamento irreversível (`POST /api/organizer/events/:eventId/cancel` — `R11`):**
  - Executa em transação única sob `SELECT * FROM events WHERE id = $1 FOR UPDATE` (mesmo lock do `createPurchase` de `F03`):
    - Rejeita se `status === 'draft'` (`409 {"error":"event_not_published"}`) ou já `cancelled` (`409 {"error":"event_already_cancelled"}`).
    - `UPDATE events SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1`.
    - `UPDATE tickets SET status = 'refunded', updated_at = NOW() WHERE event_id = $1 AND status = 'confirmed'`.
    - `UPDATE tickets SET status = 'cancelled', updated_at = NOW() WHERE event_id = $1 AND status = 'pending'`.
    - `UPDATE payment_jobs SET status = 'ignored', finished_at = NOW() WHERE ticket_id IN (SELECT id FROM tickets WHERE event_id = $1) AND status IN ('queued', 'processing')`.
    - `COMMIT` (execução em milissegundos, muito abaixo do limite de 10s).
  - Respostas tardias do gateway (worker `F03`) usam `WHERE id = $1 AND status = 'pending'` e portanto nunca sobrescrevem `cancelled` nem `refunded`.
- **Painel consolidado (`GET /api/organizer/events/:eventId/dashboard` — `R05`, `R12`):**
  - Agrega **todos** os ingressos do evento (vitrine + API de parceiros):
    - `confirmed`: `COUNT(*) FILTER (WHERE status = 'confirmed')` (inclui `checked_in = true`)
    - `pending`: `COUNT(*) FILTER (WHERE status = 'pending')`
    - `checkedIn`: `COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in = TRUE)`
    - `availableSeats`: `0` se `event.status === 'cancelled'`, senão `Math.max(0, event.capacity - (confirmed + pending))`
    - `revenueCents`: `COALESCE(SUM(price_cents) FILTER (WHERE status = 'confirmed'), 0)` (nunca soma `refunded`/`cancelled`/`pending`/`declined`)
    - `refunded`: `COUNT(*) FILTER (WHERE status = 'refunded')`
- **Integração na UI (`/organizer/events/:eventId`):**
  - Renderiza os componentes `EventDashboardPanel` (com os 6 rótulos exatos de `R12` e receita em BRL `R$ X,XX`), `EventCheckinPanel` (exibindo exatamente a mensagem de `R10` + aviso de evento cancelado quando aplicável) e `EventCancelPanel` (botão de cancelar disponível apenas para evento publicado; em evento cancelado desabilita/oculta edição e republicação).
