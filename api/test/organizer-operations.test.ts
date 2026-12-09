import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { runSeed } from '../src/db/seed.js';
import {
  createPurchase,
  EventNotAvailableError,
  getTicketById,
} from '../src/services/purchase-service.js';

async function loginAs(app: FastifyInstance, email: string, password: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password },
  });
  expect(res.statusCode).toBe(200);
  const raw = res.headers['set-cookie'];
  const header = Array.isArray(raw) ? raw[0] : raw;
  return (header ?? '').split(';')[0] ?? '';
}

function futureIso(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
}

async function waitForTicketStatus(
  pool: Pool,
  ticketId: string,
  expected: string,
  timeoutMs = 5000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ticket = await getTicketById(pool, ticketId);
    if (ticket?.status === expected) return ticket.status;
    await new Promise((r) => setTimeout(r, 50));
  }
  const latest = await getTicketById(pool, ticketId);
  return latest?.status ?? 'missing';
}

async function createAndPublishEvent(
  app: FastifyInstance,
  cookie: string,
  fields: {
    name: string;
    location?: string;
    capacity: number;
    priceCents: number;
  },
): Promise<{ id: string }> {
  const created = await app.inject({
    method: 'POST',
    url: '/api/organizer/events',
    headers: { cookie },
    payload: {
      name: fields.name,
      startsAt: futureIso(25),
      location: fields.location ?? 'Bar Central',
      capacity: fields.capacity,
      priceCents: fields.priceCents,
    },
  });
  expect(created.statusCode).toBe(201);
  const eventId = created.json().event.id as string;

  const published = await app.inject({
    method: 'POST',
    url: `/api/organizer/events/${eventId}/publish`,
    headers: { cookie },
  });
  expect(published.statusCode).toBe(200);
  return { id: eventId };
}

