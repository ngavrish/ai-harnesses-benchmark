/* In-memory fake of the Family Budget HTTP API, installed as global fetch for tests. */
type Handler = (req: { method: string; path: string; query: URLSearchParams; body: any; headers: Record<string, string> }) =>
  | { status?: number; body?: any; headers?: Record<string, string>; raw?: string }
  | Promise<{ status?: number; body?: any; headers?: Record<string, string>; raw?: string }>;

export interface FakeEntity {
  [k: string]: any;
  id: string;
  version: number;
}

export class FakeServer {
  online = true;
  seq = 0;
  ents: Record<string, Record<string, FakeEntity>> = {};
  log: { seq: number; entity: string; id: string }[] = [];
  deleted = new Set<string>();
  households: any[] = [];
  role = 'owner';
  maxAccounts = Infinity;
  calls: { method: string; path: string; body: any; headers: Record<string, string> }[] = [];
  routes: { method: string; re: RegExp; fn: Handler }[] = [];
  rates: any[] = [];
  syncResults = new Map<string, any>();

  on(method: string, re: RegExp, fn: Handler): this {
    this.routes.unshift({ method, re, fn });
    return this;
  }

  error(status: number, code: string, extra: Record<string, unknown> = {}) {
    return { status, body: { error: { code, message: code, ...extra } } };
  }

  put(entity: string, data: any) {
    this.seq++;
    const bucket = (this.ents[entity] ??= {});
    const cur = bucket[data.id];
    bucket[data.id] = { ...data, version: cur ? cur.version + 1 : 1 };
    this.log.push({ seq: this.seq, entity, id: data.id });
    return bucket[data.id];
  }

  remove(entity: string, id: string) {
    this.seq++;
    delete this.ents[entity]?.[id];
    this.deleted.add(`${entity}:${id}`);
    this.log.push({ seq: this.seq, entity, id });
  }

  changes(since: number) {
    const last = new Map<string, { seq: number; entity: string; id: string }>();
    for (const l of this.log) if (l.seq > since) last.set(`${l.entity}:${l.id}`, l);
    const changes = [...last.values()]
      .sort((a, b) => a.seq - b.seq)
      .map((l) => {
        const data = this.ents[l.entity]?.[l.id] ?? null;
        return { seq: l.seq, entity: l.entity, id: l.id, deleted: !data, data };
      });
    return { cursor: this.seq, changes };
  }

  applyOp(op: any) {
    if (this.role === 'viewer') return { opId: op.opId, status: 'rejected', code: 'FORBIDDEN', entity: null };
    const bucket = (this.ents[op.entity] ??= {});
    const cur = bucket[op.id];
    if (op.action === 'create') {
      if (cur || this.deleted.has(`${op.entity}:${op.id}`)) return { opId: op.opId, status: 'rejected', code: 'ID_TAKEN', entity: cur ?? null };
      if (op.entity === 'account' && Object.keys(bucket).length >= this.maxAccounts)
        return { opId: op.opId, status: 'rejected', code: 'PLAN_LIMIT', entity: null };
      return { opId: op.opId, status: 'applied', entity: this.put(op.entity, { ...op.data, id: op.id }) };
    }
    if (op.action === 'update') {
      if (!cur) return { opId: op.opId, status: 'rejected', code: 'NOT_FOUND', entity: null };
      if (op.baseVersion < cur.version) {
        const conflicts = Object.keys(op.data);
        return { opId: op.opId, status: 'merged', conflicts, entity: cur };
      }
      return { opId: op.opId, status: 'applied', entity: this.put(op.entity, { ...cur, ...op.data }) };
    }
    if (cur) this.remove(op.entity, op.id);
    return { opId: op.opId, status: 'applied', entity: null };
  }

  async handle(method: string, url: string, init: any): Promise<Response> {
    if (!this.online) throw new TypeError('Failed to fetch');
    const u = new URL(url);
    const path = u.pathname;
    const body = init?.body ? JSON.parse(init.body) : undefined;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    this.calls.push({ method, path: path + u.search, body, headers });
    const req = { method, path, query: u.searchParams, body, headers };
    for (const r of this.routes) {
      if (r.method === method && r.re.test(path)) return toResponse(await r.fn(req));
    }
    return toResponse(this.defaultRoute(req));
  }

  defaultRoute(req: { method: string; path: string; query: URLSearchParams; body: any }) {
    const { method, path, query, body } = req;
    if (path === '/api/auth/login' || path === '/api/auth/register') {
      if (body.password === 'bad') return this.error(401, 'UNAUTHORIZED');
      return { status: path.endsWith('register') ? 201 : 200, body: { user: { id: 'u1', email: body.email }, token: 'tok' } };
    }
    if (path === '/api/me') return { body: { user: { id: 'u1', email: 'a@b.c' }, households: this.households } };
    if (path === '/api/households' && method === 'POST') {
      const h = { id: 'h' + (this.households.length + 1), name: body.name, baseCurrency: body.baseCurrency, role: 'owner', timezone: 'UTC' };
      this.households.push(h);
      return { status: 201, body: h };
    }
    const m = /^\/api\/households\/([^/]+)(\/.*)?$/.exec(path);
    if (m) {
      const rest = m[2] ?? '';
      const h = this.households.find((x) => x.id === m[1]);
      if (!h) return this.error(404, 'NOT_FOUND');
      if (rest === '') return { body: { ...h, role: this.role } };
      if (rest === '/changes') return { body: this.changes(Number(query.get('since') ?? 0)) };
      if (rest === '/sync') return { body: { results: body.ops.map((op: any) => this.applyOp(op)), cursor: this.seq } };
      if (rest === '/rates') return { body: this.rates };
      if (rest === '/transactions') return { body: Object.values(this.ents.transaction ?? {}) };
      if (rest === '/budgets') return { body: [] };
      if (rest === '/billing')
        return {
          body: {
            plan: 'free',
            status: 'none',
            currentPeriodEnd: null,
            cancelAtPeriodEnd: false,
            subscriptionId: null,
            usage: { members: 1, accounts: Object.keys(this.ents.account ?? {}).length, recurring: 0, assistantMessages: 0 },
            limits: { members: 2, accounts: 5, recurring: 2, assistantMessages: 0, importRows: 500 },
          },
        };
    }
    return this.error(404, 'NOT_FOUND');
  }

  install(): this {
    globalThis.fetch = ((url: string, init: any) => this.handle(init?.method ?? 'GET', String(url), init)) as typeof fetch;
    return this;
  }
}

function toResponse(r: { status?: number; body?: any; headers?: Record<string, string>; raw?: string }): Response {
  const status = r.status ?? 200;
  if (status === 204) return new Response(null, { status });
  const text = r.raw ?? (r.body === undefined ? '' : JSON.stringify(r.body));
  return new Response(text, { status, headers: { 'Content-Type': 'application/json', ...(r.headers ?? {}) } });
}

export function sseResponse(events: { event: string; data: unknown }[]) {
  const raw = events.map((e) => `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`).join('');
  return { status: 200, raw, headers: { 'Content-Type': 'text/event-stream' } };
}
