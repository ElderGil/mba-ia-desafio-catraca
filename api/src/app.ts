import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { AppConfig } from './config.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerEventRoutes } from './routes/events.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerMyTicketsRoutes } from './routes/my-tickets.js';
import { registerOrganizerOperationRoutes } from './routes/organizer-operations.js';
import { registerPartnerRoutes } from './routes/partner.js';
import { registerStorefrontPurchaseRoutes } from './routes/storefront-purchases.js';
import { PaymentWorker } from './services/payment-worker.js';

export interface BuildAppDeps {
  pool: Pool;
  config: AppConfig;
  startWorker?: boolean;
}

export async function buildApp(deps: BuildAppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: process.env.NODE_ENV !== 'test',
  });

  await app.register(cookie);

  const worker = new PaymentWorker(deps.pool, process.env.NODE_ENV === 'test' ? 50 : 200);
  if (deps.startWorker !== false) {
    worker.start();
    app.addHook('onClose', async () => {
      await worker.stop();
    });
  }

  registerHealthRoutes(app, deps.pool);
  registerAuthRoutes(app, deps.pool);
  registerEventRoutes(app, deps.pool);
  registerStorefrontPurchaseRoutes(app, deps.pool, deps.config);
  registerMyTicketsRoutes(app, deps.pool);
  await registerPartnerRoutes(app, deps.pool, deps.config);
  registerOrganizerOperationRoutes(app, deps.pool);

  return app;
}
