import type { FastifyError, FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { AppConfig } from '../config.js';
import { buildRequirePartnerApiKey } from '../middleware/auth.js';
import { isValidEmail } from '../services/auth-service.js';
import { listPublicEvents } from '../services/event-service.js';
import { isValidCardNumber } from '../services/gateway-simulator.js';
import {
  createPurchase,
  EventNotAvailableError,
  getTicketById,
  InvalidPurchaseRequestError,
  SoldOutError,
} from '../services/purchase-service.js';

const PARSE_ERROR_CODES = new Set([
  'FST_ERR_CTP_INVALID_JSON_BODY',
  'FST_ERR_CTP_EMPTY_JSON_BODY',
  'FST_ERR_CTP_INVALID_MEDIA_TYPE',
  'FST_ERR_CTP_INVALID_CONTENT_LENGTH',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function registerPartnerRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: AppConfig,
): Promise<void> {
  const requirePartnerApiKey = buildRequirePartnerApiKey(config.partnerApiKey);

  await app.register(
    async (partnerApp) => {
      partnerApp.addHook('onRequest', requirePartnerApiKey);

      partnerApp.setErrorHandler(async (err: FastifyError, _request, reply) => {
        if (
          (typeof err.code === 'string' && PARSE_ERROR_CODES.has(err.code)) ||
          err.statusCode === 400
        ) {
          return reply.code(422).send({ error: 'invalid_request' });
        }
        throw err;
      });

      partnerApp.get('/events', async (_request, reply) => {
        const events = await listPublicEvents(pool);
        const payload = events.map((event) => ({
          id: event.id,
          name: event.name,
          startsAt: event.startsAt,
          priceCents: event.priceCents,
          availableSeats: event.availableSeats,
        }));
        return reply.code(200).send(payload);
      });

      partnerApp.post<{ Params: { eventId: string } }>(
        '/events/:eventId/purchases',
        async (request, reply) => {
          const body = request.body;
          if (!isPlainObject(body)) {
            return reply.code(422).send({ error: 'invalid_request' });
          }

          const { buyerEmail, cardNumber } = body;
          if (
            typeof buyerEmail !== 'string' ||
            typeof cardNumber !== 'string' ||
            !isValidEmail(buyerEmail) ||
            !isValidCardNumber(cardNumber)
          ) {
            return reply.code(422).send({ error: 'invalid_request' });
          }

          try {
            const result = await createPurchase(pool, config, {
              eventId: request.params.eventId,
              participantId: null,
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
              return reply.code(422).send({ error: 'invalid_request' });
            }
            if (err instanceof EventNotAvailableError) {
              return reply.code(404).send({ error: 'event_not_available' });
            }
            if (err instanceof SoldOutError) {
              return reply.code(409).send({ error: 'sold_out' });
            }
            throw err;
          }
        },
      );

      partnerApp.get<{ Params: { ticketId: string } }>(
        '/tickets/:ticketId',
        async (request, reply) => {
          const ticket = await getTicketById(pool, request.params.ticketId);
          if (!ticket) {
            return reply.code(404).send({ error: 'ticket_not_found' });
          }
          return reply.code(200).send({
            ticketId: ticket.ticketId,
            code: ticket.code,
            eventId: ticket.eventId,
            status: ticket.status,
            checkedIn: ticket.checkedIn,
          });
        },
      );
    },
    { prefix: '/api/partner' },
  );
}
