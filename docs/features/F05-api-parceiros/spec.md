# Spec — F05: API de Parceiros (Contrato Fixo)

## Decisões técnicas

- **Autenticação obrigatória (`X-Api-Key`) antes de qualquer parse/validação:**
  - Todas as rotas `/api/partner/*` registram hook `onRequest` com `requirePartnerApiKey` (de `F01`), garantindo que ausência ou chave inválida responda `401 {"error":"unauthorized"}` **antes** mesmo de o Fastify fazer parse de JSON inválido no corpo.
- **Ordem estrita de validação em `POST /api/partner/events/:eventId/purchases`:**
  1. `401 {"error":"unauthorized"}` — `X-Api-Key` ausente ou inválida.
  2. `422 {"error":"invalid_request"}` — JSON mal formado (tratado em error handler escopado do plugin `/api/partner`), campo faltando (`buyerEmail` ou `cardNumber`), e-mail mal formado (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`) ou `cardNumber` diferente de 16 dígitos (`/^\d{16}$/`).
  3. `404 {"error":"event_not_available"}` — evento inexistente, `draft` ou `cancelled`.
  4. `409 {"error":"sold_out"}` — sem vaga disponível (`pending + confirmed >= capacity`, protegido por `SELECT ... FOR UPDATE` em `F03`).
  5. `202 {"ticketId":"...","code":"...","status":"pending"}` — ingresso criado sem vínculo a participante (`participant_id = NULL`).
- **`GET /api/partner/events`:**
  - Retorna `200` com array JSON na raiz contendo apenas eventos `published` (exclui `draft` e `cancelled`), cada objeto com exatamente:
    `{ id, name, startsAt, priceCents, availableSeats }`.
- **`GET /api/partner/tickets/:ticketId`:**
  - Consulta qualquer ingresso em `tickets` (criado por parceiro ou pela vitrine).
  - Se não existir → `404 {"error":"ticket_not_found"}` (IDs `TEXT`, nunca estoura `22P02`).
  - Se existir → `200 { ticketId, code, eventId, status, checkedIn }`.
