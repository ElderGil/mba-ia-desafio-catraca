import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';

export function registerHealthRoutes(app: FastifyInstance, pool: Pool): void {
  app.get('/api/health', async (_request, reply) => {
    await pool.query('SELECT 1');
    return reply.code(200).send({ status: 'ok', db: 'ok' });
  });
}
