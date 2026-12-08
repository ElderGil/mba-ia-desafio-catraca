# Spec — F06: Check-in, Cancelamento Irreversível & Painel do Organizador

## 1. Objetivo

Completar a operação do evento na página de gestão `/organizer/events/:eventId` com check-in de ordem estrita (**R10**), cancelamento irreversível imune a respostas tardias do gateway (**R11**), painel consolidado unificando vitrine e API de parceiros (**R12**) e isolamento rigoroso por organizador (**R13**).

## 2. Decisões técnicas

- **Autorização (`R13`):**
  - Todas as rotas desta feature exigem `requireOrganizer` e verificam `event.organizer_id === req.user.id` (senão `403 {"error":"forbidden"}` sem vazar nenhum dado do evento).
- **Check-in (`POST /api/organizer/events/:eventId/checkin` — `R10`):**
  - Recebe `{ code }` (normalizado com `.trim().toUpperCase()`).
  - Avalia estritamente na ordem da lista de `R10`:
    1. Busca ingresso por `WHERE code = $1 AND event_id = $2`. Se não existir → retorna `200` (ou `422` com `message`, padronizando payload `{ ok: false, message: "Ingresso inválido para este evento" }`).
    2. Se `event.status === 'cancelled'` → `{ ok: false, message: "Evento cancelado" }`.
    3. Se `ticket.status !== 'confirmed'` → `{ ok: false, message: "Ingresso não confirmado" }`.
    4. Tenta `UPDATE tickets SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW() WHERE id = $1 AND status = 'confirmed' AND checked_in = FALSE RETURNING id`. Se `rowCount === 0` (já passou pelo check-in) → `{ ok: false, message: "Ingresso já utilizado" }`.
    5. Sucesso → `{ ok: true, message: "Entrada liberada" }`.
  - Mantém `ticket.status = 'confirmed'` (check-in altera apenas `checked_in`).
- **Cancelamento irreversível (`POST /api/organizer/events/:eventId/cancel` — `R11`):**
  - Transação única com `SELECT id, organizer_id, status FROM events WHERE id = $1 FOR UPDATE` (mesmo lock de `createPurchase`, eliminando corrida entre compra e cancelamento).
  - Rejeita se `status !== 'published'` (`409 {"error":"event_not_cancellable"}`).
  - Executa na mesma transação:
    - `UPDATE events SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1`
    - `UPDATE tickets SET status = 'refunded', updated_at = NOW() WHERE event_id = $1 AND status = 'confirmed'`
    - `UPDATE tickets SET status = 'cancelled', updated_at = NOW() WHERE event_id = $1 AND status = 'pending'`
    - `UPDATE payment_jobs SET status = 'ignored', finished_at = NOW() WHERE ticket_id IN (SELECT id FROM tickets WHERE event_id = $1) AND status IN ('queued', 'processing')`
  - `COMMIT` completa em `< 100ms` (muito abaixo dos 10 segundos exigidos). Qualquer resposta tardia do gateway (`0003`/`0004`) no worker de `F03` esbarra em `WHERE status = 'pending'` (`rowCount = 0`) e nunca altera o ingresso.
- **Painel consolidado (`GET /api/organizer/events/:eventId/dashboard` — `R12`):**
  - Query agregada única sobre `tickets WHERE event_id = $1` (incluindo vitrine e API de parceiros):
    - `confirmed`: `COUNT(*) FILTER (WHERE status = 'confirmed')` (inclui `checked_in = true`)
    - `pending`: `COUNT(*) FILTER (WHERE status = 'pending')`
    - `checkIns`: `COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in = TRUE)`
    - `availableSeats`: `0` se `event.status === 'cancelled'`, senão `GREATEST(0, event.capacity - (confirmed + pending))`
    - `revenueCents`: `COALESCE(SUM(price_cents) FILTER (WHERE status = 'confirmed'), 0)` (usa o snapshot gravado na compra; nunca soma `refunded`!)
    - `refunded`: `COUNT(*) FILTER (WHERE status = 'refunded')`
- **Interface Web (dentro de `/organizer/events/:eventId`):**
  - `EventDashboardPanel`: exibe os 6 números com rótulos claros (**Confirmados**, **Pendentes**, **Check-ins**, **Vagas disponíveis**, **Receita** formatada em `R$ X,XX`, **Estornados**) e botão "Atualizar painel".
  - `EventCheckinPanel`: campo de código + botão "Validar entrada" exibindo em destaque a mensagem exata retornada por `R10` (e aviso claro de **`Evento cancelado`** quando cancelado, mantendo o campo funcional pela lista 1→5).
  - `EventCancelPanel`: botão "Cancelar evento" (visível apenas para evento publicado) com confirmação; quando cancelado, desabilita/oculta o formulário de edição e o botão de publicar (`R11`).
