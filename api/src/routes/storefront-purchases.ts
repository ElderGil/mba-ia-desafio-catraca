import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { AppConfig } from '../config.js';
import { buildRequireParticipant } from '../middleware/auth.js';
import {
  createPurchase,
  EventNotAvailableError,
  InvalidPurchaseRequestError,
  SoldOutError,
} from '../services/purchase-service.js';

export function registerStorefrontPurchaseRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: AppConfig,
): void {
  const requireParticipant = buildRequireParticipant(pool);

  app.post<{ Params: { eventId: string } }>(
    '/api/events/:eventId/purchases',
    { preHandler: requireParticipant },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const cardNumber = typeof body.cardNumber === 'string' ? body.cardNumber : '';
      const participantId = request.user?.id ?? '';
      const buyerEmail = request.user?.email ?? '';

      try {
        const result = await createPurchase(pool, config, {
          eventId: request.params.eventId,
          participantId,
          buyerEmail,
          cardNumber,
        });

        return reply.code(202).send({
          ticketId: result.ticketId,
          code: result.code,
          status: result.status,
        });
      } catch (err) {
        if (err instanceof InvalidPurchaseRequestError) {
          return reply.code(422).send({ error: 'invalid_request', message: err.message });
        }
        if (err instanceof EventNotAvailableError) {
          return reply.code(404).send({ error: 'event_not_available', message: err.message });
        }
        if (err instanceof SoldOutError) {
          return reply.code(409).send({ error: 'sold_out', message: 'Ingressos esgotados' });
        }
        throw err;
      }
    },
  );
}
