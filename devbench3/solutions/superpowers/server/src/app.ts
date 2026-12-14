import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Clock } from './clock.js';
import { type Config, loadConfig } from './config.js';
import { type Db, metaGet, metaSet, openDb, q, writeTx } from './db.js';
import './core/entities/index.js';
import { registerCoreRoutes } from './core/routes.js';
import { workers } from './core/registry.js';
import { handleRequest } from './http/pipeline.js';
import { Router } from './http/router.js';
import { Live } from './live.js';
import { newProcId } from './procs.js';
import { initModules, registerModules } from './modules/index.js';
import { schedulerWorker } from './workers/scheduler.js';

export interface App {
  config: Config;
  db: Db;
  clock: Clock;
  router: Router;
  /** unique id of this process instance (leases, idempotency ownership) */
  procId: string;
  jwtSecret: string;
  live: Live;
  server: http.Server;
  /** true once close() started */
  closing: boolean;
}

export interface Started {
  app: App;
  server: http.Server;
  port: number;
  url: string;
  close(): Promise<void>;
}

function resolveSecret(db: Db, cfg: Config): string {
  if (cfg.jwtSecret) return cfg.jwtSecret;
  return writeTx(db, () => {
    let s = metaGet(db, 'jwt_secret');
    if (!s) {
      s = crypto.randomBytes(32).toString('hex');
      metaSet(db, 'jwt_secret', s);
    }
    return s;
  });
}

/** Builds and starts the server (port 0 ⇒ random). */
export async function createServer(config: Config = loadConfig()): Promise<Started> {
  initModules();
  const db = openDb(config.dataDir);
  const clock = new Clock(db, config.testClock);
  const router = new Router();
  const server = http.createServer();
  const app: App = {
    config,
    db,
    clock,
    router,
    procId: newProcId(),
    jwtSecret: resolveSecret(db, config),
    live: undefined as unknown as Live,
    server,
    closing: false,
  };
  app.live = new Live(app);
  registerCoreRoutes(router, app);
  registerModules(router, app);
  server.on('request', (req, res) => {
    handleRequest(app, req, res).catch((e) => {
      console.error(e);
      try {
        res.writeHead(500);
        res.end();
      } catch {}
    });
  });
  server.on('upgrade', (req, socket, head) => app.live.handleUpgrade(req, socket, head));
  const heartbeat = () => {
    try {
      writeTx(db, () => {
        q(db, 'INSERT INTO procs(id, heartbeat) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET heartbeat = excluded.heartbeat').run(app.procId, Date.now());
        q(db, 'DELETE FROM procs WHERE heartbeat < ?').run(Date.now() - 3600000);
      });
    } catch {}
  };
  heartbeat();
  const timers: NodeJS.Timeout[] = [setInterval(heartbeat, 1000)];
  for (const w of [schedulerWorker, ...workers]) {
    let running = false;
    timers.push(
      setInterval(() => {
        if (running || app.closing) return;
        running = true;
        Promise.resolve()
          .then(() => w.run(app))
          .catch((e) => console.error(`worker ${w.name} failed`, e))
          .finally(() => {
            running = false;
          });
      }, w.intervalMs),
    );
  }
  app.live.start();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  return {
    app,
    server,
    port,
    url: `http://127.0.0.1:${port}`,
    async close() {
      app.closing = true;
      for (const t of timers) clearInterval(t);
      app.live.stop();
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      try {
        db.close();
      } catch {}
    },
  };
}
