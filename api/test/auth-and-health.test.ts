import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { runSeed } from '../src/db/seed.js';
import { buildRequirePartnerApiKey } from '../src/middleware/auth.js';

describe('F01 — Fundação, Auth, Seed e Guards', () => {
  let pool: Pool;
  let app: FastifyInstance;

  beforeAll(async () => {
    const config = loadConfig();
    pool = createPool(config.databaseUrl);
    await runMigrations(pool);
    await runSeed(pool);
    await runSeed(pool); // idempotência da seed
    app = await buildApp({ pool, config });

    // Rota auxiliar somente no teste para validar o middleware X-Api-Key da F01
    app.get(
      '/api/test-partner-guard',
      { onRequest: buildRequirePartnerApiKey(config.partnerApiKey) },
      async () => ({ ok: true }),
    );
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('GET /api/health responde 200 com banco saudável', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', db: 'ok' });
  });

  it('contas da seed fazem login com os papéis corretos (idempotente)', async () => {
    const orgA = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'org-a@catraca.dev', password: 'OrgA@1234' },
    });
    expect(orgA.statusCode).toBe(200);
    expect(orgA.json().user.role).toBe('organizer');

    const orgB = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'org-b@catraca.dev', password: 'OrgB@1234' },
    });
    expect(orgB.statusCode).toBe(200);
    expect(orgB.json().user.role).toBe('organizer');

    const part = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'participante@catraca.dev', password: 'Part@1234' },
    });
    expect(part.statusCode).toBe(200);
    expect(part.json().user.role).toBe('participant');
  });

  it('participante cria conta, autentica, sai e é bloqueado na área de organizador (R13)', async () => {
    const email = `novo-${Date.now()}@example.com`;
    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Ana Silva', email, password: 'Password123' },
    });
    expect(reg.statusCode).toBe(201);
    expect(reg.json().user.role).toBe('participant');
    const cookie = reg.headers['set-cookie'];
    expect(cookie).toBeDefined();
    const cookieHeader = Array.isArray(cookie) ? cookie[0] : cookie;

    const me = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: cookieHeader ?? '' },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe(email);

    // Participante não acessa área de organizador (403)
    const orgAsPart = await app.inject({
      method: 'GET',
      url: '/api/organizer/me',
      headers: { cookie: cookieHeader ?? '' },
    });
    expect(orgAsPart.statusCode).toBe(403);

    // Visitante não acessa área de organizador (401)
    const orgAnon = await app.inject({ method: 'GET', url: '/api/organizer/me' });
    expect(orgAnon.statusCode).toBe(401);

    // Logout encerra sessão
    const logout = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: cookieHeader ?? '' },
    });
    expect(logout.statusCode).toBe(204);

    const afterLogout = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: cookieHeader ?? '' },
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('middleware X-Api-Key rejeita ausência ou chave inválida com 401 unauthorized', async () => {
    const noKey = await app.inject({ method: 'GET', url: '/api/test-partner-guard' });
    expect(noKey.statusCode).toBe(401);
    expect(noKey.json()).toEqual({ error: 'unauthorized' });

    const wrongKey = await app.inject({
      method: 'GET',
      url: '/api/test-partner-guard',
      headers: { 'x-api-key': 'errada' },
    });
    expect(wrongKey.statusCode).toBe(401);
    expect(wrongKey.json()).toEqual({ error: 'unauthorized' });

    const validKey = await app.inject({
      method: 'GET',
      url: '/api/test-partner-guard',
      headers: { 'x-api-key': 'catraca-partner-dev-key-2026' },
    });
    expect(validKey.statusCode).toBe(200);
  });
});
