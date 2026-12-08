import { Pool } from 'pg';

export function createPool(databaseUrl: string): Pool {
  return new Pool({
    connectionString: databaseUrl,
    max: 40,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 30000,
  });
}
