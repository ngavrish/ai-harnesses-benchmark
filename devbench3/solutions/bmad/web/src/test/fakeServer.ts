/* In-memory fake of the Family Budget server for component tests. */
import { vi } from 'vitest';

export type Handler = (req: { method: string; path: string; query: URLSearchParams; body: unknown; headers: Record<string, string> }) =>
  | { status?: number; body?: unknown; headers?: Record<string, string>; raw?: string }
  | undefined;

export interface FakeServer {
  online: boolean;
  seq: number;
  ents: Map<string, { entity: string; id: string; data: Record<string, unknown> | null; seq: number }>;
  calls: { method: string; path: string; body: unknown }[];
  routes: [string, RegExp, Handler][];
  on(method: string, re: RegExp, h: Handler): void;
  put(entity: string, data: Record<string, unknown>): void;
  rejectNext?: { code: string; limit?: string } | null;
  role: string;
  resyncNext?: boolean;
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

export function installFakeServer(): FakeServer {
  const srv: FakeServer = {
    online: true,
    seq: 0,
    ents: new Map(),
    calls: [],
    routes: [],
    rejectNext: null,
    resyncNext: false,
    role: 'owner',
    on(method, re, h) {
      this.routes.unshift([method, re, h]);
    },
    put(entity, data) {
      this.seq += 1;
      this.ents.set(`${entity}:${String(data.id)}`, { entity, id: String(data.id), data, seq: this.seq });
    },
  };

  const H = /^\/api\/households\/([^/]+)/;
  srv.on('POST', /^\/api\/auth\/(login|register)$/, ({ body }) => {
    const b = body as { email: string; password: string };
    if (b.password === 'wrong') return { status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'bad' } } };
    return { status: 201, body: { user: { id: 'u1', email: b.email }, token: 'tok' } };
  });
  srv.on('GET', /^\/api\/me$/, () => ({
    body: { user: { id: 'u1', email: 'a@b.c' }, households: [{ id: 'h1', name: 'Home', baseCurrency: 'USD', role: 'owner' }] },
  }));
  srv.on('POST', /^\/api\/households$/, ({ body }) => ({
    status: 201,
    body: { id: 'h2', ...(body as object), role: 'owner' },
  }));
  srv.on('GET', /^\/api\/households\/[^/]+$/, ({ path }) => ({
    body: { id: H.exec(path)?.[1], name: 'Home', baseCurrency: 'USD', role: srv.role, timezone: 'UTC' },
  }));
  srv.on('GET', /\/rates$/, () => ({ body: [] }));
  srv.on('GET', /\/budgets$/, () => ({ body: [] }));
  srv.on('GET', /\/(accounts|categories|transactions)$/, ({ path }) => {
    const type = path.endsWith('accounts') ? 'account' : path.endsWith('categories') ? 'category' : 'transaction';
    return { body: [...srv.ents.values()].filter((e) => e.entity === type && e.data).map((e) => e.data) };
  });
  srv.on('GET', /\/changes$/, ({ query }) => {
    const since = Number(query.get('since'));
    if (srv.resyncNext && since > 0) {
      srv.resyncNext = false;
      return { status: 410, body: { error: { code: 'RESYNC_REQUIRED' } } };
    }
    const changes = [...srv.ents.values()]
      .filter((e) => e.seq > since)
      .sort((a, b) => a.seq - b.seq)
      .map((e) => ({ seq: e.seq, entity: e.entity, id: e.id, deleted: !e.data, data: e.data }));
    return { body: { cursor: srv.seq, changes } };
  });
  srv.on('POST', /\/sync$/, ({ body }) => {
    const b = body as { ops: { opId: string; entity: string; action: string; id: string; data?: Record<string, unknown> }[] };
    const results = b.ops.map((op) => {
      if (srv.rejectNext) {
        const r = srv.rejectNext;
        srv.rejectNext = null;
        return { opId: op.opId, status: 'rejected', code: r.code, entity: null, ...(r.limit ? { limit: r.limit } : {}) };
      }
      const key = `${op.entity}:${op.id}`;
      const cur = srv.ents.get(key)?.data ?? null;
      if (op.action === 'delete') {
        srv.seq += 1;
        srv.ents.set(key, { entity: op.entity, id: op.id, data: null, seq: srv.seq });
        return { opId: op.opId, status: 'applied', entity: null };
      }
      const next = op.action === 'create'
        ? { ...op.data, id: op.id, version: 1 }
        : { ...(cur ?? {}), ...op.data, id: op.id, version: Number(cur?.version ?? 0) + 1 };
      srv.put(op.entity, next);
      return { opId: op.opId, status: 'applied', entity: next };
    });
    return { body: { results, cursor: srv.seq } };
  });

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    srv.calls.push({ method, path: url.pathname + url.search, body });
    if (!srv.online) throw new TypeError('Failed to fetch');
    const headers = (init?.headers ?? {}) as Record<string, string>;
    for (const [m, re, h] of srv.routes) {
      if (m !== method || !re.test(url.pathname)) continue;
      const r = h({ method, path: url.pathname, query: url.searchParams, body, headers });
      if (!r) continue;
      if (r.raw !== undefined) return new Response(r.raw, { status: r.status ?? 200, headers: r.headers });
      return json(r.status ?? 200, r.body ?? null, r.headers);
    }
    return json(404, { error: { code: 'NOT_FOUND', message: `no route ${method} ${url.pathname}` } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return srv;
}
