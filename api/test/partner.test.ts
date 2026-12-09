import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { runSeed } from '../src/db/seed.js';
import { createEvent, publishOrganizerEvent } from '../src/services/event-service.js';
import { createPurchase } from '../src/services/purchase-service.js';

interface PartnerEventItem {
  id: string;
  name: string;
  startsAt: string;
  priceCents: number;
  availableSeats: number;
}

interface PartnerTicketResponse {
  ticketId: string;
  code: string;
  eventId: string;
  status: string;
  checkedIn: boolean;
}

function futureIso(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
}

async function waitForPartnerTicketStatus(
  app: FastifyInstance,
  apiKey: string,
  ticketId: string,
  expected: string,
  timeoutMs = 5000,
): Promise<PartnerTicketResponse> {
  const deadline = Date.now() + timeoutMs;
  let lastBody: PartnerTicketResponse | null = null;
  while (Date.now() < deadline) {
    const res = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${ticketId}`,
      headers: { 'x-api-key': apiKey },
    });
    if (res.statusCode === 200) {
      const body = res.json<PartnerTicketResponse>();
      lastBody = body;
      if (body.status === expected) {
        return body;
      }
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(
    `Ticket ${ticketId} não atingiu status "${expected}" dentro de ${timeoutMs}ms (último: ${lastBody?.status ?? 'none'})`,
  );
}

describe('F05 — API de Parceiros (Contrato Fixo)', () => {
  let pool: Pool;
  let config: AppConfig;
  let app: FastifyInstance;
  let baseUrl: string;

  beforeAll(async () => {
    config = loadConfig();
    pool = createPool(config.databaseUrl);
    await runMigrations(pool);
    await runSeed(pool);
    app = await buildApp({ pool, config });
    baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('rejeita 401 unauthorized sem X-Api-Key e com chave errada nas 3 rotas, antes do parse de JSON (CF-05)', async () => {
    const wrongHeaders = { 'x-api-key': 'chave-incorreta' };

    // GET /api/partner/events
    const eventsNoKey = await app.inject({ method: 'GET', url: '/api/partner/events' });
    expect(eventsNoKey.statusCode).toBe(401);
    expect(eventsNoKey.json()).toEqual({ error: 'unauthorized' });

    const eventsWrongKey = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: wrongHeaders,
    });
    expect(eventsWrongKey.statusCode).toBe(401);
    expect(eventsWrongKey.json()).toEqual({ error: 'unauthorized' });

    // POST /api/partner/events/:eventId/purchases — inclusive com JSON mal formado
    const postNoKeyInvalidJson = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_x/purchases',
      headers: { 'content-type': 'application/json' },
      payload: '{json quebrado',
    });
    expect(postNoKeyInvalidJson.statusCode).toBe(401);
    expect(postNoKeyInvalidJson.json()).toEqual({ error: 'unauthorized' });

    const postWrongKeyInvalidBody = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_x/purchases',
      headers: { ...wrongHeaders, 'content-type': 'application/json' },
      payload: JSON.stringify({ buyerEmail: 'invalido', cardNumber: '123' }),
    });
    expect(postWrongKeyInvalidBody.statusCode).toBe(401);
    expect(postWrongKeyInvalidBody.json()).toEqual({ error: 'unauthorized' });

    // GET /api/partner/tickets/:ticketId
    const ticketNoKey = await app.inject({ method: 'GET', url: '/api/partner/tickets/tkt_x' });
    expect(ticketNoKey.statusCode).toBe(401);
    expect(ticketNoKey.json()).toEqual({ error: 'unauthorized' });

    const ticketWrongKey = await app.inject({
      method: 'GET',
      url: '/api/partner/tickets/tkt_x',
      headers: wrongHeaders,
    });
    expect(ticketWrongKey.statusCode).toBe(401);
    expect(ticketWrongKey.json()).toEqual({ error: 'unauthorized' });
  });

  it('retorna 422 invalid_request para campos ausentes, inválidos ou JSON quebrado antes de verificar existência do evento', async () => {
    const headers = {
      'x-api-key': config.partnerApiKey,
      'content-type': 'application/json',
    };
    const url = '/api/partner/events/evt_nao_existe_422/purchases';

    const invalidCases: Array<{ label: string; payload: string; contentType?: string }> = [
      { label: 'JSON quebrado', payload: '{malformed' },
      { label: 'JSON vazio', payload: '' },
      { label: 'array no lugar de objeto', payload: '[]' },
      { label: 'null no corpo', payload: 'null' },
      { label: 'sem buyerEmail', payload: JSON.stringify({ cardNumber: '4000000000000001' }) },
      { label: 'sem cardNumber', payload: JSON.stringify({ buyerEmail: 'buyer@example.com' }) },
      {
        label: 'e-mail inválido',
        payload: JSON.stringify({ buyerEmail: 'nao-e-email', cardNumber: '4000000000000001' }),
      },
      {
        label: 'cardNumber curto ("123")',
        payload: JSON.stringify({ buyerEmail: 'buyer@example.com', cardNumber: '123' }),
      },
      {
        label: 'cardNumber não numérico',
        payload: JSON.stringify({
          buyerEmail: 'buyer@example.com',
          cardNumber: '400000000000000a',
        }),
      },
      {
        label: 'cardNumber numérico (não string)',
        payload: JSON.stringify({
          buyerEmail: 'buyer@example.com',
          cardNumber: 4000000000000001,
        }),
      },
      {
        label: 'content-type não suportado',
        payload: '<xml/>',
        contentType: 'application/xml',
      },
    ];

    for (const testCase of invalidCases) {
      const res = await app.inject({
        method: 'POST',
        url,
        headers: {
          ...headers,
          'content-type': testCase.contentType ?? 'application/json',
        },
        payload: testCase.payload,
      });
      expect(res.statusCode, testCase.label).toBe(422);
      expect(res.json(), testCase.label).toEqual({ error: 'invalid_request' });
    }
  });

  it('retorna 404 event_not_available para evento inexistente, rascunho ou cancelado', async () => {
    const draft = await createEvent(pool, 'usr_org_a', {
      name: 'F05 Evento Rascunho',
      startsAt: futureIso(20),
      location: 'Sala Rascunho',
      capacity: 10,
      priceCents: 5000,
    });

    const toCancel = await createEvent(pool, 'usr_org_a', {
      name: 'F05 Evento Cancelado',
      startsAt: futureIso(21),
      location: 'Sala Cancelada',
      capacity: 10,
      priceCents: 5000,
    });
    await publishOrganizerEvent(pool, 'usr_org_a', toCancel.id);
    await pool.query(
      `UPDATE events SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [toCancel.id],
    );

    const validBody = {
      buyerEmail: 'parceiro@example.com',
      cardNumber: '4000000000000001',
    };

    for (const eventId of ['evt_inexistente_999', draft.id, toCancel.id]) {
      const res = await app.inject({
        method: 'POST',
        url: `/api/partner/events/${eventId}/purchases`,
        headers: { 'x-api-key': config.partnerApiKey },
        payload: validBody,
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: 'event_not_available' });
    }
  });

  it('lista apenas eventos publicados em GET /api/partner/events como array na raiz com os 5 campos exatos e availableSeats dinâmico', async () => {
    const draft = await createEvent(pool, 'usr_org_a', {
      name: 'F05 Lista Rascunho',
      startsAt: futureIso(22),
      location: 'Local Rascunho',
      capacity: 5,
      priceCents: 4000,
    });

    const published = await createEvent(pool, 'usr_org_a', {
      name: 'F05 Lista Publicado',
      startsAt: futureIso(23),
      location: 'Local Publicado',
      capacity: 3,
      priceCents: 7500,
    });
    await publishOrganizerEvent(pool, 'usr_org_a', published.id);

    const cancelled = await createEvent(pool, 'usr_org_a', {
      name: 'F05 Lista Cancelado',
      startsAt: futureIso(24),
      location: 'Local Cancelado',
      capacity: 5,
      priceCents: 6000,
    });
    await publishOrganizerEvent(pool, 'usr_org_a', cancelled.id);
    await pool.query(
      `UPDATE events SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [cancelled.id],
    );

    const listBefore = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'x-api-key': config.partnerApiKey },
    });
    expect(listBefore.statusCode).toBe(200);
    const itemsBefore = listBefore.json<PartnerEventItem[]>();
    expect(Array.isArray(itemsBefore)).toBe(true);
    expect(itemsBefore.some((e) => e.id === draft.id)).toBe(false);
    expect(itemsBefore.some((e) => e.id === cancelled.id)).toBe(false);

    const found = itemsBefore.find((e) => e.id === published.id);
    expect(found).toBeDefined();
    expect(Object.keys(found as PartnerEventItem).sort()).toEqual([
      'availableSeats',
      'id',
      'name',
      'priceCents',
      'startsAt',
    ]);
    expect(found).toEqual({
      id: published.id,
      name: 'F05 Lista Publicado',
      startsAt: published.startsAt,
      priceCents: 7500,
      availableSeats: 3,
    });

    // Compra 1 ingresso e verifica que availableSeats cai para 2 imediatamente
    const buy = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${published.id}/purchases`,
      headers: { 'x-api-key': config.partnerApiKey },
      payload: {
        buyerEmail: 'live@example.com',
        cardNumber: '4000000000000001',
      },
    });
    expect(buy.statusCode).toBe(202);
    const buyBody = buy.json<{ ticketId: string; code: string; status: string }>();
    expect(Object.keys(buyBody).sort()).toEqual(['code', 'status', 'ticketId']);
    expect(buyBody.status).toBe('pending');
    expect(buyBody.ticketId.startsWith('tkt_')).toBe(true);
    expect(buyBody.code).toHaveLength(8);

    const listAfter = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'x-api-key': config.partnerApiKey },
    });
    const updated = listAfter.json<PartnerEventItem[]>().find((e) => e.id === published.id);
    expect(updated?.availableSeats).toBe(2);

    await waitForPartnerTicketStatus(app, config.partnerApiKey, buyBody.ticketId, 'confirmed');
  });

  it('suporta 2 rodadas de 30 POSTs HTTP simultâneos em eventos de lotação 5 com exatamente 5x202 e 25x409 sold_out (R07, CF-06)', async () => {
    for (let round = 1; round <= 2; round++) {
      const evt = await createEvent(pool, 'usr_org_a', {
        name: `F05 Concorrência HTTP Rodada ${round}`,
        startsAt: futureIso(26 + round),
        location: 'Arena HTTP',
        capacity: 5,
        priceCents: 12000,
      });
      await publishOrganizerEvent(pool, 'usr_org_a', evt.id);

      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, idx) =>
          fetch(`${baseUrl}/api/partner/events/${evt.id}/purchases`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-api-key': config.partnerApiKey,
            },
            body: JSON.stringify({
              buyerEmail: `http-r${round}-${idx}@example.com`,
              cardNumber: '4000000000000001',
            }),
          }).then(async (res) => ({
            status: res.status,
            body: (await res.json()) as Record<string, unknown>,
          })),
        ),
      );

      const accepted = responses.filter((r) => r.status === 202);
      const soldOut = responses.filter((r) => r.status === 409);

      expect(accepted).toHaveLength(5);
      expect(soldOut).toHaveLength(25);

      for (const rej of soldOut) {
        expect(rej.body).toEqual({ error: 'sold_out' });
      }

      for (const acc of accepted) {
        expect(Object.keys(acc.body).sort()).toEqual(['code', 'status', 'ticketId']);
        expect(acc.body.status).toBe('pending');
        const ticketId = acc.body.ticketId as string;
        const confirmed = await waitForPartnerTicketStatus(
          app,
          config.partnerApiKey,
          ticketId,
          'confirmed',
          10000,
        );
        expect(confirmed.eventId).toBe(evt.id);
        expect(confirmed.checkedIn).toBe(false);
      }

      const listRes = await app.inject({
        method: 'GET',
        url: '/api/partner/events',
        headers: { 'x-api-key': config.partnerApiKey },
      });
      const eventInList = listRes.json<PartnerEventItem[]>().find((e) => e.id === evt.id);
      expect(eventInList?.availableSeats).toBe(0);
    }
  });

  it('libera vaga após recusa lenta (0004), consulta ingressos de parceiro e participante e retorna 404 ticket_not_found (R08, R09, CF-06)', async () => {
    const evt = await createEvent(pool, 'usr_org_a', {
      name: 'F05 Recusa Lenta e Consulta',
      startsAt: futureIso(29),
      location: 'Teatro Teste',
      capacity: 1,
      priceCents: 9000,
    });
    await publishOrganizerEvent(pool, 'usr_org_a', evt.id);

    // Compra com 0004 (recusa lenta)
    const slowBuy = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${evt.id}/purchases`,
      headers: { 'x-api-key': config.partnerApiKey },
      payload: {
        buyerEmail: 'slow-decline@example.com',
        cardNumber: '4000000000000004',
      },
    });
    expect(slowBuy.statusCode).toBe(202);
    const { ticketId: partnerTicketId, code: partnerCode } = slowBuy.json<{
      ticketId: string;
      code: string;
      status: string;
    }>();

    // Confirma que ingresso de parceiro foi salvo com participant_id = NULL
    const dbCheck = await pool.query<{ participant_id: string | null }>(
      'SELECT participant_id FROM tickets WHERE id = $1',
      [partnerTicketId],
    );
    expect(dbCheck.rows[0]?.participant_id).toBeNull();

    // Enquanto pending, vaga está ocupada (availableSeats = 0) e 2ª compra retorna 409 sold_out
    const listPending = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'x-api-key': config.partnerApiKey },
    });
    expect(listPending.json<PartnerEventItem[]>().find((e) => e.id === evt.id)?.availableSeats).toBe(0);

    const blockedBuy = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${evt.id}/purchases`,
      headers: { 'x-api-key': config.partnerApiKey },
      payload: {
        buyerEmail: 'second@example.com',
        cardNumber: '4000000000000001',
      },
    });
    expect(blockedBuy.statusCode).toBe(409);
    expect(blockedBuy.json()).toEqual({ error: 'sold_out' });

    // Consulta enquanto pending com os 5 campos exatos
    const lookupPending = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${partnerTicketId}`,
      headers: { 'x-api-key': config.partnerApiKey },
    });
    expect(lookupPending.statusCode).toBe(200);
    const pendingBody = lookupPending.json<PartnerTicketResponse>();
    expect(Object.keys(pendingBody).sort()).toEqual([
      'checkedIn',
      'code',
      'eventId',
      'status',
      'ticketId',
    ]);
    expect(pendingBody).toEqual({
      ticketId: partnerTicketId,
      code: partnerCode,
      eventId: evt.id,
      status: 'pending',
      checkedIn: false,
    });

    // Aguarda recusa e verifica liberação da vaga
    const declinedBody = await waitForPartnerTicketStatus(
      app,
      config.partnerApiKey,
      partnerTicketId,
      'declined',
    );
    expect(declinedBody.status).toBe('declined');

    const listAfterDecline = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'x-api-key': config.partnerApiKey },
    });
    expect(
      listAfterDecline.json<PartnerEventItem[]>().find((e) => e.id === evt.id)?.availableSeats,
    ).toBe(1);

    // Consulta cross-canal: ingresso comprado por participante na vitrine
    const participantPurchase = await createPurchase(pool, config, {
      eventId: evt.id,
      participantId: 'usr_part_1',
      buyerEmail: 'participante@catraca.dev',
      cardNumber: '4000000000000001',
    });

    const lookupParticipantTicket = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${participantPurchase.ticketId}`,
      headers: { 'x-api-key': config.partnerApiKey },
    });
    expect(lookupParticipantTicket.statusCode).toBe(200);
    const partTicketBody = lookupParticipantTicket.json<PartnerTicketResponse>();
    expect(Object.keys(partTicketBody).sort()).toEqual([
      'checkedIn',
      'code',
      'eventId',
      'status',
      'ticketId',
    ]);
    expect(partTicketBody.ticketId).toBe(participantPurchase.ticketId);
    expect(partTicketBody.code).toBe(participantPurchase.code);
    expect(partTicketBody.eventId).toBe(evt.id);
    expect(partTicketBody.checkedIn).toBe(false);

    await waitForPartnerTicketStatus(
      app,
      config.partnerApiKey,
      participantPurchase.ticketId,
      'confirmed',
    );

    // IDs inexistentes (inclusive strings arbitrárias não-UUID) retornam 404 ticket_not_found
    for (const missingId of ['tkt_inexistente_123', 'not-a-uuid-at-all', '999999']) {
      const notFound = await app.inject({
        method: 'GET',
        url: `/api/partner/tickets/${missingId}`,
        headers: { 'x-api-key': config.partnerApiKey },
      });
      expect(notFound.statusCode).toBe(404);
      expect(notFound.json()).toEqual({ error: 'ticket_not_found' });
    }
  });
});
