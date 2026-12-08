import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { runMigrations } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { runSeed } from './db/seed.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);

  await runMigrations(pool);
  await runSeed(pool);

  const app = await buildApp({ pool, config });

  const shutdown = async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown();
  });
  process.on('SIGTERM', () => {
    void shutdown();
  });

  await app.listen({ host: '0.0.0.0', port: config.port });
}

void main().catch((err) => {
  console.error('[api] Falha fatal na inicialização:', err);
  process.exit(1);
});
