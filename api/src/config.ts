export interface AppConfig {
  databaseUrl: string;
  port: number;
  partnerApiKey: string;
  gatewayMode: 'simulated';
  gatewayFastDelayMs?: number;
  gatewaySlowDelayMs?: number;
}

function parseOptionalMs(raw: string | undefined): number | undefined {
  if (!raw || raw.trim() === '') return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return parsed;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL é obrigatória');
  }

  const port = Number(env.PORT ?? '3001');
  const partnerApiKey = env.PARTNER_API_KEY ?? 'catraca-partner-dev-key-2026';

  return {
    databaseUrl,
    port: Number.isFinite(port) && port > 0 ? port : 3001,
    partnerApiKey,
    gatewayMode: 'simulated',
    gatewayFastDelayMs: parseOptionalMs(env.GATEWAY_FAST_DELAY_MS),
    gatewaySlowDelayMs: parseOptionalMs(env.GATEWAY_SLOW_DELAY_MS),
  };
}
