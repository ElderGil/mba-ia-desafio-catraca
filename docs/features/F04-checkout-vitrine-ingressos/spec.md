# Spec — F04: Checkout na Vitrine & Meus Ingressos

## 1. Objetivo

Entregar o fluxo completo de compra do participante pela interface web na vitrine e a tela "Meus ingressos" (`/meus-ingressos`), conectando a autenticação de participante (`F01`) ao motor de compra assíncrona (`F03`) (**R06, R07, R08, R09**).

## 2. Decisões técnicas

- **Rotas da API:**
  - `POST /api/events/:eventId/purchases` (exige `requireParticipant`):
    - Valida `{ cardNumber }` com `/^\d{16}$/` (retorna `422 {"error":"invalid_request"}` se inválido).
    - Chama `createPurchase({ eventId, participantId: req.user.id, buyerEmail: req.user.email, cardNumber })` de `F03`.
    - Retorna `202` com `{ ticketId, code, status: "pending", eventId, priceCents }` sem esperar o gateway.
    - Erros mapeados: `404 {"error":"event_not_available"}` se evento inexistente/rascunho/cancelado; `409 {"error":"sold_out"}` se sem vaga.
  - `GET /api/me/tickets` (exige `requireParticipant`):
    - Retorna os ingressos exclusivamente do participante autenticado (`WHERE participant_id = req.user.id ORDER BY created_at DESC`), contendo `ticketId`, `eventId`, `eventName`, `eventStartsAt`, `eventLocation`, `status`, `code`, `priceCents`, `checkedIn`.
- **Interface Web:**
  - Na vitrine (`/`):
    - Quando `availableSeats === 0`, exibe o texto exato **`Ingressos esgotados`** no lugar do botão/formulário de compra.
    - Para participante autenticado com vaga disponível, exibe ação "Comprar ingresso" com campo de número do cartão (16 dígitos) e envio para `POST /api/events/:eventId/purchases`.
    - Se a resposta for `409` (`sold_out`), exibe o texto exato **`Ingressos esgotados`** e atualiza a vitrine.
    - Se a resposta for `202`, redireciona imediatamente para `/meus-ingressos` para que o ingresso seja visto inicialmente com rótulo **`pendente`** antes da confirmação em até 5 segundos (ao recarregar a página).
    - Para visitante não autenticado, direciona para login/cadastro antes da compra.
  - Em `/meus-ingressos` (link "Meus ingressos" na navegação do participante):
    - Exibe para cada ingresso: nome do evento, rótulo de status em português (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e código único (`code`).
    - Inclui botão "Atualizar" (além de funcionar com F5/reload normal da página).
