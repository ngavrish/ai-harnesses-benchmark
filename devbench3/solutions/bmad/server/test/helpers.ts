import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, type RunningServer } from '../src/app.js';

export interface TestServer {
  base: string;
  port: number;
  dataDir: string;
  srv: RunningServer;
  close(): Promise<void>;
}

export async function startTestServer(env: Record<string, string> = {}): Promise<TestServer> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-test-'));
  const srv = await startServer({ port: 0, dataDir, env: { TEST_CLOCK: '1', RATE_LIMIT: '100000', ...env } });
  const base = `http://127.0.0.1:${srv.port}`;
  return {
    base,
    port: srv.port,
    dataDir,
    srv,
    async close() {
      await srv.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export interface ApiResponse<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

export function client(base: string, token?: string) {
  const call = async <T = any>(method: string, p: string, body?: unknown, headers: Record<string, string> = {}): Promise<ApiResponse<T>> => {
    const h: Record<string, string> = { ...headers };
    if (token) h.Authorization = `Bearer ${token}`;
    if (body !== undefined) h['Content-Type'] = 'application/json';
    const res = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await res.text();
    let parsed: any = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {}
    return { status: res.status, body: parsed, headers: res.headers };
  };
  return {
    token,
    get: <T = any>(p: string, headers?: Record<string, string>) => call<T>('GET', p, undefined, headers),
    post: <T = any>(p: string, body?: unknown, headers?: Record<string, string>) => call<T>('POST', p, body ?? {}, headers),
    put: <T = any>(p: string, body?: unknown, headers?: Record<string, string>) => call<T>('PUT', p, body ?? {}, headers),
    patch: <T = any>(p: string, body?: unknown, headers?: Record<string, string>) => call<T>('PATCH', p, body ?? {}, headers),
    del: <T = any>(p: string, headers?: Record<string, string>) => call<T>('DELETE', p, undefined, headers),
    call,
  };
}

let counter = 0;
/** register a fresh user and return an authed client */
export async function newUser(base: string, email?: string) {
  const e = email ?? `u${Date.now()}_${counter++}@test.dev`;
  const r = await client(base).post('/api/auth/register', { email: e, password: 'password123' });
  if (r.status !== 201) throw new Error('register failed ' + JSON.stringify(r.body));
  return { ...client(base, r.body.token), userId: r.body.user.id as string, email: e };
}

/** user + household (owner) */
export async function newHousehold(base: string, currency = 'USD') {
  const u = await newUser(base);
  const h = await u.post('/api/households', { name: 'Home', baseCurrency: currency });
  const H = `/api/households/${h.body.id}`;
  return { u, hid: h.body.id as string, H };
}
