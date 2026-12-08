# Plano — F05: API de Parceiros (Contrato Fixo)

1. Criar plugin isolado `api/src/routes/partner.ts` com `onRequest` aplicando `requirePartnerApiKey` (`F01`) e `setErrorHandler` escopado convertendo erro de JSON mal formado em `422 {"error":"invalid_request"}`.
2. Implementar as três rotas do contrato fixo:
   - `GET /api/partner/events` usando consulta de eventos publicados + `availableSeats` de `F03`.
   - `POST /api/partner/events/:eventId/purchases` com validação manual explícita na ordem `401 -> 422 -> 404 -> 409 -> 202` delegando para `createPurchase` (`F03`).
   - `GET /api/partner/tickets/:ticketId` delegando para `getTicketById` (`F03`) e devolvendo `404 {"error":"ticket_not_found"}` quando ausente.
3. Registrar o plugin `partnerRoutes` em `api/src/app.ts`.
4. Escrever suíte de testes de contrato e concorrência em `api/test/partner.test.ts` cobrindo:
   - `401 unauthorized` sem chave e com chave errada nas 3 rotas (inclusive com corpo inválido);
   - `422 invalid_request` (cartão `"123"`, e-mail inválido, campo faltando, JSON quebrado) antes do `404`;
   - `404 event_not_available` (inexistente, rascunho, cancelado) e `404 ticket_not_found`;
   - `GET /api/partner/events` formato exato e `availableSeats` dinâmico;
   - rajada HTTP real de 30 `POST` simultâneos em lotação 5 (em 2 eventos) resultando exatamente em `5×202` e `25×409 sold_out`;
   - consulta em `GET /api/partner/tickets/:id` de ingresso comprado fora da API de parceiros (canal vitrine).
5. Rodar `./scripts/gates.sh` e testar via `curl` contra `./scripts/up.sh`.
