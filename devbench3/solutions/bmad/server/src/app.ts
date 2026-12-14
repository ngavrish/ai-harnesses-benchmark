import path from 'node:path';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { openDb, setDb, db } from './db.js';
import { initClock, refreshClock } from './clock.js';
import { initAuth } from './auth.js';
import { closeRateLimit, initRateLimit } from './ratelimit.js';
import { createHttpServer } from './http.js';
import { attachLive, stopLive } from './live.js';
import { startScheduler, stopScheduler } from './scheduler.js';
import './entities/account.js';
import './entities/category.js';
import './entities/transaction.js';
import './entities/budget.js';
import './entities/recurring.js';
import { modules } from './modules.js';

export interface ServerOptions {
  port?: number;
  dataDir?: string;
  env?: Record<string, string | undefined>;
}

export interface RunningServer {
  port: number;
  server: http.Server;
  close(): Promise<void>;
}

let registered = false;
let config: Record<string, string | undefined> = {};

export function env(name: string): string | undefined {
  return config[name];
}

export async function startServer(opts: ServerOptions = {}): Promise<RunningServer> {
  config = { ...process.env, ...(opts.env ?? {}) };
  const dataDir = path.resolve(opts.dataDir ?? config.DATA_DIR ?? './data');
  const d = openDb(path.join(dataDir, 'db.sqlite'));
  initClock(config.TEST_CLOCK === '1');
  initAuth(config.JWT_SECRET);
  initRateLimit(dataDir, Number(config.RATE_LIMIT ?? 600) || 600);
  if (!registered) {
    for (const m of modules) m.register();
    registered = true;
  }
  for (const m of modules) m.migrate?.();
  const server = createHttpServer();
  attachLive(server);
  const port = opts.port ?? Number(config.PORT ?? 8080);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => resolve());
  });
  const clockTimer = setInterval(() => {
    try {
      refreshClock();
    } catch {}
  }, 250);
  clockTimer.unref();
  startScheduler();
  for (const m of modules) m.start?.();
  return {
    port: (server.address() as AddressInfo).port,
    server,
    async close() {
      clearInterval(clockTimer);
      for (const m of modules) m.stop?.();
      stopScheduler();
      stopLive();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      closeRateLimit();
      d.close();
      if (db() === d) setDb(null);
    },
  };
}
