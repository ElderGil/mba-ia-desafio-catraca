# Contrato — F05: API de Parceiros (Contrato Fixo)

## Pré-requisitos de ambiente

- `F01`, `F02` e `F03` aprovadas; ambiente no ar via `./scripts/up.sh` com `$API=http://localhost:3000` e `$KEY=catraca-partner-dev-key-2026`.

## Itens verificáveis

- **C-F05-01 (Autenticação `X-Api-Key` nas 3 rotas — CF-05):** Chamar `GET /api/partner/events`, `POST /api/partner/events/evt_x/purchases` (inclusive com corpo inválido) e `GET /api/partner/tickets/tkt_x` sem cabeçalho e com chave errada → todos respondem `401` com `{"error":"unauthorized"}`.
- **C-F05-02 (Listagem `GET /api/partner/events` — R02, R05):** Retorna `200` com array JSON na raiz contendo apenas eventos publicados e não cancelados, com chaves exatas `id`, `name`, `startsAt`, `priceCents`, `availableSeats` (exclui rascunho e cancelado).
- **C-F05-03 (Ordem de erros na compra — R02, R06, R07, R11):**
  - `cardNumber: "123"` ou e-mail inválido ou campo ausente (mesmo com `eventId` inexistente) → `422 {"error":"invalid_request"}`.
  - Evento inexistente, `draft` ou `cancelled` → `404 {"error":"event_not_available"}`.
  - Sem vaga → `409 {"error":"sold_out"}`.
  - Com vaga → `202 {"ticketId":"...","code":"...","status":"pending"}`.
- **C-F05-04 (Concorrência via HTTP — R07, CF-06):** Em dois eventos novos de lotação `5`, disparar 30 `POST /api/partner/events/$E/purchases` simultâneos → exatamente `5` respostas `202` e `25` respostas `409` (`sold_out`) em ambas as rodadas; em `<= 10s`, todos os 5 estão `confirmed` e `availableSeats` é `0`.
- **C-F05-05 (Recusa libera vaga e consulta cross-canal — R08, R09, CF-06):** Compra com `4000000000000004` ocupa vaga enquanto `pending`, passa a `declined` e libera `+1` em `availableSeats`. `GET /api/partner/tickets/:id` retorna `200 { ticketId, code, eventId, status, checkedIn }` tanto para ingresso de parceiro quanto para ingresso de participante, e `404 {"error":"ticket_not_found"}` para ID inexistente.
- **C-F05-06 (Gates verdes):** `./scripts/gates.sh` sai com código `0` passando os testes de `F05`.

## Mapeamento PRD → Contrato

| Critério no PRD | Itens do contrato |
|---|---|
| `CA-F05-01` (`R02`, `R05`) | `C-F05-02` |
| `CA-F05-02` (`R06`, `R07`, `R08`, `R11`) | `C-F05-03`, `C-F05-04`, `C-F05-05` |
| `CA-F05-03` (`R08`, `R09`) | `C-F05-05` |
| `CF-05` (`F05 -> F01`) | `C-F05-01` |
| `CF-06` (`F05 -> F03`) | `C-F05-04`, `C-F05-05`, `C-F05-06` |
