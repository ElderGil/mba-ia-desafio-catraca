# Plano — F02: Eventos, Vitrine Pública & Gestão do Organizador

1. **Migration SQL:** criar `002_events.sql` definindo a tabela `events` e índice em `(organizer_id, created_at)` e `(status, starts_at)`.
2. **Serviço de vagas extensível:** criar `api/src/services/seat-counter.ts` exportando `getOccupiedSeatsCount(client, eventId)` (retorna `0` na Wave 2 e será conectado à tabela `tickets` na Wave 3 / `F03`).
3. **Serviço e rotas de eventos:** implementar `api/src/services/event-service.ts`, `api/src/routes/public-events.ts` (`GET /api/events`) e `api/src/routes/organizer-events.ts` (`GET/POST /api/organizer/events`, `GET/PATCH /api/organizer/events/:eventId`, `POST /api/organizer/events/:eventId/publish`).
4. **Interface web:**
   - Vitrine pública (`/`) listando eventos publicados (preço formatado em `R$`, data, local, vagas disponíveis).
   - Área do organizador (`/organizer`) com formulário de criação e lista somente dos próprios eventos com link para `/organizer/events/:eventId`.
   - Página de gestão (`/organizer/events/:eventId`) com edição (nome, data futura, local, lotação, preço em reais), botão publicar e área reservada para painel/check-in/cancelamento (`F06`), bloqueando acesso indevido (`R13`).
5. **Testes automatizados:** criar `api/test/f02-events.test.ts` validando R01, R02, R03 (aumento e edição de preço), R04 e R13 (organizador B, participante e visitante bloqueados sem vazamento).
