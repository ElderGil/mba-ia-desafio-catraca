# Plano — F04: Checkout na Vitrine & Meus Ingressos

1. Implementar `api/src/routes/storefront-purchases.ts` (`POST /api/events/:eventId/purchases`) e `api/src/routes/my-tickets.ts` (`GET /api/me/tickets`) reutilizando `requireParticipant` (`F01`) e `createPurchase` / `listTicketsByParticipant` (`F03`), e registrá-las em `api/src/app.ts`.
2. Criar utilitário de rótulos de status em português (`web/src/utils/ticket-status.ts`) seguindo fielmente a tabela do brief (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`).
3. Criar componente de checkout `web/src/components/BuyTicketForm.tsx` na vitrine (`ShowcasePage.tsx`), garantindo:
   - exibição exata de **Ingressos esgotados** quando `availableSeats === 0` ou em resposta `409 sold_out`;
   - redirecionamento imediato para `/meus-ingressos` ao receber `202`.
4. Criar página `web/src/pages/MyTicketsPage.tsx` e registrar rota `/meus-ingressos` + link "Meus ingressos" no menu de participante em `web/src/App.tsx`.
5. Escrever testes de integração em `api/test/storefront-purchases.test.ts` cobrindo cadastro → compra (`202 pending`) → confirmação (`confirmed`), `409 sold_out`, isolamento de `GET /api/me/tickets` entre participantes e `CF-03`/`CF-04`.
6. Rodar `./scripts/gates.sh` e validar no ambiente `up`.
