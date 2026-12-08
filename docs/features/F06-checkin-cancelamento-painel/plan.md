# Plano — F06: Check-in, Cancelamento Irreversível & Painel do Organizador

1. **Serviços de domínio:** criar `api/src/services/checkin-service.ts`, `api/src/services/cancel-service.ts` e `api/src/services/dashboard-service.ts` implementando `R10`, `R11`, `R12` e verificação de ownership `R13`.
2. **Rotas HTTP:** criar `api/src/routes/organizer-operations.ts` (`POST /api/organizer/events/:eventId/checkin`, `POST /api/organizer/events/:eventId/cancel`, `GET /api/organizer/events/:eventId/dashboard`) e registrar em `api/src/app.ts`.
3. **Componentes Web:** criar `web/src/components/EventDashboardPanel.tsx`, `web/src/components/EventCheckinPanel.tsx` e `web/src/components/EventCancelPanel.tsx` e integrá-los em `web/src/pages/OrganizerEventManagePage.tsx`, bloqueando edição e republicação quando `event.status === 'cancelled'`.
4. **Testes automatizados:** criar `api/test/f06-operations.test.ts` validando:
   - Todos os 5 casos de check-in na ordem exata de `R10` (incluindo código de outro evento, evento cancelado com ingresso estornado, ingresso recusado/pendente, uso repetido e sucesso sem alterar `confirmed`);
   - Painel consolidando vendas da vitrine e da API com mudança de preço (`R$ 350,00` com 2×100 + 1×150, `Check-ins: 1`, `Confirmados: 3`);
   - Cancelamento irreversível convertendo `confirmed -> refunded` e `pending -> cancelled`, removendo da vitrine, bloqueando edição/republicação/compras e resistindo à conclusão tardia do job `0003` no worker;
   - Isolamento `R13` bloqueando Organizador B, participante e visitante nas 3 rotas.
