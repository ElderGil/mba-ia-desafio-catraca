import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { getUserBySessionToken } from '../services/auth-service.js';

export const SESSION_COOKIE_NAME = 'catraca_session';

export function buildRequireAuth(pool: Pool) {
  return async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const token = request.cookies[SESSION_COOKIE_NAME];
    if (!token) {
      await reply.code(401).send({ error: 'unauthorized' });
      return;
    }

    const user = await getUserBySessionToken(pool, token);
    if (!user) {
      await reply.code(401).send({ error: 'unauthorized' });
      return;
    }

    request.user = user;
  };
}

export function buildRequireOrganizer(pool: Pool) {
  const requireAuth = buildRequireAuth(pool);
  return async function requireOrganizer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await requireAuth(request, reply);
    if (reply.sent) return;

    if (request.user?.role !== 'organizer') {
      await reply.code(403).send({ error: 'forbidden' });
    }
  };
}

export function buildRequireParticipant(pool: Pool) {
  const requireAuth = buildRequireAuth(pool);
  return async function requireParticipant(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await requireAuth(request, reply);
    if (reply.sent) return;

    if (request.user?.role !== 'participant') {
      await reply.code(403).send({ error: 'forbidden' });
    }
  };
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function buildRequirePartnerApiKey(expectedApiKey: string) {
  return async function requirePartnerApiKey(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const headerValue = request.headers['x-api-key'];
    const provided = Array.isArray(headerValue) ? headerValue[0] : headerValue;

    if (!provided || !safeCompare(provided, expectedApiKey)) {
      await reply.code(401).send({ error: 'unauthorized' });
    }
  };
}
