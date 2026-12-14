import { api, ApiError, NetworkError, Session, uuid, paywallText } from './lib';

export type Kind = 'account' | 'category' | 'transaction' | 'budget' | 'recurring';
export const KINDS: Kind[] = ['account', 'category', 'transaction', 'budget', 'recurring'];
export interface Op {
  opId: string;
  entity: Kind;
  action: 'create' | 'update' | 'delete';
  id: string;
  baseVersion?: number;
  data?: any;
}
export interface Household {
  id: string;
  name: string;
  baseCurrency: string;
  role: string;
}
interface Persisted {
  server: Record<Kind, Record<string, any>>;
  order: Record<string, number>;
  nextOrd: number;
  cursor: number;
  queue: Op[];
  clientId: string;
  opSeq: number;
  rates: { currency: string; date: string; rate: string }[];
  serverBudgets: Record<string, any>;
}
const empty = (): Persisted => ({
  server: { account: {}, category: {}, transaction: {}, budget: {}, recurring: {} },
  order: {}, nextOrd: 1, cursor: 0, queue: [], clientId: uuid(), opSeq: 0, rates: [], serverBudgets: {},
});

/** Offline-first store of one household: server state + queued operations. */
export class HHStore {
  p: Persisted;
  status: 'online' | 'offline' = 'online';
  conflict: string | null = null;
  paywall: string | null = null;
  syncing = false;
  private listeners = new Set<() => void>();
  private ws: WebSocket | null = null;
  private wsTimer: ReturnType<typeof setTimeout> | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  onBilling: (() => void) | null = null;
  version = 0;

  constructor(public session: Session, public hh: Household) {
    const raw = localStorage.getItem(this.key);
    this.p = raw ? { ...empty(), ...JSON.parse(raw) } : empty();
  }
  get key(): string {
    return `fb:hh:${this.session.user.id}:${this.hh.id}`;
  }
  get readOnly(): boolean {
    return this.hh.role === 'viewer';
  }
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(): void {
    this.version++;
    localStorage.setItem(this.key, JSON.stringify(this.p));
    this.listeners.forEach((f) => f());
  }

