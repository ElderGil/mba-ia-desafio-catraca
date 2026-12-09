import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { runSeed } from '../src/db/seed.js';

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const header = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  return (header ?? '').split(';')[0] ?? '';
}

async function loginAs(app: FastifyInstance, email: string, password: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password },
  });
  expect(res.statusCode).toBe(200);
  return extractCookie(res.headers['set-cookie']);
}

async function registerParticipant(
  app: FastifyInstance,
  name: string,
  email: string,
  password: string,
): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { name, email, password },
  });
  expect(res.statusCode).toBe(201);
  return extractCookie(res.headers['set-cookie']);
}

function futureIso(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
}

async function createPublishedEvent(
  app: FastifyInstance,
  cookieOrg: string,
  params: { name: string; capacity: number; priceCents: number },
): Promise<string> {
  const created = await app.inject({
    method: 'POST',
    url: '/api/organizer/events',
    headers: { cookie: cookieOrg },
    payload: {
      name: params.name,
      startsAt: futureIso(25),
      location: 'Teatro Catraca',
      capacity: params.capacity,
      priceCents: params.priceCents,
    },
  });
  expect(created.statusCode).toBe(201);
  const eventId = created.json().event.id as string;

  const published = await app.inject({
    method: 'POST',
    url: `/api/organizer/events/${eventId}/publish`,
    headers: { cookie: cookieOrg },
  });
  expect(published.statusCode).toBe(200);
  return eventId;
}

async function waitForMyTicketStatus(
  app: FastifyInstance,
  cookie: string,
  ticketId: string,
  expected: string,
  timeoutMs = 5000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const tickets = res.json().tickets as Array<{ ticketId: string; status: string }>;
    const found = tickets.find((t) => t.ticketId === ticketId);
    if (found?.status === expected) return found.status;
    await new Promise((r) => setTimeout(r, 50));
  }
  const finalRes = await app.inject({
    method: 'GET',
    url: '/api/me/tickets',
    headers: { cookie },
  });
  const tickets = finalRes.json().tickets as Array<{ ticketId: string; status: string }>;
  return tickets.find((t) => t.ticketId === ticketId)?.status ?? 'missing';
}

