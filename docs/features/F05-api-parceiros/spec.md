# Spec — F05: API de Parceiros (Contrato Fixo)

## 1. Objetivo

Expor as três rotas públicas de contrato fixo da API de parceiros consumindo a autenticação `X-Api-Key` de `F01` e o motor transacional de ingressos e vagas de `F03` (**R02, R05, R06, R07, R08, R11**).

## 2. Decisões técnicas

- **Prefixo e autenticação (`requirePartnerApiKey`):**
  - Aplicado como `onRequest` / `preHandler` antes de qualquer validação de payload em todas as 3 rotas `/api/partner/*`.
  - Sem cabeçalho `X-Api-Key` ou com chave diferente de `PARTNER_API_KEY`: retorna `401` com `{"error":"unauthorized"}` (inclusive se o corpo JSON estiver inválido).
- **Ordem estrita de validação em `POST /api/partner/events/:eventId/purchases`:**
  1. `X-Api-Key` ausente ou inválida → `401 {"error":"unauthorized"}`.
  2. Corpo ausente/JSON malformado, `buyerEmail` ausente ou e-mail malformado (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`), `cardNumber` ausente ou fora de `/^\d{16}$/` → `422 {"error":"invalid_request"}` (tratando explicitamente erro de parsing JSON do Fastify para retornar `422` em vez de `400`).
  3. Evento inexistente, `draft` ou `cancelled` → `404 {"error":"event_not_available"}`.
  4. Sem vaga disponível (`occupied >= capacity`) → `409 {"error":"sold_out"}`.
  5. Sucesso → `202` com exatamente `{ "ticketId": "...", "code": "...", "status": "pending" }`. Compras pela API gravam `participant_id = NULL`.
- **Listagem `GET /api/partner/events`:**
  - Retorna `200` com array JSON na raiz contendo apenas eventos com `status = 'published'`, cada item com:
    `{ "id", "name", "startsAt", "priceCents", "availableSeats" }`.
- **Consulta `GET /api/partner/tickets/:ticketId`:**
  - Busca por `id` (tipo `TEXT`, evitando erro `22P02` em IDs arbitrários) sem restringir canal de venda (enxerga compras da API e da vitrine).
  - Não encontrado → `404 {"error":"ticket_not_found"}`.
  - Encontrado → `200` com `{ "ticketId", "code", "eventId", "status", "checkedIn" }`.
