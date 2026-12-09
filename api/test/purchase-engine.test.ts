import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { loadConfig, type AppConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { runSeed } from '../src/db/seed.js';
import { getOccupiedSeatsCount } from '../src/services/event-seats.js';
import {
  createEvent,
  EventConflictError,
  publishOrganizerEvent,
  updateOrganizerEvent,
} from '../src/services/event-service.js';
import { evaluateSimulatedCard } from '../src/services/gateway-simulator.js';
import { PaymentWorker } from '../src/services/payment-worker.js';
import {
  createPurchase,
  EventNotAvailableError,
  getTicketById,
  InvalidPurchaseRequestError,
  SoldOutError,
} from '../src/services/purchase-service.js';

function futureIso(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
}

async function waitForStatus(
  pool: Pool,
  ticketId: string,
  expected: string,
  timeoutMs = 5000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const t = await getTicketById(pool, ticketId);
    if (t?.status === expected) return t.status;
    await new Promise((r) => setTimeout(r, 50));
  }
  const latest = await getTicketById(pool, ticketId);
  return latest?.status ?? 'missing';
}

describe('F03 — Motor de Vagas, Compra Assíncrona e Gateway Simulado', () => {
  let pool: Pool;
  let config: AppConfig;
  let worker: PaymentWorker;

  beforeAll(async () => {
    config = loadConfig();
    pool = createPool(config.databaseUrl);
    await runMigrations(pool);
    await runSeed(pool);
    worker = new PaymentWorker(pool, 40);
    worker.start();
  });

  afterAll(async () => {
    await worker.stop();
    await pool.end();
  });

  it('calibra gateway simulado padrão respeitando 2-5s (0001/0002/outros) e 30-40s (0003/0004) (R08)', () => {
    const defaultCfg = {};
    const c1 = evaluateSimulatedCard('4000000000000001', defaultCfg);
    expect(c1.outcome).toBe('approved');
    expect(c1.delayMs).toBeGreaterThanOrEqual(2000);
    expect(c1.delayMs).toBeLessThanOrEqual(5000);

    const c2 = evaluateSimulatedCard('4000000000000002', defaultCfg);
    expect(c2.outcome).toBe('declined');
    expect(c2.delayMs).toBeGreaterThanOrEqual(2000);
    expect(c2.delayMs).toBeLessThanOrEqual(5000);

    const c3 = evaluateSimulatedCard('4000000000000003', defaultCfg);
    expect(c3.outcome).toBe('approved');
    expect(c3.delayMs).toBeGreaterThanOrEqual(30000);
    expect(c3.delayMs).toBeLessThanOrEqual(40000);

    const c4 = evaluateSimulatedCard('4000000000000004', defaultCfg);
    expect(c4.outcome).toBe('declined');
    expect(c4.delayMs).toBeGreaterThanOrEqual(30000);
    expect(c4.delayMs).toBeLessThanOrEqual(40000);

    const cOther = evaluateSimulatedCard('4000000000009999', defaultCfg);
    expect(cOther.outcome).toBe('declined');
    expect(cOther.delayMs).toBeGreaterThanOrEqual(2000);
    expect(cOther.delayMs).toBeLessThanOrEqual(5000);
  });

  it('rejeita rascunho e cartão inválido, ocupa vaga imediatamente, valida R03 e libera vaga em recusa (R03, R05, R06, R08, CF-02)', async () => {
    const draft = await createEvent(pool, 'usr_org_a', {
      name: 'Evento F03 Fluxo',
      startsAt: futureIso(20),
      location: 'Bar Teste',
      capacity: 2,
      priceCents: 10000,
    });

    // Rejeita cartão sem 16 dígitos antes de criar ingresso
    await expect(
      createPurchase(pool, config, {
        eventId: draft.id,
        participantId: null,
        buyerEmail: 'a@example.com',
        cardNumber: '123',
      }),
    ).rejects.toBeInstanceOf(InvalidPurchaseRequestError);

    // Rejeita rascunho
    await expect(
      createPurchase(pool, config, {
        eventId: draft.id,
        participantId: null,
        buyerEmail: 'a@example.com',
        cardNumber: '4000000000000001',
      }),
    ).rejects.toBeInstanceOf(EventNotAvailableError);

    await publishOrganizerEvent(pool, 'usr_org_a', draft.id);

    // Compra 1: 0001 (aprovado)
    const t1 = await createPurchase(pool, config, {
      eventId: draft.id,
      participantId: 'usr_part_1',
      buyerEmail: 'participante@catraca.dev',
      cardNumber: '4000000000000001',
    });
    expect(t1.status).toBe('pending');
    expect(t1.code).toHaveLength(8);
    expect(t1.priceCents).toBe(10000);

    // Compra 2: 0004 (recusado lento)
    const t2 = await createPurchase(pool, config, {
      eventId: draft.id,
      participantId: null,
      buyerEmail: 'lento@example.com',
      cardNumber: '4000000000000004',
    });
    expect(t2.status).toBe('pending');

    // Enquanto t2 está pending, 2 vagas ocupadas -> 3ª compra dá sold_out
    expect(await getOccupiedSeatsCount(pool, draft.id)).toBe(2);
    await expect(
      createPurchase(pool, config, {
        eventId: draft.id,
        participantId: null,
        buyerEmail: 'extra@example.com',
        cardNumber: '4000000000000001',
      }),
    ).rejects.toBeInstanceOf(SoldOutError);

    // Reduzir lotação abaixo de vagas ocupadas (2 -> 1) é rejeitado (R03)
    await expect(
      updateOrganizerEvent(pool, 'usr_org_a', draft.id, { capacity: 1 }),
    ).rejects.toBeInstanceOf(EventConflictError);

    // Espera t1 confirmar e t2 recusar
    expect(await waitForStatus(pool, t1.ticketId, 'confirmed')).toBe('confirmed');
    expect(await waitForStatus(pool, t2.ticketId, 'declined')).toBe('declined');

    // Recusa liberou a vaga (ocupadas = 1)
    expect(await getOccupiedSeatsCount(pool, draft.id)).toBe(1);

    // Mudar preço para 15000 e aumentar lotação para 3 -> nova compra grava 15000 sem mudar t1
    await updateOrganizerEvent(pool, 'usr_org_a', draft.id, { capacity: 3, priceCents: 15000 });
    const t3 = await createPurchase(pool, config, {
      eventId: draft.id,
      participantId: null,
      buyerEmail: 'novo@example.com',
      cardNumber: '4000000000000001',
    });
    expect(t3.priceCents).toBe(15000);

    const pricesRes = await pool.query<{ id: string; price_cents: number }>(
      'SELECT id, price_cents FROM tickets WHERE id = ANY($1)',
      [[t1.ticketId, t3.ticketId]],
    );
    const byId = new Map(pricesRes.rows.map((r) => [r.id, r.price_cents]));
    expect(byId.get(t1.ticketId)).toBe(10000);
    expect(byId.get(t3.ticketId)).toBe(15000);
  });

  it('garante exatamente 5 aceitas e 25 sold_out em 2 rodadas de 30 compras simultâneas com lotação 5 (R07)', async () => {
    for (let round = 1; round <= 2; round++) {
      const evt = await createEvent(pool, 'usr_org_a', {
        name: `Evento Concorrência Rodada ${round}`,
        startsAt: futureIso(25),
        location: 'Arena Teste',
        capacity: 5,
        priceCents: 1000,
      });
      await publishOrganizerEvent(pool, 'usr_org_a', evt.id);

      const results = await Promise.allSettled(
        Array.from({ length: 30 }, (_, idx) =>
          createPurchase(pool, config, {
            eventId: evt.id,
            participantId: null,
            buyerEmail: `r${round}-${idx}@example.com`,
            cardNumber: '4000000000000001',
          }),
        ),
      );

      const accepted = results.filter((r) => r.status === 'fulfilled');
      const soldOut = results.filter(
        (r) => r.status === 'rejected' && r.reason instanceof SoldOutError,
      );

      expect(accepted).toHaveLength(5);
      expect(soldOut).toHaveLength(25);
      expect(await getOccupiedSeatsCount(pool, evt.id)).toBe(5);

      // Todos os 5 confirmam em paralelo rapidamente
      for (const item of accepted) {
        if (item.status === 'fulfilled') {
          expect(await waitForStatus(pool, item.value.ticketId, 'confirmed', 5000)).toBe('confirmed');
        }
      }
    }
  });

  it('não sobrescreve ingresso já cancelado quando resposta tardia do gateway chega (R11)', async () => {
    const evt = await createEvent(pool, 'usr_org_a', {
      name: 'Evento Cancelamento Tardio F03',
      startsAt: futureIso(20),
      location: 'Bar Tardio',
      capacity: 5,
      priceCents: 5000,
    });
    await publishOrganizerEvent(pool, 'usr_org_a', evt.id);

    // Cartão 0003 (aprovado lento)
    const tSlow = await createPurchase(pool, config, {
      eventId: evt.id,
      participantId: null,
      buyerEmail: 'tardio@example.com',
      cardNumber: '4000000000000003',
    });

    // Simula cancelamento do evento antes da resposta do gateway (F06 fará isso em transação)
    await pool.query(`UPDATE tickets SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [
      tSlow.ticketId,
    ]);

    // Aguarda além do delay lento em modo teste (700ms -> espera 1200ms)
    await new Promise((r) => setTimeout(r, 1200));

    const finalTicket = await getTicketById(pool, tSlow.ticketId);
    expect(finalTicket?.status).toBe('cancelled');
  });
});
