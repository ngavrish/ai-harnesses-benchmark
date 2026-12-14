import path from 'node:path';

export interface Config {
  port: number;
  dataDir: string;
  jwtSecret?: string;
  rateLimit: number;
  testClock: boolean;
  env: Record<string, string | undefined>;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const rl = Number(env.RATE_LIMIT);
  return {
    port: env.PORT !== undefined && env.PORT !== '' ? Number(env.PORT) : 8080,
    dataDir: path.resolve(env.DATA_DIR || './data'),
    jwtSecret: env.JWT_SECRET || undefined,
    rateLimit: Number.isInteger(rl) && rl > 0 ? rl : 600,
    testClock: env.TEST_CLOCK === '1' || env.TEST_CLOCK === 'true',
    env: { ...env },
  };
}
