# Plano — F02: Eventos, Vitrine Pública & Gestão do Organizador

1. Adicionar migration `api/src/db/migrations/002_events.sql` criando a tabela `events` com índices por `organizer_id` e `status`.
2. Criar serviço `api/src/services/event-seats.ts` exportando `getOccupiedSeatsCount(client, eventId)` e `computeAvailableSeats(event, occupied)` como ponto limpo de extensão para `F03`.
3. Implementar `api/src/services/event-service.ts` e `api/src/routes/events.ts` (`GET /api/events`, `GET/POST /api/organizer/events`, `GET/PATCH /api/organizer/events/:eventId`, `POST /api/organizer/events/:eventId/publish`) aplicando `R01`, `R02`, `R03`, `R04` e `R13`.
4. Criar telas no `web/`:
   - `ShowcasePage.tsx` (`/`): vitrine pública listando apenas eventos publicados com nome, data, local, preço em BRL e vagas disponíveis.
   - `OrganizerEventsPage.tsx` (`/organizer`): lista apenas eventos do organizador logado + formulário de criação de evento.
   - `OrganizerEventManagePage.tsx` (`/organizer/events/:eventId`): página com URL própria (`R04`) com edição, publicação e espaços estruturados para painel, check-in e cancelamento da `F06`.
5. Proteger rotas `/organizer` e `/organizer/events/:eventId` no front e na API contra visitante, participante e outro organizador (`R13`).
6. Escrever testes de integração em `api/test/events.test.ts` cobrindo `R01`, `R02`, `R03`, `R04`, `R13` e `CF-01`.
7. Rodar `./scripts/gates.sh` e smoke test com `./scripts/up.sh`.
