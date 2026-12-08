# Spec — F04: Checkout na Vitrine & Meus Ingressos

## Decisões técnicas

- **Rotas da API (`api/src/routes/storefront-purchases.ts`, `api/src/routes/my-tickets.ts`):**
  - `POST /api/events/:eventId/purchases` (protegida por `requireParticipant`):
    - Recebe `{ cardNumber }` (16 dígitos); usa `req.user.id` e `req.user.email`.
    - Delega para `createPurchase` de `F03`.
    - Respostas: `202 { ticketId, code, status: "pending" }`, `422 { error: "invalid_request" }`, `404 { error: "event_not_available" }`, `409 { error: "sold_out" }`.
  - `GET /api/me/tickets` (protegida por `requireParticipant`):
    - Retorna lista de ingressos do participante logado (`WHERE participant_id = req.user.id ORDER BY created_at DESC`), cada um contendo `ticketId`, `code`, `status`, `checkedIn`, `priceCents`, `eventId`, `eventName`, `eventStartsAt`, `eventLocation`.
- **Interface da Vitrine (`web/src/pages/ShowcasePage.tsx` + `web/src/components/BuyTicketDialog.tsx`):**
  - Quando `availableSeats === 0`: exibe exatamente **`Ingressos esgotados`** no lugar do botão de compra (`R07`).
  - Quando há vaga e usuário é visitante: botão "Entrar para comprar" leva ao login/cadastro.
  - Quando há vaga e usuário é participante: abre formulário de cartão (16 dígitos) para compra de 1 ingresso; se a API retornar `409 sold_out` em corrida, exibe exatamente **`Ingressos esgotados`** e atualiza a vitrine; ao receber `202`, redireciona imediatamente para `/meus-ingressos` para que o rótulo **`pendente`** fique visível antes da confirmação em até 5s (`R06`, `R08`, `R09`).
- **Página "Meus ingressos" (`web/src/pages/MyTicketsPage.tsx`, rota `/meus-ingressos`):**
  - Acessível apenas a participante autenticado.
  - Exibe nome do evento, rótulo exato em português conforme tabela do brief (`pending` → `pendente`, `confirmed` → `confirmado`, `declined` → `recusado`, `cancelled` → `cancelado`, `refunded` → `estornado`) e o código único do ingresso (`R09`).
  - Recarregar a página reflete o novo status gravado no Postgres pelo worker de `F03`.
