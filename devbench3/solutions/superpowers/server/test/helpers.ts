import { type ChildProcess, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { createServer, type App } from '../src/app.js';
import { loadConfig } from '../src/config.js';

export interface ApiResponse {
  status: number;
  body: any;
  headers: Headers;
}

export type ApiFn = (method: string, path: string, body?: unknown, token?: string, headers?: Record<string, string>) => Promise<ApiResponse>;

export function makeApi(url: string): ApiFn {
  return async (method, p, body, token, headers = {}) => {
    const h: Record<string, string> = { ...headers };
    if (token) h.Authorization = `Bearer ${token}`;
    let payload: string | undefined;
    if (body !== undefined) {
      h['Content-Type'] = h['Content-Type'] ?? 'application/json';
      payload = typeof body === 'string' && h['Content-Type'] !== 'application/json' ? body : typeof body === 'string' && headers['X-Raw'] ? body : JSON.stringify(body);
    }
    const res = await fetch(url + p, { method, headers: h, body: payload });
    const text = await res.text();
    let parsed: any = undefined;
    if (text.length) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    return { status: res.status, body: parsed, headers: res.headers };
  };
}

export interface TestServer {
  url: string;
  port: number;
  app: App;
  dataDir: string;
  api: ApiFn;
  /** registers a fresh user (random email unless given) */
  register(email?: string, password?: string): Promise<{ token: string; user: { id: string; email: string } }>;
  close(): Promise<void>;
}

/** Starts the app in-process on a random port with a temp DATA_DIR. env overrides (e.g. { TEST_CLOCK: '1', RATE_LIMIT: '5' }). */
export async function startTestServer(env: Record<string, string> = {}): Promise<TestServer> {
  const dataDir = env.DATA_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), 'fb-test-'));
  const cfg = loadConfig({ PORT: '0', JWT_SECRET: 'test-secret', ...env, DATA_DIR: dataDir });
  const s = await createServer(cfg);
  const api = makeApi(s.url);
  return {
    url: s.url,
    port: s.port,
    app: s.app,
    dataDir,
    api,
    async register(email, password = 'password123') {
      const e = email ?? `u${crypto.randomBytes(6).toString('hex')}@example.com`;
      const r = await api('POST', '/api/auth/register', { email: e, password });
      if (r.status !== 201) throw new Error(`register failed ${r.status} ${JSON.stringify(r.body)}`);
      return r.body;
    },
    async close() {
      await s.close();
      if (!env.DATA_DIR) fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

/** Convenience: register user + create household (+ optional accounts/categories). */
export async function setupHousehold(ts: TestServer, baseCurrency = 'USD') {
  const { token, user } = await ts.register();
  const h = await ts.api('POST', '/api/households', { name: 'Home', baseCurrency }, token);
  const hid = h.body.id as string;
  const H = `/api/households/${hid}`;
  const acc = async (name: string, currency = baseCurrency, openingBalance = 0) =>
    (await ts.api('POST', `${H}/accounts`, { name, currency, openingBalance }, token)).body;
  const cat = async (name: string, kind: 'income' | 'expense' = 'expense') => (await ts.api('POST', `${H}/categories`, { name, kind }, token)).body;
  return { token, user, hid, H, acc, cat };
}

export const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export interface SpawnedServer {
  url: string;
  port: number;
  proc: ChildProcess;
  api: ApiFn;
  /** SIGKILL and wait for exit */
  kill(): Promise<void>;
  /** SIGTERM and wait for exit */
  stop(): Promise<void>;
}

export async function freePort(): Promise<number> {
  const net = await import('node:net');
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, () => {
      const p = (srv.address() as { port: number }).port;
      srv.close(() => resolve(p));
    });
  });
}

/** Spawns the BUILT server (dist/index.js; run `npm run build` first) and waits for /api/health. */
export async function spawnServer(opts: { port?: number; dataDir: string; env?: Record<string, string> }): Promise<SpawnedServer> {
  const port = opts.port ?? (await freePort());
  const proc = spawn(process.execPath, [path.join(serverRoot, 'dist/index.js')], {
    env: { ...process.env, PORT: String(port), DATA_DIR: opts.dataDir, JWT_SECRET: 'test-secret', ...(opts.env ?? {}) },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const url = `http://127.0.0.1:${port}`;
  const exited = new Promise<void>((r) => proc.once('exit', () => r()));
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      const r = await fetch(url + '/api/health');
      if (r.ok) break;
    } catch {}
    if (Date.now() > deadline || proc.exitCode !== null) throw new Error('spawned server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    url,
    port,
    proc,
    api: makeApi(url),
    async kill() {
      if (proc.exitCode === null) proc.kill('SIGKILL');
      await exited;
    },
    async stop() {
      if (proc.exitCode === null) proc.kill('SIGTERM');
      await exited;
    },
  };
}

/**
 * Timing assertions inside `npm test` run on loaded CI machines (and under coverage instrumentation), so they get a
 * generous multiplier; the real performance checks live in `scripts/perf.mjs`. PERF_STRICT=1 uses the spec limits.
 */
export const perfMs = (ms: number): number => (process.env.PERF_STRICT === '1' ? ms : ms * 4);

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Opens a WebSocket; resolves on open, rejects with 'status NNN' on HTTP rejection. next(pred) waits for a matching message. */
export function openWs(url: string): Promise<{ ws: WebSocket; messages: any[]; closed: Promise<number>; next(pred?: (m: any) => boolean, ms?: number): Promise<any> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: any[] = [];
    const waiters: Array<() => void> = [];
    ws.on('message', (d) => {
      messages.push(JSON.parse(String(d)));
      waiters.splice(0).forEach((w) => w());
    });
    const closed = new Promise<number>((r) => ws.on('close', (code) => r(code)));
    ws.on('open', () =>
      resolve({
        ws,
        messages,
        closed,
        next(pred = () => true, ms = 1500) {
          return new Promise((res, rej) => {
            const t = setTimeout(() => rej(new Error('timeout waiting for message')), ms);
            const check = () => {
              const m = messages.find(pred);
              if (m) {
                clearTimeout(t);
                res(m);
              } else waiters.push(check);
            };
            check();
          });
        },
      }),
    );
    ws.on('unexpected-response', (_req, res) => reject(new Error(`status ${res.statusCode}`)));
    ws.on('error', reject);
  });
}


/** Test-only: give a household an active paid plan if the billing module is installed (so plan limits do not interfere). */
export function grantPlan(ts: TestServer, hid: string, plan = 'family'): void {
  try {
    ts.app.db
      .prepare(`INSERT INTO billing(hid, sub_id, plan, status, eff_plan) VALUES (?, ?, ?, 'active', ?) ON CONFLICT(hid) DO UPDATE SET sub_id = excluded.sub_id, plan = excluded.plan, status = 'active', eff_plan = excluded.eff_plan`)
      .run(hid, `test-sub-${hid}`, plan, plan);
  } catch {
    /* billing module absent */
  }
}
