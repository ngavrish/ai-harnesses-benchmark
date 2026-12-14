import http from 'node:http';
import { openDb, closeDb } from './core/db.js';
import { initSecret } from './core/auth.js';
import { refreshClock } from './core/clock.js';
import { handle } from './app.js';
import { attachLive, stopLive } from './live/live.js';
import './modules/index.js';
import { startBackground, stopBackground } from './modules/background.js';

export interface Running {
  server: http.Server;
  port: number;
  close(): Promise<void>;
}

export async function startServer(port: number, dataDir: string): Promise<Running> {
  openDb(dataDir);
  initSecret();
  refreshClock();
  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      console.error(e);
      try {
        res.writeHead(500);
        res.end();
      } catch {}
    });
  });
  server.keepAliveTimeout = 65_000;
  attachLive(server);
  await new Promise<void>((resolve) => server.listen(port, resolve));
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  startBackground();
  return {
    server,
    port: actualPort,
    async close() {
      stopBackground();
      stopLive();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      closeDb();
    },
  };
}
