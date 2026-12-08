import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { buildRequireOrganizer } from '../middleware/auth.js';
import {
  createEvent,
  EventConflictError,
  EventForbiddenError,
  EventNotFoundError,
  EventValidationError,
  getOrganizerEvent,
  listOrganizerEvents,
  listPublicEvents,
  publishOrganizerEvent,
  updateOrganizerEvent,
} from '../services/event-service.js';

function handleEventError(reply: FastifyReply, err: unknown) {
  if (err instanceof EventValidationError) {
    return reply.code(422).send({ error: 'invalid_request', message: err.message });
  }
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

export function registerEventRoutes(app: FastifyInstance, pool: Pool): void {
  const requireOrganizer = buildRequireOrganizer(pool);

  app.get('/api/events', async (_request, reply) => {
    const events = await listPublicEvents(pool);
    return reply.code(200).send({ events });
  });

  app.get('/api/organizer/events', { preHandler: requireOrganizer }, async (request, reply) => {
    const organizerId = request.user?.id ?? '';
    const events = await listOrganizerEvents(pool, organizerId);
    return reply.code(200).send({ events });
  });

  app.post('/api/organizer/events', { preHandler: requireOrganizer }, async (request, reply) => {
    const organizerId = request.user?.id ?? '';
    const body = (request.body ?? {}) as Record<string, unknown>;

    try {
      const event = await createEvent(pool, organizerId, {
        name: typeof body.name === 'string' ? body.name : '',
        startsAt: typeof body.startsAt === 'string' ? body.startsAt : '',
        location: typeof body.location === 'string' ? body.location : '',
        capacity: typeof body.capacity === 'number' ? body.capacity : Number(body.capacity),
        priceCents: typeof body.priceCents === 'number' ? body.priceCents : Number(body.priceCents),
      });
      return reply.code(201).send({ event });
    } catch (err) {
      return handleEventError(reply, err);
    }
  });

  app.get<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const organizerId = request.user?.id ?? '';
      try {
        const event = await getOrganizerEvent(pool, organizerId, request.params.eventId);
        return reply.code(200).send({ event });
      } catch (err) {
        return handleEventError(reply, err);
      }
    },
  );

  app.patch<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const organizerId = request.user?.id ?? '';
      const body = (request.body ?? {}) as Record<string, unknown>;

      try {
        const event = await updateOrganizerEvent(pool, organizerId, request.params.eventId, {
          name: typeof body.name === 'string' ? body.name : undefined,
          startsAt: typeof body.startsAt === 'string' ? body.startsAt : undefined,
          location: typeof body.location === 'string' ? body.location : undefined,
          capacity: body.capacity !== undefined ? Number(body.capacity) : undefined,
          priceCents: body.priceCents !== undefined ? Number(body.priceCents) : undefined,
        });
        return reply.code(200).send({ event });
      } catch (err) {
        return handleEventError(reply, err);
      }
    },
  );

  app.post<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/publish',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const organizerId = request.user?.id ?? '';
      try {
        const event = await publishOrganizerEvent(pool, organizerId, request.params.eventId);
        return reply.code(200).send({ event });
      } catch (err) {
        return handleEventError(reply, err);
      }
    },
  );
}
