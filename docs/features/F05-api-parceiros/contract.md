# Contrato — F05: API de Parceiros (Contrato Fixo)

## 1. Pré-requisitos de ambiente

- `F01`, `F02` e `F03` implementadas e aprovadas.
- Ambiente rodando via `./scripts/up.sh` em `http://localhost:3000` com `X-Api-Key: catraca-partner-dev-key-2026`.

## 2. Itens verificáveis

| Item | Verificação (comando ou efeito observável) | Resultado esperado |
|---|---|---|
| `IT-F05-01` | Chamar `GET /api/partner/events`, `POST /api/partner/events/qualquer/purchases` e `GET /api/partner/tickets/qualquer` sem `X-Api-Key` e com chave inválida (inclusive enviando `cardNumber: "123"`) | Todas as chamadas retornam `401` com `{"error":"unauthorized"}`. |
| `IT-F05-02` | Criar evento em `draft`, consultar `GET /api/partner/events`, depois publicar e consultar novamente | Em `draft` não aparece; publicado aparece em array JSON raiz com `id`, `name`, `startsAt`, `priceCents` e `availableSeats` corretos. |
| `IT-F05-03` | Testar ordem de erro em `POST /api/partner/events/:eventId/purchases`: (a) `cardNumber: "123"` em evento inexistente; (b) payload válido em evento inexistente/draft/cancelado; (c) payload válido em evento sem vaga; (d) payload válido com vaga | (a) `422 {"error":"invalid_request"}`; (b) `404 {"error":"event_not_available"}`; (c) `409 {"error":"sold_out"}`; (d) `202 {"ticketId","code","status":"pending"}`. |
| `IT-F05-04` | Disparar 30 requisições HTTP simultâneas (`xargs -P 30` / `Promise.all`) em dois eventos novos com lotação 5 (cartão `0001`) | Exatamente `5×202` e `25×409` em ambas as rodadas; em até 10s todos os 5 ingressos ficam `confirmed` e `availableSeats` é `0`. |
| `IT-F05-05` | Comprar com cartão `0004`, verificar `availableSeats` caindo enquanto `pending` e voltando após `declined`; consultar ingresso comprado pela API e ingresso criado por `createPurchase` com `participantId` via `GET /api/partner/tickets/:ticketId`; consultar ID `"inexistente"` | Consulta retorna `200 { ticketId, code, eventId, status, checkedIn }` para ambos os canais; ID inexistente retorna `404 {"error":"ticket_not_found"}`. |
| `IT-F05-06` | Executar `./scripts/gates.sh` | Typecheck, lint e testes incluindo `f05-partner-api.test.ts` passam com código `0`. |

## 3. Mapeamento PRD → Contrato

| Critério no PRD | Regras do brief | Itens do contrato |
|---|---|---|
| `CA-F05-01` | `R02`, `R05` | `IT-F05-02` |
| `CA-F05-02` | `R06`, `R07`, `R08`, `R11` | `IT-F05-01`, `IT-F05-03`, `IT-F05-04` |
| `CA-F05-03` | `R08`, `R09` | `IT-F05-05` |
| `CF-05` (`F05 -> F01`) | `R02`, `R06` | `IT-F05-01` |
| `CF-06` (`F05 -> F03`) | `R05`, `R07`, `R08` | `IT-F05-04`, `IT-F05-05` |