  // ---------- local view ----------
  view(kind: Kind): any[] {
    const map: Record<string, any> = { ...this.p.server[kind] };
    for (const op of this.p.queue) {
      if (op.entity !== kind) continue;
      if (op.action === 'create') map[op.id] = { ...op.data, id: op.id, version: 0, local: true };
      else if (op.action === 'update' && map[op.id]) map[op.id] = { ...map[op.id], ...op.data };
      else if (op.action === 'delete') delete map[op.id];
    }
    const list = Object.values(map);
    const ord = (x: any) => this.p.order[x.id] ?? Number.MAX_SAFE_INTEGER;
    if (kind === 'transaction')
      return list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : ord(b) - ord(a)));
    if (kind === 'budget') return list.sort((a, b) => (a.id < b.id ? -1 : 1));
    return list.sort((a, b) => ord(a) - ord(b));
  }
  get(kind: Kind, id: string): any {
    return this.view(kind).find((x) => x.id === id);
  }
  dismissConflict(): void {
    this.conflict = null;
    this.emit();
  }
  dismissPaywall(): void {
    this.paywall = null;
    this.emit();
  }
  pending(): number {
    return this.p.queue.length;
  }

  // ---------- mutations (queued) ----------
  private nextOp(): string {
    this.p.opSeq++;
    return `${this.p.opSeq}`;
  }
  private assignOrder(id: string): void {
    if (this.p.order[id] === undefined) this.p.order[id] = this.p.nextOrd++;
  }
  create(kind: Kind, data: any, id = kind === 'budget' ? `${data.month}:${data.categoryId}` : uuid()): string {
    if (this.readOnly) throw new ApiError('FORBIDDEN', 'FORBIDDEN: viewer cannot modify data', 403);
    this.assignOrder(id);
    this.p.queue.push({ opId: this.nextOp(), entity: kind, action: 'create', id, data });
    this.emit();
    void this.sync();
    return id;
  }
  update(kind: Kind, id: string, patch: any): void {
    if (this.readOnly) throw new ApiError('FORBIDDEN', 'FORBIDDEN: viewer cannot modify data', 403);
    const created = this.p.queue.find((o) => o.entity === kind && o.id === id && o.action === 'create');
    if (created) created.data = { ...created.data, ...patch };
    else {
      const upd = this.p.queue.find((o) => o.entity === kind && o.id === id && o.action === 'update');
      if (upd) upd.data = { ...upd.data, ...patch };
      else this.p.queue.push({ opId: this.nextOp(), entity: kind, action: 'update', id, baseVersion: this.p.server[kind][id]?.version ?? 0, data: patch });
    }
    this.emit();
    void this.sync();
  }
  remove(kind: Kind, id: string): void {
    if (this.readOnly) throw new ApiError('FORBIDDEN', 'FORBIDDEN: viewer cannot modify data', 403);
    const created = this.p.queue.some((o) => o.entity === kind && o.id === id && o.action === 'create');
    this.p.queue = this.p.queue.filter((o) => !(o.entity === kind && o.id === id));
    if (!created) this.p.queue.push({ opId: this.nextOp(), entity: kind, action: 'delete', id, baseVersion: this.p.server[kind][id]?.version ?? 0 });
    this.emit();
    void this.sync();
  }

  // ---------- sync ----------
  async sync(): Promise<void> {
    if (this.syncing || this.closed) return;
    this.syncing = true;
    let notes: string[] = [];
    try {
      while (this.p.queue.length) {
        const batch = this.p.queue.slice(0, 500);
        const res = await api(this.session, 'POST', `/api/households/${this.hh.id}/sync`, { clientId: this.p.clientId, ops: batch });
        const done = new Set(batch.map((o) => o.opId));
        this.p.queue = this.p.queue.filter((o) => !done.has(o.opId));
        for (const r of res.results) {
          if (r.status === 'merged') notes.push(`${r.opId}: merged (${(r.conflicts ?? []).join(', ')})`);
          if (r.status === 'rejected') {
            notes.push(`${r.opId}: rejected ${r.code}`);
            if (r.code === 'PLAN_LIMIT' || r.code === 'PLAN_REQUIRED') this.paywall = paywallText(r.code, r.limit ?? 'accounts');
          }
        }
      }
      await this.pull();
      this.status = 'online';
      try {
        this.p.rates = await api(this.session, 'GET', `/api/households/${this.hh.id}/rates`);
      } catch {
        /* optional */
      }
      this.connectLive();
    } catch (e) {
      if (e instanceof NetworkError) this.status = 'offline';
      else if (e instanceof ApiError && e.status === 403) this.p.queue = [];
      else this.status = e instanceof ApiError ? 'online' : 'offline';
    } finally {
      this.syncing = false;
      if (notes.length) this.conflict = `Sync conflict: ${notes.join('; ')}`;
      notes = [];
      this.emit();
    }
  }
  async pull(): Promise<void> {
    let since = this.p.cursor;
    let res: any;
    try {
      res = await api(this.session, 'GET', `/api/households/${this.hh.id}/changes?since=${since}`);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 410) throw e;
      since = 0;
      res = await api(this.session, 'GET', `/api/households/${this.hh.id}/changes?since=0`);
    }
    if (since === 0) {
      this.p.server = empty().server;
      await this.loadOrder();
    }
    for (const c of res.changes) {
      if (!KINDS.includes(c.entity)) continue;
      if (c.deleted || !c.data) delete this.p.server[c.entity as Kind][c.id];
      else {
        this.assignOrder(c.id);
        this.p.server[c.entity as Kind][c.id] = c.data;
      }
    }
    this.p.cursor = res.cursor;
  }
  private async loadOrder(): Promise<void> {
    for (const path of ['accounts', 'categories', 'recurring']) {
      const list: any[] = await api(this.session, 'GET', `/api/households/${this.hh.id}/${path}`);
      list.forEach((x) => this.assignOrder(x.id));
    }
    const txs: any[] = await api(this.session, 'GET', `/api/households/${this.hh.id}/transactions?limit=1000`);
    [...txs].reverse().forEach((x) => this.assignOrder(x.id));
  }

  // ---------- live & timers ----------
  start(): void {
    this.closed = false;
    void this.sync();
    this.tick = setInterval(() => {
      if (this.p.queue.length || this.status === 'offline') void this.sync();
    }, 5000);
  }
  stop(): void {
    this.closed = true;
    if (this.tick) clearInterval(this.tick);
    if (this.wsTimer) clearTimeout(this.wsTimer);
    this.ws?.close();
    this.ws = null;
  }
  private connectLive(): void {
    if (this.ws || this.closed || typeof WebSocket === 'undefined') return;
    const url = this.session.serverUrl.replace(/^http/, 'ws').replace(/\/$/, '') + `/api/households/${this.hh.id}/live?token=${encodeURIComponent(this.session.token)}`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      return;
    }
    this.ws = ws;
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(String(ev.data));
        if (m.type === 'changes' && m.cursor !== this.p.cursor) void this.sync();
        if (m.type === 'billing') this.onBilling?.();
      } catch {
        /* ignore */
      }
    };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      if (!this.closed) this.wsTimer = setTimeout(() => this.connectLive(), 1500);
    };
    ws.onerror = () => ws.close();
  }

  // ---------- local computations ----------
  rateAt(cur: string, date: string): number | null {
    if (cur === this.hh.baseCurrency) return 1;
    const list = this.p.rates.filter((r) => r.currency === cur && r.date <= date).sort((a, b) => (a.date < b.date ? 1 : -1));
    return list.length ? Number(list[0].rate) : null;
  }
  conv(amount: number, cur: string, date: string): number | null {
    const r = this.rateAt(cur, date);
    if (r === null) return null;
    const x = amount * r;
    return Math.sign(x) * Math.round(Math.abs(x) + 1e-9);
  }
  private txSum(txs: any[], accountId: string): number {
    let b = 0;
    for (const t of txs) {
      if (t.accountId === accountId) b += t.type === 'income' ? t.amount : -t.amount;
      if (t.type === 'transfer' && t.toAccountId === accountId) b += t.toAmount ?? t.amount;
    }
    return b;
  }
  balance(accountId: string): number {
    const acc = this.get('account', accountId);
    if (!acc) return 0;
    const local = (acc.openingBalance ?? 0) + this.txSum(this.view('transaction'), accountId);
    const srv = this.p.server.account[accountId];
    // server-only effects (e.g. investment trades) are carried over from the server balance
    const extra = srv && typeof srv.balance === 'number' ? srv.balance - srv.openingBalance - this.txSum(Object.values(this.p.server.transaction), accountId) : 0;
    return local + extra;
  }
  budgets(month: string): any[] {
    const all = this.view('budget');
    const cats = new Map(this.view('category').map((c) => [c.id, c]));
    const txs = this.view('transaction');
    const accCur = new Map(this.view('account').map((a) => [a.id, a.currency]));
    const spent = (m: string, cat: string): number | null => {
      let s = 0;
      for (const t of txs) {
        if (t.type !== 'expense' || !t.date.startsWith(m)) continue;
        for (const sp of t.splits ?? []) {
          if (sp.categoryId !== cat) continue;
          const c = this.conv(sp.amount, accCur.get(t.accountId) ?? this.hh.baseCurrency, t.date);
          if (c === null) return null;
          s += c;
        }
      }
      return s;
    };
    const prevMonth = (m: string) => {
      const [y, mm] = m.split('-').map(Number);
      return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}`;
    };
    const remaining = (m: string, cat: string, depth: number): number => {
      const b = all.find((x) => x.id === `${m}:${cat}`);
      if (!b) return 0;
      const p = all.find((x) => x.id === `${prevMonth(m)}:${cat}`);
      const carry = p && p.rollover && depth < 240 ? remaining(p.month, cat, depth + 1) : 0;
      return b.limit + carry - (spent(m, cat) ?? 0);
    };
    return all
      .filter((b) => b.month === month)
      .map((b) => {
        const sp = spent(month, b.categoryId);
        const server = this.p.serverBudgets[b.id];
        if (sp === null && server) return { ...b, spent: server.spent, remaining: server.remaining, name: cats.get(b.categoryId)?.name ?? '' };
        const p = all.find((x) => x.id === `${prevMonth(month)}:${b.categoryId}`);
        const carry = p && p.rollover ? remaining(p.month, b.categoryId, 0) : 0;
        return { ...b, spent: sp ?? 0, remaining: b.limit + carry - (sp ?? 0), name: cats.get(b.categoryId)?.name ?? '' };
      })
      .sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : a.id < b.id ? -1 : 1));
  }
}