describe('F04 — Checkout na Vitrine & Meus Ingressos', () => {
  let pool: Pool;
  let app: FastifyInstance;
  let cookieOrgA: string;

  beforeAll(async () => {
    const config = loadConfig();
    pool = createPool(config.databaseUrl);
    await runMigrations(pool);
    await runSeed(pool);
    app = await buildApp({ pool, config });
    await app.ready();

    cookieOrgA = await loginAs(app, 'org-a@catraca.dev', 'OrgA@1234');
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('permite novo participante comprar pela vitrine (202 pending) e confirmar em Meus ingressos (CA-F04-01, CF-03, CF-04)', async () => {
    const uniqueEmail = `f04-comprador-${Date.now()}@example.com`;
    const cookieNewPart = await registerParticipant(app, 'Novo Participante F04', uniqueEmail, 'Senha@123');
    const eventId = await createPublishedEvent(app, cookieOrgA, {
      name: 'Show de Abertura F04',
      capacity: 5,
      priceCents: 7500,
    });

    const buyRes = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: cookieNewPart },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(buyRes.statusCode).toBe(202);
    const buyBody = buyRes.json() as { ticketId: string; code: string; status: string };
    expect(buyBody.ticketId.startsWith('tkt_')).toBe(true);
    expect(buyBody.code).toHaveLength(8);
    expect(buyBody.status).toBe('pending');

    // Imediatamente visível em GET /api/me/tickets como pending
    const immediateList = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: cookieNewPart },
    });
    expect(immediateList.statusCode).toBe(200);
    const immediateTickets = immediateList.json().tickets as Array<{
      ticketId: string;
      code: string;
      status: string;
      checkedIn: boolean;
      priceCents: number;
      eventId: string;
      eventName: string;
    }>;
    const myTicket = immediateTickets.find((t) => t.ticketId === buyBody.ticketId);
    expect(myTicket).toBeDefined();
    expect(myTicket?.status).toBe('pending');
    expect(myTicket?.code).toBe(buyBody.code);
    expect(myTicket?.checkedIn).toBe(false);
    expect(myTicket?.priceCents).toBe(7500);
    expect(myTicket?.eventId).toBe(eventId);
    expect(myTicket?.eventName).toBe('Show de Abertura F04');

    // Confirma em até 5s
    const finalStatus = await waitForMyTicketStatus(app, cookieNewPart, buyBody.ticketId, 'confirmed', 5000);
    expect(finalStatus).toBe('confirmed');
  });

  it('retorna 409 sold_out quando lotação esgota incluindo vaga pending e reflete 0 vagas na vitrine (CA-F04-02, CF-04)', async () => {
    const cookieP1 = await registerParticipant(
      app,
      'Participante Lotação 1',
      `f04-cap1-${Date.now()}@example.com`,
      'Senha@123',
    );
    const cookieP2 = await registerParticipant(
      app,
      'Participante Lotação 2',
      `f04-cap2-${Date.now()}@example.com`,
      'Senha@123',
    );
    const eventId = await createPublishedEvent(app, cookieOrgA, {
      name: 'Evento Lotação 1 F04',
      capacity: 1,
      priceCents: 5000,
    });

    // Primeira compra com cartão lento 0003 ocupa a única vaga ainda em pending
    const first = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: cookieP1 },
      payload: { cardNumber: '4000000000000003' },
    });
    expect(first.statusCode).toBe(202);
    expect(first.json().status).toBe('pending');

    // Vitrine já mostra availableSeats = 0
    const showcase = await app.inject({ method: 'GET', url: '/api/events' });
    expect(showcase.statusCode).toBe(200);
    const listed = (showcase.json().events as Array<{ id: string; availableSeats: number }>).find(
      (e) => e.id === eventId,
    );
    expect(listed?.availableSeats).toBe(0);

    // Segunda compra enquanto primeira está pending falha com 409 sold_out
    const second = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: cookieP2 },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(second.statusCode).toBe(409);
    expect(second.json()).toEqual({ error: 'sold_out', message: 'Ingressos esgotados' });
  });

  it('mapeia 422 para cartão inválido e 404 para evento indisponível/rascunho (CF-04)', async () => {
    const cookiePart = await loginAs(app, 'participante@catraca.dev', 'Part@1234');

    const draftRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgA },
      payload: {
        name: 'Evento Rascunho F04',
        startsAt: futureIso(20),
        location: 'Sala Rascunho',
        capacity: 5,
        priceCents: 4000,
      },
    });
    expect(draftRes.statusCode).toBe(201);
    const draftId = draftRes.json().event.id as string;

    const badCard = await app.inject({
      method: 'POST',
      url: `/api/events/${draftId}/purchases`,
      headers: { cookie: cookiePart },
      payload: { cardNumber: '1234' },
    });
    expect(badCard.statusCode).toBe(422);
    expect(badCard.json().error).toBe('invalid_request');

    const draftBuy = await app.inject({
      method: 'POST',
      url: `/api/events/${draftId}/purchases`,
      headers: { cookie: cookiePart },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(draftBuy.statusCode).toBe(404);
    expect(draftBuy.json().error).toBe('event_not_available');

    const missingEvent = await app.inject({
      method: 'POST',
      url: '/api/events/evt_inexistente/purchases',
      headers: { cookie: cookiePart },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(missingEvent.statusCode).toBe(404);
    expect(missingEvent.json().error).toBe('event_not_available');
  });

  it('isola GET /api/me/tickets entre participantes e bloqueia visitante (401) e organizador (403) (CA-F04-03, CF-03)', async () => {
    const suffix = Date.now();
    const cookieA = await registerParticipant(app, 'Participante A F04', `f04-a-${suffix}@example.com`, 'Senha@123');
    const cookieB = await registerParticipant(app, 'Participante B F04', `f04-b-${suffix}@example.com`, 'Senha@123');

    const eventId = await createPublishedEvent(app, cookieOrgA, {
      name: 'Evento Isolamento F04',
      capacity: 10,
      priceCents: 6000,
    });

    const buyA = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: cookieA },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(buyA.statusCode).toBe(202);
    const ticketIdA = buyA.json().ticketId as string;

    const buyB = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: cookieB },
      payload: { cardNumber: '4000000000000002' },
    });
    expect(buyB.statusCode).toBe(202);
    const ticketIdB = buyB.json().ticketId as string;

    // Participante A vê apenas o seu ingresso
    const listA = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: cookieA },
    });
    expect(listA.statusCode).toBe(200);
    const idsA = (listA.json().tickets as Array<{ ticketId: string }>).map((t) => t.ticketId);
    expect(idsA).toContain(ticketIdA);
    expect(idsA).not.toContain(ticketIdB);

    // Participante B vê apenas o seu ingresso
    const listB = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: cookieB },
    });
    expect(listB.statusCode).toBe(200);
    const idsB = (listB.json().tickets as Array<{ ticketId: string }>).map((t) => t.ticketId);
    expect(idsB).toContain(ticketIdB);
    expect(idsB).not.toContain(ticketIdA);

    // Cartão 0002 de B transita para declined
    expect(await waitForMyTicketStatus(app, cookieB, ticketIdB, 'declined', 5000)).toBe('declined');

    // Visitante (sem sessão) recebe 401
    const anonBuy = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      payload: { cardNumber: '4000000000000001' },
    });
    expect(anonBuy.statusCode).toBe(401);

    const anonTickets = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
    });
    expect(anonTickets.statusCode).toBe(401);

    // Organizador recebe 403 no checkout de participante e em /api/me/tickets
    const orgBuy = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: cookieOrgA },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(orgBuy.statusCode).toBe(403);

    const orgTickets = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: cookieOrgA },
    });
    expect(orgTickets.statusCode).toBe(403);
  });
});
