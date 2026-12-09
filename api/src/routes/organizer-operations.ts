import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { buildRequireOrganizer } from '../middleware/auth.js';
import {
  EventConflictError,
  EventForbiddenError,
  EventNotFoundError,
} from '../services/event-service.js';
import {
  cancelEvent,
  getEventDashboard,
  performCheckin,
} from '../services/organizer-operations-service.js';

function handleOperationError(reply: FastifyReply, err: unknown) {
  if (err instanceof EventNotFoundError) {
    return reply.code(404).send({ error: 'event_not_found', message: err.message });
  }
  if (err instanceof EventForbiddenError) {
    return reply.code(403).send({ error: 'forbidden', message: err.message });
  }
  if (err instanceof EventConflictError) {
    return reply.code(409).send({ error: err.code, message: err.message });
  }
  throw err;
}

export function registerOrganizerOperationRoutes(app: FastifyInstance, pool: Pool): void {
  const requireOrganizer = buildRequireOrganizer(pool);

  app.post<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/checkin',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const organizerId = request.user?.id ?? '';
      const body = (request.body ?? {}) as Record<string, unknown>;
      const code = typeof body.code === 'string' ? body.code : '';

      try {
        const result = await performCheckin(pool, organizerId, request.params.eventId, code);
        return reply.code(200).send(result);
      } catch (err) {
        return handleOperationError(reply, err);
      }
    },
  );

  app.post<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/cancel',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const organizerId = request.user?.id ?? '';

      try {
        const result = await cancelEvent(pool, organizerId, request.params.eventId);
        return reply.code(200).send(result);
      } catch (err) {
        return handleOperationError(reply, err);
      }
    },
  );

  app.get<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/dashboard',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const organizerId = request.user?.id ?? '';

      try {
        const dashboard = await getEventDashboard(pool, organizerId, request.params.eventId);
        return reply.code(200).send({ dashboard });
      } catch (err) {
        return handleOperationError(reply, err);
      }
    },
  );
}
