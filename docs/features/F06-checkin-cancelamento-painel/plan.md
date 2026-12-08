# Plano — F06: Check-in, Cancelamento Irreversível & Painel do Organizador

1. Implementar serviços de domínio em `api/src/services/organizer-operations-service.ts`:
   - `performCheckin(organizerId, eventId, code)` seguindo a ordem exata 1→5 de `R10` com update condicional atômico `WHERE checked_in = FALSE`.
   - `cancelEvent(organizerId, eventId)` sob `SELECT ... FOR UPDATE` atualizando evento, `confirmed -> refunded`, `pending -> cancelled` e `payment_jobs -> ignored` na mesma transação (`R11`).
   - `getEventDashboard(organizerId, eventId)` calculando as 6 métricas exatas de `R12` somando vitrine e API de parceiros.
2. Criar rotas `api/src/routes/organizer-operations.ts` (`POST /api/organizer/events/:eventId/checkin`, `POST /api/organizer/events/:eventId/cancel`, `GET /api/organizer/events/:eventId/dashboard`) protegidas por `requireOrganizer` + ownership (`R13`), e registrá-las em `api/src/app.ts`.
3. Criar componentes de UI na pasta `web/src/components/`:
   - `EventDashboardPanel.tsx` (Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita em BRL, Estornados).
   - `EventCheckinPanel.tsx` (campo de código + feedback exato de `R10`, recarregando o painel após check-in).
   - `EventCancelPanel.tsx` (ação de cancelamento irreversível; após cancelar, bloqueia edição/republicação na página de gestão).
4. Integrar os três componentes em `web/src/pages/OrganizerEventManagePage.tsx` (criada em `F02`).
5. Escrever testes de integração em `api/test/organizer-operations.test.ts` cobrindo:
   - todas as 5 situações de `R10` (incluindo código de outro evento, evento cancelado com ingresso estornado, pendente/recusado, duplo check-in e entrada liberada);
   - cancelamento irreversível (`R11`): `confirmed -> refunded`, `pending -> cancelled`, bloqueio de edição/republicação/compra, e persistência de `cancelled` mesmo após o worker de `F03` concluir cartão `0003`;
   - painel `R12`: receita `R$ 350,00` após alteração de preço (`2×100 + 1×150`), check-in mantendo `Confirmados`, vendas combinadas vitrine + API e receita `R$ 0,00` + `Estornados: 1` após cancelamento;
   - isolamento `R13` para outro organizador, participante e visitante.
6. Rodar `./scripts/gates.sh` e validar no ambiente `up`.
