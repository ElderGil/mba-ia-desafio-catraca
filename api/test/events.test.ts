import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { runSeed } from '../src/db/seed.js';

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

function pastIso(daysBehind = 1): string {
  return new Date(Date.now() - daysBehind * 24 * 60 * 60 * 1000).toISOString();
}

describe('F02 — Eventos, Vitrine e Gestão do Organizador', () => {
  let pool: Pool;
  let app: FastifyInstance;
  let cookieOrgA: string;
  let cookieOrgB: string;
  let cookiePart: string;

  beforeAll(async () => {
    const config = loadConfig();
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

  it('rejeita data no passado, lotação < 1 e preço <= 0 (R01)', async () => {
    const past = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgA },
      payload: {
        name: 'Evento Passado',
        startsAt: pastIso(1),
        location: 'Bar Central',
        capacity: 10,
        priceCents: 5000,
      },
    });
    expect(past.statusCode).toBe(422);

    const badCap = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgA },
      payload: {
        name: 'Lotação Zero',
        startsAt: futureIso(10),
        location: 'Bar Central',
        capacity: 0,
        priceCents: 5000,
      },
    });
    expect(badCap.statusCode).toBe(422);

    const badPrice = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgA },
      payload: {
        name: 'Preço Zero',
        startsAt: futureIso(10),
        location: 'Bar Central',
        capacity: 10,
        priceCents: 0,
      },
    });
    expect(badPrice.statusCode).toBe(422);

    const overflowCap = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgA },
      payload: {
        name: 'Lotação Acima INT4',
        startsAt: futureIso(10),
        location: 'Bar Central',
        capacity: 3_000_000_000,
        priceCents: 5000,
      },
    });
    expect(overflowCap.statusCode).toBe(422);

    const overflowPrice = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgA },
      payload: {
        name: 'Preço Acima INT4',
        startsAt: futureIso(10),
        location: 'Bar Central',
        capacity: 10,
        priceCents: 3_000_000_000,
      },
    });
    expect(overflowPrice.statusCode).toBe(422);
  });

  it('nasce rascunho fora da vitrine, aparece ao publicar e aceita edição válida (R02, R03, R04)', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgA },
      payload: {
        name: 'Jazz no Porão F02',
        startsAt: futureIso(25),
        location: 'Rua Augusta, 100',
        capacity: 2,
        priceCents: 10000,
      },
    });
    expect(created.statusCode).toBe(201);
    const evt = created.json().event;
    expect(evt.status).toBe('draft');
    expect(evt.id.startsWith('evt_')).toBe(true);

    // Rascunho fora da vitrine
    const beforePub = await app.inject({ method: 'GET', url: '/api/events' });
    expect(beforePub.statusCode).toBe(200);
    expect(beforePub.json().events.some((e: { id: string }) => e.id === evt.id)).toBe(false);

    // Publica
    const pub = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evt.id}/publish`,
      headers: { cookie: cookieOrgA },
    });
    expect(pub.statusCode).toBe(200);
    expect(pub.json().event.status).toBe('published');

    // Aparece na vitrine
    const afterPub = await app.inject({ method: 'GET', url: '/api/events' });
    const found = afterPub.json().events.find((e: { id: string }) => e.id === evt.id);
    expect(found).toBeDefined();
    expect(found.availableSeats).toBe(2);
    expect(found.priceCents).toBe(10000);

    // Edição com data passada falha
    const editPast = await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${evt.id}`,
      headers: { cookie: cookieOrgA },
      payload: { startsAt: pastIso(2) },
    });
    expect(editPast.statusCode).toBe(422);

    // Edição de preço e lotação funciona
    const edited = await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${evt.id}`,
      headers: { cookie: cookieOrgA },
      payload: { priceCents: 15000, capacity: 3 },
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().event.priceCents).toBe(15000);
    expect(edited.json().event.capacity).toBe(3);
  });

  it('isola eventos entre Organizador A, Organizador B, Participante e Visitante (R13, CF-01)', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgA },
      payload: {
        name: 'Evento Privado de A',
        startsAt: futureIso(20),
        location: 'Sala Secreta',
        capacity: 15,
        priceCents: 8000,
      },
    });
    const evtId = created.json().event.id as string;

    // Organizador B não vê na lista nem no acesso direto
    const listB = await app.inject({
      method: 'GET',
      url: '/api/organizer/events',
      headers: { cookie: cookieOrgB },
    });
    expect(listB.statusCode).toBe(200);
    expect(listB.json().events.some((e: { id: string }) => e.id === evtId)).toBe(false);

    const directB = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evtId}`,
      headers: { cookie: cookieOrgB },
    });
    expect(directB.statusCode).toBe(403);
    expect(directB.body).not.toContain('Evento Privado de A');

    const patchB = await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${evtId}`,
      headers: { cookie: cookieOrgB },
      payload: { name: 'Hackeado' },
    });
    expect(patchB.statusCode).toBe(403);

    // Participante bloqueado (403)
    const directPart = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evtId}`,
      headers: { cookie: cookiePart },
    });
    expect(directPart.statusCode).toBe(403);
    expect(directPart.body).not.toContain('Evento Privado de A');

    // Visitante bloqueado (401)
    const directAnon = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evtId}`,
    });
    expect(directAnon.statusCode).toBe(401);
    expect(directAnon.body).not.toContain('Evento Privado de A');
  });
});
