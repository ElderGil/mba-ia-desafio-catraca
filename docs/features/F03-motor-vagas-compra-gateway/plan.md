# Plano — F03: Motor de Vagas, Compra Assíncrona & Gateway Simulado

1. **Migration SQL:** criar `003_tickets_and_payments.sql` com `tickets`, `payment_jobs` e índices `(event_id, status)`, `(participant_id, created_at)`, `(status, run_after)`.
2. **Conectar contador real de vagas:** atualizar `api/src/services/seat-counter.ts` para consultar `tickets` (`pending` + `confirmed`) e retornar `0` vagas disponíveis para eventos cancelados (`R05`), ativando automaticamente o bloqueio de redução de lotação (`R03`) em `event-service.ts`.
3. **Gateway simulado e worker:** implementar `api/src/services/gateway-simulator.ts` (regras `0001`–`0004` + fallback, validação `/^\d{16}$/`) e `api/src/services/payment-worker.ts` (claim via `FOR UPDATE SKIP LOCKED`, execução concorrente, `UPDATE tickets ... WHERE status = 'pending'`, start/stop limpos no ciclo de vida da API).
4. **Motor de compra atômico:** implementar `api/src/services/purchase-service.ts` (`createPurchase`, `getTicketById`, `listParticipantTickets`) usando `SELECT ... FOR UPDATE` na linha do evento, geração de código único de 8 caracteres e snapshot de `price_cents`.
5. **Testes automatizados completos:** criar `api/test/f03-purchase-engine.test.ts` testando:
   - Rejeição em `draft`, rejeição de cartão != 16 dígitos, criação `pending` imediata com snapshot `price_cents`;
   - **Duas rodadas de 30 chamadas simultâneas** em eventos novos com lotação 5 → exatamente `5` aceitas e `25` `SoldOutError`;
   - Aprovação `0001`, recusa `0002`/`0004`/outro liberando vaga;
   - Bloqueio de redução de lotação abaixo de `pending + confirmed` (`R03`) e permissão de aumento;
   - Imunidade do worker: ingresso já marcado `cancelled` não muda quando o job `0003` conclui.
