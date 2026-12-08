# Contrato — F04: Checkout na Vitrine & Meus Ingressos

## Pré-requisitos de ambiente

- `F01`, `F02` e `F03` aprovadas; ambiente no ar via `./scripts/up.sh`.

## Itens verificáveis

- **C-F04-01 (Cadastro + compra pela vitrine nasce pendente e confirma em `<= 5s` — R06, R08, R09, CF-03, CF-04):** Criar participante novo via `POST /api/auth/register` (ou UI), comprar evento publicado com `4000000000000001` via `POST /api/events/:id/purchases` → retorna `202` com `status: "pending"` e `code`; imediatamente `GET /api/me/tickets` (e `/meus-ingressos`) mostra evento, status `pendente` e código; em até 5 segundos, passa a `confirmado`.
- **C-F04-02 (Isolamento em "Meus ingressos" — R09, CF-03):** Participante A não enxerga ingressos do Participante B em `GET /api/me/tickets`, e usuário sem sessão recebe `401`.
- **C-F04-03 (Esgotado na vitrine e `409 sold_out` — R07, CF-04):** Quando vagas chegam a zero (incluindo por compra `pending` em andamento), `POST /api/events/:id/purchases` retorna `409 {"error":"sold_out"}` e a vitrine renderiza o texto exato **Ingressos esgotados**.
- **C-F04-04 (Rótulos de status em português — R09):** Confirmar que `web/src/utils/ticket-status.ts` e `MyTicketsPage.tsx` mapeiam exatamente `pending -> pendente`, `confirmed -> confirmado`, `declined -> recusado`, `cancelled -> cancelado`, `refunded -> estornado`, sem misturar `checkedIn` como status.
- **C-F04-05 (Gates verdes):** `./scripts/gates.sh` sai com código `0` passando os testes de `F04`.

## Mapeamento PRD → Contrato

| Critério no PRD | Itens do contrato |
|---|---|
| `CA-F04-01` (`R06`, `R08`, `R09`) | `C-F04-01` |
| `CA-F04-02` (`R07`) | `C-F04-03` |
| `CA-F04-03` (`R09`) | `C-F04-02`, `C-F04-04` |
| `CF-03` (`F04 -> F01`) | `C-F04-01`, `C-F04-02` |
| `CF-04` (`F04 -> F03`) | `C-F04-01`, `C-F04-03`, `C-F04-05` |
