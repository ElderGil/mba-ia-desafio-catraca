import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildRequireParticipant } from '../middleware/auth.js';
import { listTicketsByParticipant } from '../services/purchase-service.js';

export function registerMyTicketsRoutes(app: FastifyInstance, pool: Pool): void {
  const requireParticipant = buildRequireParticipant(pool);

  app.get('/api/me/tickets', { preHandler: requireParticipant }, async (request, reply) => {
    const participantId = request.user?.id ?? '';
    const tickets = await listTicketsByParticipant(pool, participantId);
    return reply.code(200).send({ tickets });
  });
}
