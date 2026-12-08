# Plano — F05: API de Parceiros (Contrato Fixo)

1. **Rotas da API de parceiros:** criar `api/src/routes/partner.ts` implementando `GET /api/partner/events`, `POST /api/partner/events/:eventId/purchases` e `GET /api/partner/tickets/:ticketId` dentro de um escopo Fastify encapsulado com `onRequest` de `requirePartnerApiKey` e `setErrorHandler` convertendo erro de JSON/validação em `422 {"error":"invalid_request"}`.
2. **Registro na aplicação:** registrar `partnerRoutes` em `api/src/app.ts`.
3. **Testes automatizados completos:** criar `api/test/f05-partner-api.test.ts` validando:
   - `401 unauthorized` sem chave e com chave errada nas 3 rotas (incluindo com body inválido);
   - `GET /api/partner/events` ocultando `draft` e `cancelled`, retornando array raiz com `availableSeats`;
   - Ordem de erros no `POST`: `422 invalid_request` (cartão `"123"`, e-mail inválido, campo faltando, JSON inválido) → `404 event_not_available` (inexistente, draft, cancelado) → `409 sold_out` → `202 pending`;
   - **Duas rodadas de 30 requisições HTTP simultâneas** em eventos novos com lotação 5 → exatamente `5×202` e `25×409`;
   - `GET /api/partner/tickets/:ticketId` encontrando ingresso da API e ingresso da vitrine, e retornando `404 ticket_not_found` para ID inexistente.