describe('F06 — Check-in (R10), Cancelamento Irreversível (R11), Painel (R12) e Isolamento (R13)', () => {
  let pool: Pool;
  let config: AppConfig;
  let app: FastifyInstance;
  let cookieOrgA: string;
  let cookieOrgB: string;
  let cookiePart: string;

  beforeAll(async () => {
    config = loadConfig();
    pool = createPool(config.databaseUrl);
    await runMigrations(pool);
    await runSeed(pool);
    app = await buildApp({ pool, config });
    await app.ready();

    cookieOrgA = await loginAs(app, 'org-a@catraca.dev', 'OrgA@1234');
    cookieOrgB = await loginAs(app, 'org-b@catraca.dev', 'OrgB@1234');
    cookiePart = await loginAs(app, 'participante@catraca.dev', 'Part@1234');
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('aplica a ordem estrita de 5 situações no check-in sem alterar status confirmed (R10, CF-08)', async () => {
    const evtMain = await createAndPublishEvent(app, cookieOrgA, {
      name: 'Show Check-in F06',
      capacity: 10,
      priceCents: 10000,
    });
    const evtOther = await createAndPublishEvent(app, cookieOrgA, {
      name: 'Outro Evento F06',
      capacity: 5,
      priceCents: 8000,
    });

    // Ingresso confirmado no evento principal
    const tConfirmed = await createPurchase(pool, config, {
      eventId: evtMain.id,
      participantId: 'usr_part_1',
      buyerEmail: 'participante@catraca.dev',
      cardNumber: '4000000000000001',
    });
    // Ingresso confirmado em outro evento
    const tOther = await createPurchase(pool, config, {
      eventId: evtOther.id,
      participantId: null,
      buyerEmail: 'outro@example.com',
      cardNumber: '4000000000000001',
    });
    // Ingresso recusado no evento principal
    const tDeclined = await createPurchase(pool, config, {
      eventId: evtMain.id,
      participantId: null,
      buyerEmail: 'recusado@example.com',
      cardNumber: '4000000000000002',
    });
    // Ingresso pendente lento no evento principal
    const tPending = await createPurchase(pool, config, {
      eventId: evtMain.id,
      participantId: null,
      buyerEmail: 'pendente@example.com',
      cardNumber: '4000000000000003',
    });

    expect(await waitForTicketStatus(pool, tConfirmed.ticketId, 'confirmed')).toBe('confirmed');
    expect(await waitForTicketStatus(pool, tOther.ticketId, 'confirmed')).toBe('confirmed');
    expect(await waitForTicketStatus(pool, tDeclined.ticketId, 'declined')).toBe('declined');

    // 1a. Código inexistente (ZZZZZZZZ) -> Ingresso inválido para este evento
    const nonexistentRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evtMain.id}/checkin`,
      headers: { cookie: cookieOrgA },
      payload: { code: 'ZZZZZZZZ' },
    });
    expect(nonexistentRes.statusCode).toBe(200);
    expect(nonexistentRes.json()).toMatchObject({
      allowed: false,
      reason: 'invalid_ticket',
      message: 'Ingresso inválido para este evento',
    });

    // 1b. Código pertencente a outro evento -> Ingresso inválido para este evento
    const otherEventRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evtMain.id}/checkin`,
      headers: { cookie: cookieOrgA },
      payload: { code: tOther.code },
    });
    expect(otherEventRes.statusCode).toBe(200);
    expect(otherEventRes.json()).toMatchObject({
      allowed: false,
      reason: 'invalid_ticket',
      message: 'Ingresso inválido para este evento',
    });

    // 3a. Ingresso pendente -> Ingresso não confirmado
    const pendingRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evtMain.id}/checkin`,
      headers: { cookie: cookieOrgA },
      payload: { code: tPending.code },
    });
    expect(pendingRes.statusCode).toBe(200);
    expect(pendingRes.json()).toMatchObject({
      allowed: false,
      reason: 'not_confirmed',
      message: 'Ingresso não confirmado',
    });

    // 3b. Ingresso recusado -> Ingresso não confirmado
    const declinedRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evtMain.id}/checkin`,
      headers: { cookie: cookieOrgA },
      payload: { code: tDeclined.code },
    });
    expect(declinedRes.statusCode).toBe(200);
    expect(declinedRes.json()).toMatchObject({
      allowed: false,
      reason: 'not_confirmed',
      message: 'Ingresso não confirmado',
    });

    // 5. Primeira tentativa com ingresso confirmado (aceita espaços/minúsculas) -> Entrada liberada
    const firstValidRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evtMain.id}/checkin`,
      headers: { cookie: cookieOrgA },
      payload: { code: `  ${tConfirmed.code.toLowerCase()}  ` },
    });
    expect(firstValidRes.statusCode).toBe(200);
    expect(firstValidRes.json()).toMatchObject({
      allowed: true,
      reason: 'allowed',
      message: 'Entrada liberada',
    });

    // Verifica que checkedIn = true e status continua 'confirmed'
    const checkedTicket = await getTicketById(pool, tConfirmed.ticketId);
    expect(checkedTicket?.checkedIn).toBe(true);
    expect(checkedTicket?.status).toBe('confirmed');

    // Confirmados no painel ainda inclui quem já fez check-in
    const dashAfterCheckin = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evtMain.id}/dashboard`,
      headers: { cookie: cookieOrgA },
    });
    expect(dashAfterCheckin.statusCode).toBe(200);
    expect(dashAfterCheckin.json().dashboard.confirmed).toBeGreaterThanOrEqual(1);
    expect(dashAfterCheckin.json().dashboard.checkedIn).toBe(1);

    // 4. Segunda tentativa com o mesmo código -> Ingresso já utilizado
    const secondValidRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evtMain.id}/checkin`,
      headers: { cookie: cookieOrgA },
      payload: { code: tConfirmed.code },
    });
    expect(secondValidRes.statusCode).toBe(200);
    expect(secondValidRes.json()).toMatchObject({
      allowed: false,
      reason: 'already_checked_in',
      message: 'Ingresso já utilizado',
    });

    // Duplo check-in concorrente: exatamente 1 liberado e 1 já utilizado
    const tRace = await createPurchase(pool, config, {
      eventId: evtMain.id,
      participantId: null,
      buyerEmail: 'race@example.com',
      cardNumber: '4000000000000001',
    });
    expect(await waitForTicketStatus(pool, tRace.ticketId, 'confirmed')).toBe('confirmed');

    const [r1, r2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/organizer/events/${evtMain.id}/checkin`,
        headers: { cookie: cookieOrgA },
        payload: { code: tRace.code },
      }),
      app.inject({
        method: 'POST',
        url: `/api/organizer/events/${evtMain.id}/checkin`,
        headers: { cookie: cookieOrgA },
        payload: { code: tRace.code },
      }),
    ]);
    const reasons = [r1.json().reason, r2.json().reason].sort();
    expect(reasons).toEqual(['allowed', 'already_checked_in']);

    // 2. Evento cancelado com ingresso estornado -> deve retornar 'Evento cancelado' ANTES de 'Ingresso não confirmado'
    const cancelOther = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evtOther.id}/cancel`,
      headers: { cookie: cookieOrgA },
    });
    expect(cancelOther.statusCode).toBe(200);
    const refundedTicket = await getTicketById(pool, tOther.ticketId);
    expect(refundedTicket?.status).toBe('refunded');

    const cancelledEventCheckin = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evtOther.id}/checkin`,
      headers: { cookie: cookieOrgA },
      payload: { code: tOther.code },
    });
    expect(cancelledEventCheckin.statusCode).toBe(200);
    expect(cancelledEventCheckin.json()).toMatchObject({
      allowed: false,
      reason: 'event_cancelled',
      message: 'Evento cancelado',
    });

    // Código de outro evento em evento cancelado ainda retorna 1º nível (invalid_ticket)
    const wrongTicketOnCancelled = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evtOther.id}/checkin`,
      headers: { cookie: cookieOrgA },
      payload: { code: tConfirmed.code },
    });
    expect(wrongTicketOnCancelled.statusCode).toBe(200);
    expect(wrongTicketOnCancelled.json()).toMatchObject({
      allowed: false,
      reason: 'invalid_ticket',
      message: 'Ingresso inválido para este evento',
    });
  });

  it('executa cancelamento irreversível e resiste à resposta tardia do cartão 0003 (R11, CF-07, CF-08)', async () => {
    // Rejeita cancelar evento em rascunho (409)
    const draftRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgA },
      payload: {
        name: 'Rascunho F06',
        startsAt: futureIso(20),
        location: 'Sala Rascunho',
        capacity: 5,
        priceCents: 5000,
      },
    });
    const draftId = draftRes.json().event.id as string;
    const cancelDraft = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${draftId}/cancel`,
      headers: { cookie: cookieOrgA },
    });
    expect(cancelDraft.statusCode).toBe(409);
    expect(cancelDraft.json().error).toBe('event_not_published');

    // Evento publicado com 1 confirmado e 1 pendente lento (0003) em voo
    const evt = await createAndPublishEvent(app, cookieOrgA, {
      name: 'Evento Cancelamento F06',
      capacity: 10,
      priceCents: 12000,
    });

    const tConfirmed = await createPurchase(pool, config, {
      eventId: evt.id,
      participantId: 'usr_part_1',
      buyerEmail: 'participante@catraca.dev',
      cardNumber: '4000000000000001',
    });
    expect(await waitForTicketStatus(pool, tConfirmed.ticketId, 'confirmed')).toBe('confirmed');

    // Cria compra pendente lenta (0003) e cancela imediatamente antes de completar
    const tPendingSlow = await createPurchase(pool, config, {
      eventId: evt.id,
      participantId: null,
      buyerEmail: 'lento-f06@example.com',
      cardNumber: '4000000000000003',
    });
    expect(tPendingSlow.status).toBe('pending');

    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evt.id}/cancel`,
      headers: { cookie: cookieOrgA },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json()).toMatchObject({
      refundedCount: 1,
      cancelledCount: 1,
      event: {
        id: evt.id,
        status: 'cancelled',
        availableSeats: 0,
      },
    });
    expect(cancelRes.json().event.cancelledAt).toBeTruthy();

    // Cancelar novamente retorna 409 event_already_cancelled
    const cancelAgain = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evt.id}/cancel`,
      headers: { cookie: cookieOrgA },
    });
    expect(cancelAgain.statusCode).toBe(409);
    expect(cancelAgain.json().error).toBe('event_already_cancelled');

    // Sai da vitrine pública
    const publicList = await app.inject({ method: 'GET', url: '/api/events' });
    expect(publicList.statusCode).toBe(200);
    expect(publicList.json().events.some((e: { id: string }) => e.id === evt.id)).toBe(false);

    // Bloqueia edição e republicação (409)
    const editCancelled = await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${evt.id}`,
      headers: { cookie: cookieOrgA },
      payload: { name: 'Tentativa Pós Cancelamento' },
    });
    expect(editCancelled.statusCode).toBe(409);

    const publishCancelled = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evt.id}/publish`,
      headers: { cookie: cookieOrgA },
    });
    expect(publishCancelled.statusCode).toBe(409);

    // Recusa novas compras
    await expect(
      createPurchase(pool, config, {
        eventId: evt.id,
        participantId: 'usr_part_1',
        buyerEmail: 'participante@catraca.dev',
        cardNumber: '4000000000000001',
      }),
    ).rejects.toBeInstanceOf(EventNotAvailableError);

    // Transições imediatas: confirmed -> refunded, pending -> cancelled
    expect((await getTicketById(pool, tConfirmed.ticketId))?.status).toBe('refunded');
    expect((await getTicketById(pool, tPendingSlow.ticketId))?.status).toBe('cancelled');

    // Painel pós-cancelamento (R12)
    const dashCancelled = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evt.id}/dashboard`,
      headers: { cookie: cookieOrgA },
    });
    expect(dashCancelled.statusCode).toBe(200);
    expect(dashCancelled.json().dashboard).toEqual({
      confirmed: 0,
      pending: 0,
      checkedIn: 0,
      availableSeats: 0,
      revenueCents: 0,
      refunded: 1,
    });

    // Aguarda além do delay lento do gateway em modo teste (700ms -> espera 1200ms)
    await new Promise((r) => setTimeout(r, 1200));

    // Ingresso pendente cancelado jamais vira confirmed
    expect((await getTicketById(pool, tPendingSlow.ticketId))?.status).toBe('cancelled');
    expect((await getTicketById(pool, tConfirmed.ticketId))?.status).toBe('refunded');
  });

  it('consolida vitrine + API e preserva receita histórica após reajuste de preço (R05, R12, CF-08)', async () => {
    const evt = await createAndPublishEvent(app, cookieOrgA, {
      name: 'Evento Receita Histórica F06',
      capacity: 3,
      priceCents: 10000,
    });

    // 2 compras a R$ 100,00 (1 vitrine com participantId + 1 API parceiro sem participantId)
    const tStorefront = await createPurchase(pool, config, {
      eventId: evt.id,
      participantId: 'usr_part_1',
      buyerEmail: 'participante@catraca.dev',
      cardNumber: '4000000000000001',
    });
    const tPartner = await createPurchase(pool, config, {
      eventId: evt.id,
      participantId: null,
      buyerEmail: 'parceiro@example.com',
      cardNumber: '4000000000000001',
    });

    expect(await waitForTicketStatus(pool, tStorefront.ticketId, 'confirmed')).toBe('confirmed');
    expect(await waitForTicketStatus(pool, tPartner.ticketId, 'confirmed')).toBe('confirmed');

    // Altera preço para R$ 150,00
    const editPrice = await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${evt.id}`,
      headers: { cookie: cookieOrgA },
      payload: { priceCents: 15000 },
    });
    expect(editPrice.statusCode).toBe(200);

    // 3ª compra a R$ 150,00
    const tNewPrice = await createPurchase(pool, config, {
      eventId: evt.id,
      participantId: null,
      buyerEmail: 'terceiro@example.com',
      cardNumber: '4000000000000001',
    });
    expect(await waitForTicketStatus(pool, tNewPrice.ticketId, 'confirmed')).toBe('confirmed');

    // Faz 1 check-in
    const checkin = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evt.id}/checkin`,
      headers: { cookie: cookieOrgA },
      payload: { code: tStorefront.code },
    });
    expect(checkin.statusCode).toBe(200);
    expect(checkin.json().allowed).toBe(true);

    // Painel consolidado: 2*10000 + 1*15000 = 35000, Confirmados: 3 (inclui check-in), Check-ins: 1
    const dash = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evt.id}/dashboard`,
      headers: { cookie: cookieOrgA },
    });
    expect(dash.statusCode).toBe(200);
    expect(dash.json().dashboard).toEqual({
      confirmed: 3,
      pending: 0,
      checkedIn: 1,
      availableSeats: 0,
      revenueCents: 35000,
      refunded: 0,
    });
  });

  it('isola check-in, cancelamento e painel entre Organizador B, Participante e Visitante (R13, CF-07)', async () => {
    const evt = await createAndPublishEvent(app, cookieOrgA, {
      name: 'Evento Privado F06',
      capacity: 5,
      priceCents: 9000,
    });

    const t1 = await createPurchase(pool, config, {
      eventId: evt.id,
      participantId: 'usr_part_1',
      buyerEmail: 'participante@catraca.dev',
      cardNumber: '4000000000000001',
    });
    expect(await waitForTicketStatus(pool, t1.ticketId, 'confirmed')).toBe('confirmed');

    const routes: Array<{ method: 'GET' | 'POST'; url: string; payload?: Record<string, unknown> }> = [
      { method: 'GET', url: `/api/organizer/events/${evt.id}/dashboard` },
      { method: 'POST', url: `/api/organizer/events/${evt.id}/checkin`, payload: { code: t1.code } },
      { method: 'POST', url: `/api/organizer/events/${evt.id}/cancel` },
    ];

    for (const route of routes) {
      // Organizador B -> 403 sem vazar dados
      const resOrgB = await app.inject({
        method: route.method,
        url: route.url,
        headers: { cookie: cookieOrgB },
        payload: route.payload,
      });
      expect(resOrgB.statusCode).toBe(403);
      expect(resOrgB.json().error).toBe('forbidden');
      expect(resOrgB.body).not.toContain('Evento Privado F06');
      expect(resOrgB.body).not.toContain(t1.code);

      // Participante -> 403 sem vazar dados
      const resPart = await app.inject({
        method: route.method,
        url: route.url,
        headers: { cookie: cookiePart },
        payload: route.payload,
      });
      expect(resPart.statusCode).toBe(403);
      expect(resPart.json().error).toBe('forbidden');
      expect(resPart.body).not.toContain('Evento Privado F06');

      // Visitante -> 401 sem vazar dados
      const resAnon = await app.inject({
        method: route.method,
        url: route.url,
        payload: route.payload,
      });
      expect(resAnon.statusCode).toBe(401);
      expect(resAnon.json().error).toBe('unauthorized');
      expect(resAnon.body).not.toContain('Evento Privado F06');
    }

    // Evento inexistente -> 404 para Organizador A
    for (const suffix of ['dashboard', 'checkin', 'cancel'] as const) {
      const resNotFound = await app.inject({
        method: suffix === 'dashboard' ? 'GET' : 'POST',
        url: `/api/organizer/events/evt_inexistente_f06/${suffix}`,
        headers: { cookie: cookieOrgA },
        payload: suffix === 'checkin' ? { code: 'ZZZZZZZZ' } : undefined,
      });
      expect(resNotFound.statusCode).toBe(404);
      expect(resNotFound.json().error).toBe('event_not_found');
    }

    // Confirma que nenhuma tentativa bloqueada alterou o evento nem o ingresso
    const ticketAfter = await getTicketById(pool, t1.ticketId);
    expect(ticketAfter?.status).toBe('confirmed');
    expect(ticketAfter?.checkedIn).toBe(false);
  });
});
