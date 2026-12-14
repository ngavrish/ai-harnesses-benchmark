import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../src/App';
import { ControllerContext } from '../src/context';
import { Controller } from '../src/controller';
import type { ControllerOptions } from '../src/controller';
import { Store } from '../src/store';

export interface Req {
  method: string;
  path: string;
  url: string;
  body: any;
  headers: Record<string, string>;
}

export type Reply = { status?: number; body?: unknown; headers?: Record<string, string>; text?: string } | Response;
export type Handler = (req: Req) => Reply | undefined | Promise<Reply | undefined>;

export function json(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export function apiError(status: number, code: string, extra: Record<string, unknown> = {}): Response {
  return json(status, { error: { code, message: `${code} happened`, ...extra } });
}

export interface FetchMock {
  calls: Req[];
  offline: boolean;
  handlers: Handler[];
}

export function installFetch(...handlers: Handler[]): FetchMock {
  const m: FetchMock = { calls: [], offline: false, handlers };
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const u = new URL(url);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const req: Req = {
      method: init?.method ?? 'GET',
      path: u.pathname + u.search,
      url,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      headers,
    };
    m.calls.push(req);
    if (m.offline) throw new TypeError('Failed to fetch');
    for (const h of m.handlers) {
      const r = await h(req);
      if (r === undefined) continue;
      if (r instanceof Response) return r;
      if (r.text !== undefined) return new Response(r.text, { status: r.status ?? 200, headers: r.headers });
      return json(r.status ?? 200, r.body);
    }
    return apiError(404, 'NOT_FOUND');
  }) as typeof fetch;
  return m;
}

/** In-memory fake of the sync-related parts of the server. */
export class FakeServer {
  entities: Record<string, Record<string, any>> = {};
  log: { seq: number; entity: string; id: string }[] = [];
  seq = 0;
  role = 'owner';
  households: any[] = [];
  rejectNext: { code: string; limit?: string } | null = null;
  gone = false;
  billing: any = {
    plan: 'free',
    status: 'none',
    usage: { members: 1, accounts: 0, recurring: 0, assistantMessages: 0 },
    limits: { members: 2, accounts: 5, recurring: 2, importRows: 500, assistantMessages: null },
  };
  rates: any[] = [];
  syncCalls: any[] = [];

  put(entity: string, data: any) {
    this.entities[entity] = this.entities[entity] ?? {};
    this.entities[entity][data.id] = data;
    this.log.push({ seq: ++this.seq, entity, id: data.id });
  }

  remove(entity: string, id: string) {
    delete this.entities[entity]?.[id];
    this.log.push({ seq: ++this.seq, entity, id });
  }

  handler: Handler = (req) => {
    const p = req.path;
    if (p === '/api/auth/register' || p === '/api/auth/login') {
      if (req.body.password === 'wrong') return apiError(401, 'UNAUTHORIZED');
      return { status: 201, body: { user: { id: 'u1', email: req.body.email }, token: 'tok' } };
    }
    if (p === '/api/me') return { body: { user: { id: 'u1', email: 'a@b.c' }, households: this.households } };
    if (p === '/api/households' && req.method === 'POST') {
      const h = { id: `h${this.households.length + 1}`, name: req.body.name, baseCurrency: req.body.baseCurrency, role: 'owner', timezone: 'UTC' };
      this.households.push(h);
      return { status: 201, body: h };
    }
    const m = /^\/api\/households\/([^/?]+)(\/[^?]*)?(\?.*)?$/.exec(p);
    if (!m) return undefined;
    const sub = m[2] ?? '';
    if (sub === '' && req.method === 'GET') {
      const h = this.households.find((x) => x.id === m[1]);
      return h ? { body: { ...h, role: this.role } } : apiError(404, 'NOT_FOUND');
    }
    if (sub === '/rates') return { body: this.rates };
    if (sub === '/billing') return { body: this.billing };
    if (sub === '/changes') {
      if (this.gone && !p.endsWith('since=0')) {
        this.gone = false;
        return apiError(410, 'RESYNC_REQUIRED');
      }
      const since = Number(new URLSearchParams(m[3]).get('since') ?? 0);
      const latest = new Map<string, { seq: number; entity: string; id: string }>();
      for (const l of this.log) if (l.seq > since) latest.set(`${l.entity}:${l.id}`, l);
      const changes = [...latest.values()]
        .sort((a, b) => a.seq - b.seq)
        .map((l) => {
          const data = this.entities[l.entity]?.[l.id] ?? null;
          return { seq: l.seq, entity: l.entity, id: l.id, deleted: !data, data };
        });
      return { body: { cursor: this.seq, changes } };
    }
    if (sub === '/sync') {
      this.syncCalls.push(req.body);
      const results = req.body.ops.map((op: any) => this.applyOp(op));
      return { body: { results, cursor: this.seq } };
    }
    return undefined;
  };

  applyOp(op: any) {
    if (this.role === 'viewer') return { opId: op.opId, status: 'rejected', code: 'FORBIDDEN', entity: null };
    if (this.rejectNext) {
      const r = this.rejectNext;
      this.rejectNext = null;
      return { opId: op.opId, status: 'rejected', code: r.code, limit: r.limit, entity: this.entities[op.entity]?.[op.id] ?? null };
    }
    const map = (this.entities[op.entity] = this.entities[op.entity] ?? {});
    const cur = map[op.id];
    if (op.action === 'create') {
      if (cur) return { opId: op.opId, status: 'rejected', code: 'ID_TAKEN', entity: cur };
      const e = { ...op.data, id: op.id, version: 1 };
      this.put(op.entity, e);
      return { opId: op.opId, status: 'applied', entity: e };
    }
    if (op.action === 'update') {
      if (!cur) return { opId: op.opId, status: 'rejected', code: 'NOT_FOUND', entity: null };
      if (op.baseVersion < cur.version) {
        const conflicts = Object.keys(op.data);
        return { opId: op.opId, status: 'merged', conflicts, entity: cur };
      }
      const e = { ...cur, ...op.data, version: cur.version + 1 };
      this.put(op.entity, e);
      return { opId: op.opId, status: 'applied', entity: e };
    }
    if (cur) this.remove(op.entity, op.id);
    return { opId: op.opId, status: 'applied', entity: null };
  }
}

export class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  open() {
    this.onopen?.();
  }
  message(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.onclose?.();
  }
}

export function makeController(opts: ControllerOptions = {}) {
  const store = new Store(localStorage);
  const controller = new Controller(store, { WebSocketImpl: null, autoTimers: false, ...opts });
  return { store, controller };
}

export function renderApp(controller: Controller) {
  return render(
    <ControllerContext.Provider value={controller}>
      <App />
    </ControllerContext.Provider>,
  );
}

/** Set up a logged-in controller with an open household. */
export async function loggedIn(server: FakeServer, opts: ControllerOptions = {}, extra: Handler[] = []) {
  server.households = [{ id: 'h1', name: 'Home', baseCurrency: 'USD', role: server.role, timezone: 'Europe/Paris' }];
  const fm = installFetch(...extra, server.handler);
  const { store, controller } = makeController(opts);
  await controller.login('http://srv', 'a@b.c', 'password1');
  controller.openHousehold('h1');
  await controller.sync();
  return { fm, store, controller };
}

export const flush = () => new Promise((r) => setTimeout(r, 0));
