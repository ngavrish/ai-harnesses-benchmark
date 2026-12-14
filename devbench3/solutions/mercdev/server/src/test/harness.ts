import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, configFromEnv, type Running } from '../server.js';

export interface Resp {
  status: number;
  body: any;
  headers: Headers;
}

export class T {
  run!: Running;
  dir!: string;
  base!: string;
  async start(env: Record<string, string> = {}, dir?: string): Promise<this> {
    this.dir = dir ?? mkdtempSync(join(tmpdir(), 'fb-'));
    this.run = await start(configFromEnv({ DATA_DIR: this.dir, TEST_CLOCK: '1', ...env }), 0);
    this.base = `http://127.0.0.1:${this.run.port}`;
    return this;
  }
  async stop(keep = false): Promise<void> {
    await this.run.close();
    if (!keep) rmSync(this.dir, { recursive: true, force: true });
  }
  async req(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}): Promise<Resp> {
    const res = await fetch(this.base + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: any = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* raw */
    }
    return { status: res.status, body: parsed, headers: res.headers };
  }
  private n = 0;
  async user(email?: string): Promise<{ token: string; id: string; email: string }> {
    const e = email ?? `u${Date.now()}${this.n++}@x.io`;
    const r = await this.req('POST', '/api/auth/register', { email: e, password: 'password1' });
    if (r.status !== 201) throw new Error('register failed ' + JSON.stringify(r.body));
    return { token: r.body.token, id: r.body.user.id, email: e };
  }
  /** user + household; returns api helper bound to household */
  async hh(base = 'USD'): Promise<HHApi> {
    const u = await this.user();
    const h = await this.req('POST', '/api/households', { name: 'Home', baseCurrency: base }, u.token);
    return new HHApi(this, u.token, h.body.id, u);
  }
}

export class HHApi {
  constructor(public t: T, public token: string, public hid: string, public user: { id: string; email: string; token: string }) {}
  as(token: string): HHApi {
    return new HHApi(this.t, token, this.hid, this.user);
  }
  req(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<Resp> {
    return this.t.req(method, `/api/households/${this.hid}${path}`, body, this.token, headers);
  }
  get = (p: string, h?: Record<string, string>) => this.req('GET', p, undefined, h);
  post = (p: string, b?: unknown, h?: Record<string, string>) => this.req('POST', p, b ?? {}, h);
  put = (p: string, b?: unknown) => this.req('PUT', p, b ?? {});
  patch = (p: string, b?: unknown, h?: Record<string, string>) => this.req('PATCH', p, b ?? {}, h);
  del = (p: string, h?: Record<string, string>) => this.req('DELETE', p, undefined, h);
  setPlan(plan: 'free' | 'plus' | 'family'): void {
    const sub = plan === 'free' ? null : JSON.stringify({ id: 'sub_' + this.hid, plan, status: 'active', currentPeriodEnd: '2099-01-01T00:00:00Z', cancelAtPeriodEnd: false, pastDueSince: null, version: 1 });
    this.t.run.app.db.run('UPDATE households SET sub=?, eff_plan=? WHERE id=?', sub, plan, this.hid);
  }
  async account(name = 'Cash', currency = 'USD', openingBalance = 0): Promise<any> {
    const r = await this.post('/accounts', { name, currency, openingBalance });
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    return r.body;
  }
  async category(name = 'Food', kind = 'expense'): Promise<any> {
    const r = await this.post('/categories', { name, kind });
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    return r.body;
  }
  async tx(acc: string, cat: string, amount: number, date = '2026-03-05', type = 'expense', extra: any = {}): Promise<any> {
    const r = await this.post('/transactions', { type, date, accountId: acc, amount, splits: [{ categoryId: cat, amount }], payee: 'Shop', ...extra });
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    return r.body;
  }
  async member(role: 'editor' | 'viewer' = 'editor'): Promise<{ token: string; id: string; email: string; api: HHApi }> {
    const u = await this.t.user();
    const r = await this.post('/members', { email: u.email, role });
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    return { ...u, api: this.as(u.token) };
  }
}
