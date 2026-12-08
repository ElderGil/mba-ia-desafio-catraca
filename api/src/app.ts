import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { AppConfig } from './config.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerEventRoutes } from './routes/events.js';
import { registerHealthRoutes } from './routes/health.js';

export interface BuildAppDeps {
  pool: Pool;
  config: AppConfig;
}

export async function buildApp(deps: BuildAppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: process.env.NODE_ENV !== 'test',
  });

  await app.register(cookie);

  registerHealthRoutes(app, deps.pool);
  registerAuthRoutes(app, deps.pool);
  registerEventRoutes(app, deps.pool);

  return app;
}
