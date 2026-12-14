import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, type Running } from '../src/server.js';

export interface Api {
  base: string;
  srv: Running;
  dir: string;
  call(method: string, p: string, body?: unknown, token?: string, headers?: Record<string, string>): Promise<{ status: number; body: any; headers: Headers }>;
  user(email?: string): Promise<{ token: string; id: string; email: string }>;
  household(token: string, base?: string): Promise<string>;
  close(): Promise<void>;
}

let counter = 0;
export async function startApi(): Promise<Api> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-test-'));
  const srv = await startServer(0, dir);
  const base = `http://127.0.0.1:${srv.port}`;
  const api: Api = {
    base,
    srv,
    dir,
    async call(method, p, body, token, headers = {}) {
      const h: Record<string, string> = { ...headers };
      if (body !== undefined) h['Content-Type'] = 'application/json';
      if (token) h.Authorization = `Bearer ${token}`;
      const r = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
      const txt = await r.text();
      let parsed: any = txt;
      try {
        parsed = txt ? JSON.parse(txt) : null;
      } catch {}
      return { status: r.status, body: parsed, headers: r.headers };
    },
    async user(email) {
      const e = email ?? `u${++counter}_${Date.now()}@test.io`;
      const r = await api.call('POST', '/api/auth/register', { email: e, password: 'password123' });
      if (r.status !== 201) throw new Error('register failed ' + JSON.stringify(r.body));
      return { token: r.body.token, id: r.body.user.id, email: e };
    },
    async household(token, baseCur = 'USD') {
      const r = await api.call('POST', '/api/households', { name: 'Home', baseCurrency: baseCur }, token);
      if (r.status !== 201) throw new Error('household failed ' + JSON.stringify(r.body));
      return r.body.id;
    },
    async close() {
      await srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  return api;
}
