# Plano — F04: Checkout na Vitrine & Meus Ingressos

1. **Rotas HTTP de participante:** criar `api/src/routes/storefront-purchases.ts` (`POST /api/events/:eventId/purchases` e `GET /api/me/tickets`) e registrar em `api/src/app.ts`.
2. **Checkout na vitrine:** criar componente `web/src/components/BuyTicketForm.tsx` e integrá-lo em `web/src/pages/ShowcasePage.tsx` (exibindo `Ingressos esgotados` quando `availableSeats === 0` ou resposta `409`, redirecionando para `/meus-ingressos` após `202`).
3. **Tela "Meus ingressos":** criar `web/src/pages/MyTicketsPage.tsx` com tabela/cards exibindo nome do evento, rótulo de status em português (`pendente`/`confirmado`/`recusado`/`cancelado`/`estornado`) e código único, e registrar rota `/meus-ingressos` em `web/src/App.tsx` e menu de navegação.
4. **Testes automatizados:** criar `api/test/f04-storefront-checkout.test.ts` cobrindo compra autenticada (`202 pending` → `confirmed`), isolamento entre participantes em `/api/me/tickets`, `409 sold_out` quando lotado e rejeição de cartão inválido (`422`) e organizador/visitante.
