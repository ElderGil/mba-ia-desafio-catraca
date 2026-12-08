# Plano — F03: Motor de Vagas, Compra Assíncrona & Gateway Simulado

1. Criar migration `api/src/db/migrations/003_tickets_and_payment_jobs.sql` com tabelas `tickets` e `payment_jobs`.
2. Atualizar `api/src/services/event-seats.ts` para contar `pending + confirmed` na tabela `tickets` (e `0` em eventos `cancelled`), conectando imediatamente `GET /api/events` e `PATCH /api/organizer/events/:id` (`R03`, `R05`).
3. Implementar `api/src/services/gateway-simulator.ts` com as regras dos finais `0001`–`0004` e padrão, validação `/^\d{16}$/` e suporte opcional a `GATEWAY_SPEED_MODE=fast` apenas para testes.
4. Implementar `api/src/services/purchase-service.ts` (`createPurchase`, `getTicketById`, `listTicketsByParticipant`) com `SELECT ... FOR UPDATE` na linha do evento, código único de 8 caracteres (`R09`), snapshot `price_cents` (`R03`/`R12`) e criação do registro em `payment_jobs`.
5. Implementar `api/src/services/payment-worker.ts` com `FOR UPDATE SKIP LOCKED`, execução paralela, atualização condicional `WHERE id = $1 AND status = 'pending'` (`R11`) e ciclo de vida integrado ao startup/shutdown do servidor Fastify.
6. Escrever suíte de testes em `api/test/purchase-engine.test.ts` cobrindo:
   - rejeição de rascunho e cartão inválido;
   - rajada concorrente real (`Promise.all` com 30 compras simultâneas em lotação 5, em 2 eventos distintos → exatamente `5` aceitas e `25` `sold_out`);
   - confirmação (`0001`), recusa liberando vaga (`0002`/`0004`), redução de lotação rejeitada abaixo de `pending + confirmed` (`R03`) e snapshot de preço;
   - atualização condicional ignorando ingresso já marcado como `cancelled` (`R11`).
7. Rodar `./scripts/gates.sh` e validar no ambiente `up`.
