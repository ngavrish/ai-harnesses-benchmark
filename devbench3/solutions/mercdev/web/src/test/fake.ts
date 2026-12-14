/** Minimal in-memory backend used by web tests through a mocked fetch. */
export class FakeServer {
  online = true;
  seq = 0;
  ents: Record<string, Map<string, any>> = { account: new Map(), category: new Map(), transaction: new Map(), budget: new Map(), recurring: new Map() };
  log: { seq: number; entity: string; id: string }[] = [];
  calls: { method: string; path: string; body: any }[] = [];
  rejectNext: string | null = null;
  overrides: Record<string, (body: any) => { status: number; body: any }> = {};
  private put(entity: string, id: string, data: any | null) {
    this.seq++;
    if (data) this.ents[entity].set(id, data);
    else this.ents[entity].delete(id);
    this.log = this.log.filter((l) => !(l.entity === entity && l.id === id));
    this.log.push({ seq: this.seq, entity, id });
  }
  serverChange(entity: string, data: any) {
    this.put(entity, data.id, { ...data, version: (this.ents[entity].get(data.id)?.version ?? 0) + 1 });
  }
  handle(method: string, path: string, body: any): { status: number; body: any } {
    this.calls.push({ method, path, body });
    const bare = path.replace(/\?.*$/, '');
    for (const [k, fn] of Object.entries(this.overrides)) if (k.startsWith(method + ' ') && bare.endsWith(k.slice(method.length + 1))) return fn(body);
    if (path === '/api/auth/register' || path === '/api/auth/login') return { status: 200, body: { user: { id: 'u1', email: body.email }, token: 'tok' } };
    if (path === '/api/me') return { status: 200, body: { user: { id: 'u1', email: 'a@b.c' }, households: [{ id: 'h1', name: 'Home', baseCurrency: 'USD', role: 'owner' }] } };
    if (path === '/api/households' && method === 'POST') return { status: 201, body: { id: 'h2', name: body.name, baseCurrency: body.baseCurrency, role: 'owner' } };
    const m = /^\/api\/households\/[^/]+(\/.*)?$/.exec(path.replace(/\?.*$/, ''));
    const sub = m?.[1] ?? '';
    if (sub === '/sync') {
      const results = body.ops.map((op: any) => {
        if (this.rejectNext === op.entity) {
          this.rejectNext = null;
          return { opId: op.opId, status: 'rejected', code: 'PLAN_LIMIT', limit: 'accounts', entity: null };
        }
        if (op.action === 'delete') this.put(op.entity, op.id, null);
        else {
          const cur = this.ents[op.entity].get(op.id) ?? {};
          const data = { ...cur, ...op.data, id: op.id, version: (cur.version ?? 0) + 1 };
          if (op.entity === 'account') data.balance = data.openingBalance ?? 0;
          if (op.entity === 'budget') Object.assign(data, { month: op.id.slice(0, 7), categoryId: op.id.slice(8) });
          this.put(op.entity, op.id, data);
        }
        return { opId: op.opId, status: op.action === 'update' && op.baseVersion < (this.ents[op.entity].get(op.id)?.version ?? 0) - 1 ? 'merged' : 'applied', conflicts: ['name'], entity: this.ents[op.entity].get(op.id) ?? null };
      });
      return { status: 200, body: { results, cursor: this.seq } };
    }
    if (sub === '/changes') {
      const since = Number(new URL('http://x' + path).searchParams.get('since'));
      const changes = this.log.filter((l) => l.seq > since).map((l) => ({ seq: l.seq, entity: l.entity, id: l.id, deleted: !this.ents[l.entity].has(l.id), data: this.ents[l.entity].get(l.id) ?? null }));
      return { status: 200, body: { cursor: this.seq, changes } };
    }
    if (sub === '/accounts' && method === 'GET') return { status: 200, body: [...this.ents.account.values()] };
    if (sub === '/categories' && method === 'GET') return { status: 200, body: [...this.ents.category.values()] };
    if (sub === '/recurring' && method === 'GET') return { status: 200, body: [] };
    if (sub === '/transactions' && method === 'GET') return { status: 200, body: [...this.ents.transaction.values()] };
    if (sub === '/rates') return { status: 200, body: [] };
    if (sub === '/budgets') return { status: 200, body: [] };
    if (sub.startsWith('/reports/cashflow')) return { status: 200, body: { baseCurrency: 'USD', months: [{ month: '2026-03', income: 1000, expense: 250, net: 750 }] } };
    if (/\/import$/.test(sub)) return { status: 200, body: { imported: 2, duplicates: 1, errors: [{ line: 4, message: 'bad' }] } };
    if (sub === '/billing' || sub === '/billing/cancel') return { status: 200, body: { plan: 'free', status: 'none', usage: { members: 1, accounts: 1, recurring: 0, assistantMessages: 0 }, limits: { members: 2, accounts: 5, recurring: 2, assistantMessages: 0, importRows: 500 } } };
    if (sub === '/billing/checkout') return { status: 200, body: { url: 'http://pay.test/x' } };
    if (sub === '/assistant/conversations' && method === 'GET') return { status: 200, body: [{ id: 'c1', createdAt: '2026-01-01T00:00:00Z' }] };
    if (sub === '/assistant/conversations' && method === 'POST') return { status: 201, body: { id: 'c1', createdAt: '2026-01-01T00:00:00Z' } };
    if (sub === '/assistant/conversations/c1') return { status: 200, body: { id: 'c1', messages: [{ id: 'm1', role: 'user', text: 'hello', toolCalls: [] }, { id: 'm2', role: 'assistant', text: 'Proposed', toolCalls: [{ name: 'create_transaction', input: {}, isError: false }], pendingAction: { id: 'a1', status: 'pending', input: {} } }] } };
    if (/actions\/a1\/(confirm|reject)$/.test(sub)) return { status: 200, body: { status: 'done' } };
    if (method === 'GET' && GENERIC[sub]) return { status: 200, body: GENERIC[sub] };
    return { status: 200, body: RESULTS(sub, body) };
  }
}
const GENERIC: Record<string, any[]> = {
  '/entities': [{ id: 'e1', name: 'Holding', type: 'llc', taxId: null }],
  '/assets': [{ id: 'as1', name: 'Fund A', kind: 'private_fund', currency: 'USD', acquisitionCost: 100 }],
  '/vendors': [{ id: 'v1', name: 'ACME', defaultCategoryId: null }],
  '/bills': [{ id: 'b1', number: 'INV-1', amount: 500, status: 'draft' }, { id: 'b2', number: 'INV-2', amount: 700, status: 'pending' }, { id: 'b3', number: 'INV-3', amount: 900, status: 'approved' }],
  '/legal/bookings': [{ id: 'bk1', localStart: '2026-05-04T09:00', price: 20000, currency: 'EUR', status: 'booked', cancellationFee: null }],
  '/legal/consultations': [],
  '/documents': [{ id: 'd1', name: 'a.txt', version: 2, legalHold: false, mime: 'text/plain' }],
};
function RESULTS(sub: string, body: any): any {
  if (sub === '') return { id: 'h1', name: 'Home', timezone: 'Europe/Paris' };
  if (sub.includes('/networth')) return { total: 12345, direct: 100, holdings: [] };
  if (sub.startsWith('/structure')) return { entities: [{ id: 'e1', name: 'Holding', owners: [{ ownerId: 'e1', percent: '50' }] }] };
  if (sub.includes('/value')) return { value: 5000 };
  if (sub.includes('/fund')) return { dpi: '0.5000', tvpi: '1.1000', irr: '0.1200' };
  if (sub.includes('/performance')) return { months: [{ month: '2026-01', return: '0.010000' }], twr: '0.010000', irr: null };
  if (sub.includes('/forecast')) return { opening: 100, closing: -50, min: { date: '2026-01-02', balance: -50 }, firstNegative: '2026-01-02', points: [{ date: '2026-01-02', balance: -50, events: [] }] };
  if (sub.includes('/tax/ru/ndfl')) return { total: 13000, basis: ['НК РФ ст. 224 п. 1'] };
  if (sub.includes('/tax/fr/ir')) return { net: 2104, basis: ['CGI art. 197 I 1'] };
  if (sub.includes('/tax/fr/ifi')) return { tax: 7400, basis: ['CGI art. 964'] };
  if (sub.includes('/entries') && !body) return [{ id: 'je1', number: 1, date: '2026-01-01', label: 'Sale' }];
  if (sub.includes('/trial-balance')) return { rows: [{ code: '512', openingDebit: 0, openingCredit: 0, debit: 100, credit: 0, closingDebit: 100, closingCredit: 0 }], totals: { openingDebit: 0, openingCredit: 0, debit: 100, credit: 100, closingDebit: 100, closingCredit: 100 } };
  if (sub.includes('/income-statement')) return { revenue: 100, expenses: 50, result: 50 };
  if (sub.includes('/vat')) return { collected: 20, deductible: 5, net: 15 };
  if (sub.startsWith('/consolidation')) return { accounts: [{ code: '512', balance: 100 }], totalMinority: 20 };
  if (sub.startsWith('/calendar')) return [{ source: 'event', id: 'ev1', title: 'Board', occurrence: 0, localStart: '2026-03-01T10:00', timezone: 'Europe/Paris', startUtc: '2026-03-01T09:00:00.000Z', done: false }, { source: 'bill', id: 'b1', title: 'Bill INV-1', occurrence: 0, localStart: '2026-03-02T09:00', timezone: 'UTC', startUtc: '2026-03-02T09:00:00.000Z', done: false }];
  if (sub.startsWith('/legal/consultations')) return { id: 'lc1', status: 'answered', answer: 'See [ru.gk.1111]', citations: ['ru.gk.1111'], disclaimer: 'Это не юридическая консультация.' };
  if (sub.startsWith('/legal/lawyers/') && sub.includes('slots')) return ['2026-05-04T07:00:00.000Z'];
  if (sub.startsWith('/legal/lawyers')) return [{ id: 'paris-1', name: 'Cabinet Paris 1', timezone: 'Europe/Paris' }];
  if (sub.includes('/versions')) return [{ version: 1, size: 5 }];
  return {};
}

export function installFetch(server: FakeServer): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!server.online) throw new TypeError('Failed to fetch');
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const accept = (init?.headers as Record<string, string> | undefined)?.Accept;
    if (accept === 'text/event-stream') {
      server.calls.push({ method: 'POST', path: url.pathname, body });
      const sse = 'event: tool\ndata: {"name":"list_accounts","input":{},"isError":false}\n\nevent: delta\ndata: {"text":"Hi there"}\n\nevent: done\ndata: {"message":{}}\n\n';
      return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
    const r = server.handle(init?.method ?? 'GET', url.pathname + url.search, body);
    return new Response(r.status === 204 ? null : JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
}
