import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import {
  buildRequireAuth,
  buildRequireOrganizer,
  SESSION_COOKIE_NAME,
} from '../middleware/auth.js';
import {
  AuthConflictError,
  InvalidCredentialsError,
  loginUser,
  logoutSession,
  registerParticipant,
  ValidationError,
} from '../services/auth-service.js';

function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function registerAuthRoutes(app: FastifyInstance, pool: Pool): void {
  const requireAuth = buildRequireAuth(pool);
  const requireOrganizer = buildRequireOrganizer(pool);

  app.post('/api/auth/register', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name : '';
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';

    try {
      const { user, sessionToken } = await registerParticipant(pool, { name, email, password });
      setSessionCookie(reply, sessionToken);
      return reply.code(201).send({ user });
    } catch (err) {
      if (err instanceof ValidationError) {
        return reply.code(422).send({ error: 'invalid_request', message: err.message });
      }
      if (err instanceof AuthConflictError) {
        return reply.code(409).send({ error: 'email_already_in_use', message: err.message });
      }
      throw err;
    }
  });

  app.post('/api/auth/login', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return reply.code(422).send({ error: 'invalid_request', message: 'E-mail e senha são obrigatórios' });
    }

    try {
      const { user, sessionToken } = await loginUser(pool, { email, password });
      setSessionCookie(reply, sessionToken);
      return reply.code(200).send({ user });
    } catch (err) {
      if (err instanceof InvalidCredentialsError) {
        return reply.code(401).send({ error: 'invalid_credentials', message: err.message });
      }
      throw err;
    }
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE_NAME];
    if (token) {
      await logoutSession(pool, token);
    }
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return reply.code(204).send();
  });

  app.get('/api/auth/me', { preHandler: requireAuth }, async (request, reply) => {
    return reply.code(200).send({ user: request.user });
  });

  app.get('/api/organizer/me', { preHandler: requireOrganizer }, async (request, reply) => {
    return reply.code(200).send({ user: request.user });
  });
}
