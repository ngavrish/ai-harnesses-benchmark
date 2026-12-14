import { createServer, type Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { Db, Clock } from './db.js';
import { App, Config } from './core.js';
import { handle, verifyToken } from './http.js';
import './api.js';
import './modules.js';
import { flushThresholds, deliverTick, markAllMonths } from './events.js';
import { touchHooks } from './api.js';
import { backgroundTick } from './background.js';

export interface Running {
  app: App;
  server: Server;
  port: number;
  close(): Promise<void>;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    dataDir: env.DATA_DIR || './data',
    paybillUrl: env.PAYBILL_URL,
    paybillKey: env.PAYBILL_KEY,
    paybillSecret: env.PAYBILL_WEBHOOK_SECRET,
    llmUrl: env.LLM_BASE_URL,
    llmKey: env.LLM_API_KEY,
    llmModel: env.LLM_MODEL,
    olUrl: env.OPENLEDGER_URL,
    olKey: env.OPENLEDGER_KEY,
    rateLimit: Number(env.RATE_LIMIT) > 0 ? Number(env.RATE_LIMIT) : 600,
    testClock: env.TEST_CLOCK === '1',
  };
}

touchHooks.push(markAllMonths);

export async function start(cfg: Config, port: number): Promise<Running> {
  const db = new Db(cfg.dataDir);
  db.preCommit.push(flushThresholds);
  const clock = new Clock(db, cfg.testClock);
  const app: App = { db, clock, cfg, secret: db.jwtSecret() };
  const server = createServer((req, res) => {
    handle(app, req, res).catch((e) => {
      console.error(e);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  server.keepAliveTimeout = 30000;

  // ---------- live ----------
  const wss = new WebSocketServer({ noServer: true });
  const subs = new Map<string, Set<{ ws: WebSocket; uid: string; seq: number; bill: number }>>();
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const m = /^\/api\/households\/([^/]+)\/live\/?$/.exec(url.pathname);
    const reject = (code: number, text: string) => {
      socket.write(`HTTP/1.1 ${code} ${text}\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    if (!m) return reject(404, 'Not Found');
    const uid = verifyToken(app, url.searchParams.get('token'));
    if (!uid) return reject(401, 'Unauthorized');
    const hid = m[1];
    const hh = db.get<{ seq: number; billing_ver: number }>('SELECT h.seq, h.billing_ver FROM households h JOIN members mm ON mm.hid=h.id WHERE h.id=? AND mm.user_id=?', hid, uid);
    if (!hh) return reject(404, 'Not Found');
    wss.handleUpgrade(req, socket, head, (ws) => {
      const sub = { ws, uid, seq: hh.seq, bill: hh.billing_ver };
      let set = subs.get(hid);
      if (!set) subs.set(hid, (set = new Set()));
      set.add(sub);
      ws.on('close', () => set!.delete(sub));
      ws.on('error', () => set!.delete(sub));
      ws.on('message', () => undefined);
    });
  });
  const livePoll = () => {
    for (const [hid, set] of subs) {
      if (!set.size) {
        subs.delete(hid);
        continue;
      }
      const h = db.get<{ seq: number; billing_ver: number }>('SELECT seq, billing_ver FROM households WHERE id=?', hid);
      const members = new Set(db.all<{ user_id: string }>('SELECT user_id FROM members WHERE hid=?', hid).map((x) => x.user_id));
      for (const s of set) {
        if (!h || !members.has(s.uid) || !db.get('SELECT 1 FROM users WHERE id=?', s.uid)) {
          s.ws.close(4404, 'not a member');
          set.delete(s);
          continue;
        }
        if (h.seq !== s.seq) {
          s.seq = h.seq;
          s.ws.send(JSON.stringify({ type: 'changes', cursor: h.seq }));
        }
        if (h.billing_ver !== s.bill) {
          s.bill = h.billing_ver;
          s.ws.send(JSON.stringify({ type: 'billing' }));
        }
      }
    }
  };

  const timers: NodeJS.Timeout[] = [];
  const loop = (fn: () => unknown, ms: number) => {
    let busy = false;
    timers.push(
      setInterval(async () => {
        if (busy) return;
        busy = true;
        try {
          await fn();
        } catch (e) {
          console.error('background', e);
        } finally {
          busy = false;
        }
      }, ms),
    );
  };
  loop(() => clock.refresh(), 250);
  loop(livePoll, 150);
  loop(() => deliverTick(app), 200);
  loop(() => backgroundTick(app), 500);

  await new Promise<void>((resolve) => server.listen(port, resolve));
  const addr = server.address();
  const actual = typeof addr === 'object' && addr ? addr.port : port;
  return {
    app,
    server,
    port: actual,
    async close() {
      timers.forEach(clearInterval);
      for (const set of subs.values()) for (const s of set) s.ws.terminate();
      wss.close();
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      db.db.close();
    },
  };
}
