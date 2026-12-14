/** Application controller: auth, households, offline op queue, sync engine, live connection, billing. */
import { ApiError, NetworkError, errorText, isPlanError, request } from './api';
import type { ApiConfig } from './api';
import { isValidDate, isValidMonth } from './calc';
import { parseMoney } from './money';
import { Store, deriveLocal, emptyEntities, entityTypeOk, uuid } from './store';
import type { HouseholdData } from './store';
import type {
  Account,
  Billing,
  Budget,
  Category,
  EntityType,
  HouseholdInfo,
  Op,
  OpAction,
  Rate,
  Screen,
  Split,
  Transaction,
  TxType,
} from './types';

export class UserError extends Error {}

interface SyncResult {
  opId: string;
  status: 'applied' | 'merged' | 'rejected';
  code?: string;
  conflicts?: string[];
  entity?: Record<string, unknown> | null;
  limit?: string;
}

interface ChangesResponse {
  cursor: number;
  changes: { seq: number; entity: string; id: string; deleted: boolean; data?: Record<string, unknown> | null }[];
}

export interface TxForm {
  type: TxType;
  accountId: string;
  date: string;
  amount: string;
  payee: string;
  note: string;
  splits: { categoryId: string; amount: string }[];
  toAccountId: string;
  toAmount: string;
}

export interface ControllerOptions {
  WebSocketImpl?: typeof WebSocket | null;
  navigate?: (url: string) => void;
  autoTimers?: boolean;
  tickMs?: number;
}

const LIMIT_BY_ENTITY: Record<string, string> = { account: 'accounts', recurring: 'recurring' };

export function paywallText(code: string, limit?: string): string {
  if (code === 'PLAN_REQUIRED') return `Upgrade required: ${limit ?? 'assistant'} is not available on your plan`;
  return `Plan limit reached: ${limit ?? 'unknown'} — upgrade your plan`;
}

export class Controller {
  store: Store;
  private syncPromise: Promise<void> | null = null;
  private syncAgain = false;
  private lastSyncAt = 0;
  private ws: WebSocket | null = null;
  private liveHid: string | null = null;
  private liveTimer: ReturnType<typeof setTimeout> | null = null;
  private lastLiveAttempt = 0;
  private tick: ReturnType<typeof setInterval> | null = null;
  private opts: ControllerOptions;

  constructor(store: Store, opts: ControllerOptions = {}) {
    this.store = store;
    this.opts = opts;
  }

  // ---------- infrastructure ----------
  api(): ApiConfig {
    const s = this.store.getState();
    return { baseUrl: s.serverUrl, token: s.session?.token ?? null };
  }

  hid(): string {
    const hid = this.store.getState().currentHid;
    if (!hid) throw new UserError('No household selected');
    return hid;
  }

  H(path = ''): string {
    return `/api/households/${this.hid()}${path}`;
  }

  local(): ReturnType<typeof deriveLocal> {
    const d = this.store.household();
    return d ? deriveLocal(d) : emptyEntities();
  }

  role(): string {
    return this.store.household()?.info.role ?? 'viewer';
  }

  canEdit(): boolean {
    return this.role() !== 'viewer';
  }

  isOwner(): boolean {
    return this.role() === 'owner';
  }

  showPaywall(code: string, limit?: string): void {
    this.store.set({ paywall: paywallText(code, limit) });
  }

  /** Handle an error from an operation: form-error (+ paywall / offline status). */
  handleError(e: unknown): void {
    if (e instanceof NetworkError) {
      this.store.set({ formError: 'OFFLINE: server is unreachable (this action requires a connection)', syncStatus: 'offline' });
      return;
    }
    if (e instanceof ApiError) {
      this.store.set({ syncStatus: 'online' });
      if (isPlanError(e)) this.showPaywall(e.code, e.limit ?? (e.code === 'PLAN_REQUIRED' ? 'assistant' : undefined));
    }
    this.store.set({ formError: errorText(e) });
  }

  /** Run an online-only operation. Returns undefined on failure (error displayed). */
  async online<T>(fn: (cfg: ApiConfig) => Promise<T>): Promise<T | undefined> {
    try {
      const r = await fn(this.api());
      this.store.set({ formError: null, syncStatus: 'online' });
      return r;
    } catch (e) {
      this.handleError(e);
      return undefined;
    }
  }

  /** Run a local (offline-capable) operation; returns true on success. */
  act(fn: () => void): boolean {
    try {
      fn();
      this.store.setError(null);
      return true;
    } catch (e) {
      this.handleError(e);
      return false;
    }
  }

  // ---------- auth & households ----------
  async login(serverUrl: string, email: string, password: string, register = false): Promise<boolean> {
    const url = serverUrl.trim().replace(/\/+$/, '');
    this.store.set({ serverUrl: url });
    const r = await this.online((cfg) =>
      request<{ user: { id: string; email: string }; token: string }>(
        { ...cfg, token: null },
        'POST',
        register ? '/api/auth/register' : '/api/auth/login',
        { email, password },
      ),
    );
    if (!r) return false;
    this.store.set({ session: { token: r.token, email: r.user.email, userId: r.user.id } });
    await this.loadHouseholds();
    return true;
  }

  logout(): void {
    this.stopLive();
    this.store.set({
      session: null,
      currentHid: null,
      households: [],
      data: {},
      billing: null,
      conflict: null,
      paywall: null,
      formError: null,
    });
  }

  async loadHouseholds(silent = false): Promise<void> {
    const load = (cfg: ApiConfig) => request<{ user: unknown; households: HouseholdInfo[] }>(cfg, 'GET', '/api/me');
    let r: { households: HouseholdInfo[] } | undefined;
    if (silent) {
      try {
        r = await load(this.api());
      } catch {
        r = undefined;
      }
    } else r = await this.online(load);
    if (!r) return;
    this.store.set({ households: r.households });
    for (const h of r.households) if (this.store.getState().data[h.id]) this.store.ensureHousehold(h);
  }

  async createHousehold(name: string, baseCurrency: string): Promise<boolean> {
    const n = name.trim();
    const cur = baseCurrency.trim().toUpperCase();
    if (!n || n.length > 50) {
      this.store.set({ formError: 'VALIDATION: name must be 1–50 characters' });
      return false;
    }
    if (!/^[A-Z]{3}$/.test(cur)) {
      this.store.set({ formError: 'VALIDATION: currency must be a 3-letter code' });
      return false;
    }
    const r = await this.online((cfg) =>
      request<HouseholdInfo>(cfg, 'POST', '/api/households', { name: n, baseCurrency: cur }),
    );
    if (!r) return false;
    this.store.set((s) => ({ households: [...s.households.filter((h) => h.id !== r.id), r] }));
    this.openHousehold(r.id);
    return true;
  }

  openHousehold(hid: string, screen: Screen = 'accounts'): void {
    const info = this.store.getState().households.find((h) => h.id === hid) ?? this.store.getState().data[hid]?.info;
    if (!info) return;
    this.store.ensureHousehold(info);
    this.store.set({ currentHid: hid, screen, conflict: null, paywall: null, formError: null, billing: null });
    void this.refreshHouseholdInfo(hid);
    void this.sync();
    this.startLive(hid);
    void this.refreshBilling(false, true);
  }

  closeHousehold(): void {
    this.stopLive();
    this.store.set({ currentHid: null, conflict: null, paywall: null, formError: null, billing: null });
    void this.loadHouseholds(true);
  }

  setScreen(screen: Screen): void {
    this.store.set({ screen, formError: null });
  }

  async refreshHouseholdInfo(hid: string): Promise<void> {
    try {
      const info = await request<HouseholdInfo>(this.api(), 'GET', `/api/households/${hid}`);
      this.store.ensureHousehold(info);
      this.store.set((s) => ({ households: s.households.map((h) => (h.id === hid ? { ...h, ...info } : h)) }));
    } catch {
      /* ignore: offline */
    }
  }

  // ---------- local op queue ----------
  enqueue(entity: EntityType, action: OpAction, id: string, baseVersion: number | null, data: Record<string, unknown> | null): Op {
    if (!this.canEdit()) throw new UserError('FORBIDDEN: viewers cannot change data');
    const hid = this.hid();
    const op: Op = { opId: uuid(), entity, action, id, baseVersion, data };
    this.store.updateHousehold(hid, (d) => {
      const order = { ...d.order };
      let nextOrder = d.nextOrder;
      if (action === 'create' && order[id] === undefined) order[id] = nextOrder++;
      return { ...d, queue: [...d.queue, op], order, nextOrder };
    });
    setTimeout(() => void this.sync(), 0);
    return op;
  }

  addAccount(name: string, currency: string, opening: string): void {
    const n = name.trim();
    if (!n || n.length > 50) throw new UserError('VALIDATION: account name must be 1–50 characters');
    const cur = (currency.trim() || this.store.household()?.info.baseCurrency || '').toUpperCase();
    if (!/^[A-Z]{3}$/.test(cur)) throw new UserError('VALIDATION: currency must be a 3-letter code');
    const ob = opening.trim() === '' ? 0 : parseMoney(opening, true);
    if (ob === null) throw new UserError('VALIDATION: opening balance must be a decimal amount');
    const local = this.local();
    if (Object.values(local.account).some((a) => a.name.trim().toLowerCase() === n.toLowerCase()))
      throw new UserError('DUPLICATE_NAME: account with this name already exists');
    this.enqueue('account', 'create', uuid(), null, { name: n, currency: cur, openingBalance: ob });
  }

  deleteAccount(id: string): void {
    const local = this.local();
    const a = local.account[id];
    if (!a) throw new UserError('NOT_FOUND: account not found');
    if (Object.values(local.transaction).some((t) => t.accountId === id || t.toAccountId === id))
      throw new UserError('IN_USE: account has transactions');
    this.enqueue('account', 'delete', id, a.version, null);
  }

  addCategory(name: string, kind: string): void {
    const n = name.trim();
    if (!n || n.length > 50) throw new UserError('VALIDATION: category name must be 1–50 characters');
    if (kind !== 'income' && kind !== 'expense') throw new UserError('VALIDATION: kind must be income or expense');
    const local = this.local();
    if (Object.values(local.category).some((c) => c.kind === kind && c.name.trim().toLowerCase() === n.toLowerCase()))
      throw new UserError('DUPLICATE_NAME: category with this name already exists');
    this.enqueue('category', 'create', uuid(), null, { name: n, kind });
  }

  deleteCategory(id: string): void {
    const local = this.local();
    const c = local.category[id];
    if (!c) throw new UserError('NOT_FOUND: category not found');
    if (Object.values(local.transaction).some((t) => t.splits.some((s) => s.categoryId === id)))
      throw new UserError('IN_USE: category has transactions');
    this.enqueue('category', 'delete', id, c.version, null);
  }

  buildTransaction(f: TxForm): Omit<Transaction, 'id' | 'version'> {
    const local = this.local();
    const acc = local.account[f.accountId];
    if (!acc) throw new UserError('VALIDATION: choose an account');
    if (!isValidDate(f.date)) throw new UserError('VALIDATION: date must be YYYY-MM-DD');
    const amount = parseMoney(f.amount);
    if (amount === null || amount <= 0) throw new UserError('VALIDATION: amount must be a positive decimal');
    if (f.payee.length > 100) throw new UserError('VALIDATION: payee is too long');
    if (f.note.length > 200) throw new UserError('VALIDATION: note is too long');
    if (f.type === 'transfer') {
      const to = local.account[f.toAccountId];
      if (!to) throw new UserError('VALIDATION: choose a destination account');
      if (to.id === acc.id) throw new UserError('VALIDATION: destination must differ from source');
      let toAmount: number | null;
      if (f.toAmount.trim() === '') {
        if (to.currency !== acc.currency) throw new UserError('VALIDATION: amount in destination currency is required');
        toAmount = amount;
      } else {
        toAmount = parseMoney(f.toAmount);
        if (toAmount === null || toAmount <= 0) throw new UserError('VALIDATION: destination amount must be positive');
        if (to.currency === acc.currency && toAmount !== amount)
          throw new UserError('VALIDATION: same-currency transfer amounts must match');
      }
      return {
        type: 'transfer', date: f.date, accountId: acc.id, amount, splits: [],
        toAccountId: to.id, toAmount, payee: f.payee, note: f.note,
      };
    }
    const splits: Split[] = [];
    const rows = f.splits;
    if (rows.length === 0) throw new UserError('VALIDATION: at least one split is required');
    if (rows.length > 20) throw new UserError('VALIDATION: at most 20 splits');
    for (const r of rows) {
      const cat = local.category[r.categoryId];
      if (!cat) throw new UserError('VALIDATION: choose a category for every split');
      if (cat.kind !== f.type) throw new UserError('VALIDATION: category kind must match transaction type');
      let a: number | null;
      if (rows.length === 1 && r.amount.trim() === '') a = amount;
      else a = parseMoney(r.amount);
      if (a === null || a <= 0) throw new UserError('VALIDATION: split amounts must be positive decimals');
      if (splits.some((s) => s.categoryId === cat.id)) throw new UserError('VALIDATION: duplicate split category');
      splits.push({ categoryId: cat.id, amount: a });
    }
    const sum = splits.reduce((x, s) => x + s.amount, 0);
    if (sum !== amount) throw new UserError('VALIDATION: splits must add up to the amount');
    return {
      type: f.type, date: f.date, accountId: acc.id, amount, splits,
      toAccountId: null, toAmount: null, payee: f.payee, note: f.note,
    };
  }

  saveTransaction(f: TxForm, editingId?: string | null): void {
    const data = this.buildTransaction(f);
    if (!editingId) {
      this.enqueue('transaction', 'create', uuid(), null, data as unknown as Record<string, unknown>);
      return;
    }
    const cur = this.local().transaction[editingId];
    if (!cur) throw new UserError('NOT_FOUND: transaction no longer exists');
    if (cur.type !== data.type) throw new UserError('VALIDATION: type cannot be changed');
    const patch: Record<string, unknown> = {};
    for (const k of ['date', 'accountId', 'amount', 'splits', 'toAccountId', 'toAmount', 'payee', 'note'] as const) {
      if (JSON.stringify(cur[k]) !== JSON.stringify(data[k])) patch[k] = data[k];
    }
    if (Object.keys(patch).length === 0) return;
    this.enqueue('transaction', 'update', editingId, cur.version, patch);
  }

  deleteTransaction(id: string): void {
    const t = this.local().transaction[id];
    if (!t) throw new UserError('NOT_FOUND: transaction not found');
    this.enqueue('transaction', 'delete', id, t.version, null);
  }

  saveBudget(month: string, categoryId: string, limit: string, rollover: boolean): void {
    if (!isValidMonth(month)) throw new UserError('VALIDATION: month must be YYYY-MM');
    const local = this.local();
    const cat = local.category[categoryId];
    if (!cat || cat.kind !== 'expense') throw new UserError('VALIDATION: choose an expense category');
    const lim = parseMoney(limit);
    if (lim === null || lim <= 0) throw new UserError('VALIDATION: limit must be a positive decimal');
    const id = `${month}:${categoryId}`;
    const cur = local.budget[id];
    if (!cur) {
      this.enqueue('budget', 'create', id, null, { month, categoryId, limit: lim, rollover });
      return;
    }
    const patch: Record<string, unknown> = {};
    if (cur.limit !== lim) patch.limit = lim;
    if (cur.rollover !== rollover) patch.rollover = rollover;
    if (Object.keys(patch).length === 0) return;
    this.enqueue('budget', 'update', id, cur.version, patch);
  }

  deleteBudget(id: string): void {
    const b = this.local().budget[id];
    if (!b) throw new UserError('NOT_FOUND: budget not found');
    this.enqueue('budget', 'delete', id, b.version, null);
  }

  // ---------- sync ----------
  sync(): Promise<void> {
    const s = this.store.getState();
    const hid = s.currentHid;
    if (!hid || !s.session) return Promise.resolve();
    if (this.syncPromise) {
      this.syncAgain = true;
      return this.syncPromise;
    }
    this.store.set({ syncing: true });
    this.syncPromise = (async () => {
      try {
        let guard = 0;
        do {
          this.syncAgain = false;
          await this.syncOnce(hid);
          guard++;
        } while (this.syncAgain && guard < 5 && this.store.getState().currentHid === hid);
      } finally {
        this.syncPromise = null;
        this.lastSyncAt = Date.now();
        this.store.set({ syncing: false });
      }
    })();
    return this.syncPromise;
  }

  async syncOnce(hid: string): Promise<void> {
    const conflicts: string[] = [];
    let paywall: { code: string; limit?: string } | null = null;
    const cfg = this.api();
    const clientId = this.store.getState().clientId;
    try {
      for (let guard = 0; guard < 10000; guard++) {
        const d = this.store.household(hid);
        if (!d) return;
        const batch = d.queue.slice(0, 500);
        if (batch.length === 0) break;
        const res = await request<{ results: SyncResult[]; cursor: number }>(cfg, 'POST', `/api/households/${hid}/sync`, {
          clientId,
          ops: batch,
        });
        this.store.set({ syncStatus: 'online' });
        const byId = new Map((res?.results ?? []).map((r) => [r.opId, r]));
        const sent = new Set<string>();
        this.store.updateHousehold(hid, (cur) => {
          const server = { ...cur.server } as any;
          const touched = new Set<string>();
          for (const op of batch) {
            const r = byId.get(op.opId);
            if (!r) continue;
            sent.add(op.opId);
            if (r.status === 'merged') {
              conflicts.push(`${op.entity} ${op.action} merged: server kept ${(r.conflicts ?? []).join(', ') || 'its values'}`);
            } else if (r.status === 'rejected') {
              conflicts.push(`${op.entity} ${op.action} rejected: ${r.code ?? 'error'}`);
              if (r.code === 'PLAN_LIMIT' || r.code === 'PLAN_REQUIRED')
                paywall = { code: r.code, limit: r.limit ?? LIMIT_BY_ENTITY[op.entity] };
            }
            if (r.entity !== undefined) {
              if (!touched.has(op.entity)) {
                server[op.entity] = { ...server[op.entity] };
                touched.add(op.entity);
              }
              if (r.entity) server[op.entity][op.id] = r.entity;
              else delete server[op.entity][op.id];
            }
          }
          return { ...cur, server, queue: cur.queue.filter((o) => !sent.has(o.opId)) };
        });
        if (sent.size === 0) break;
      }
      await this.pull(hid);
      try {
        const rates = await request<Rate[]>(cfg, 'GET', `/api/households/${hid}/rates`);
        if (Array.isArray(rates)) this.store.updateHousehold(hid, (d) => ({ ...d, rates }));
      } catch {
        /* rates are optional */
      }
    } catch (e) {
      if (e instanceof NetworkError) this.store.set({ syncStatus: 'offline' });
      else {
        this.store.set({ syncStatus: 'online' });
        if (e instanceof ApiError && e.status === 401) this.store.set({ formError: e.message });
      }
    } finally {
      if (conflicts.length) this.store.set({ conflict: `Sync conflict: ${conflicts.join('; ')}` });
      if (paywall) {
        const p = paywall as { code: string; limit?: string };
        this.showPaywall(p.code, p.limit);
      }
    }
  }

  async pull(hid: string): Promise<void> {
    const cfg = this.api();
    const d = this.store.household(hid);
    if (!d) return;
    let reset = false;
    let res: ChangesResponse;
    try {
      res = await request<ChangesResponse>(cfg, 'GET', `/api/households/${hid}/changes?since=${d.cursor}`);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 410 || e.code === 'RESYNC_REQUIRED')) {
        reset = true;
        res = await request<ChangesResponse>(cfg, 'GET', `/api/households/${hid}/changes?since=0`);
      } else throw e;
    }
    this.store.set({ syncStatus: 'online' });
    const known = this.store.household(hid)?.order ?? {};
    const newTx = (res.changes ?? []).some((c) => c.entity === 'transaction' && !c.deleted && known[c.id] === undefined);
    this.store.updateHousehold(hid, (cur) => applyChanges(cur, res, reset));
    if (newTx) await this.fixTransactionOrder(hid);
  }

  /** Align local creation order of transactions with the server's list order (SPEC §5). */
  async fixTransactionOrder(hid: string): Promise<void> {
    let list: Transaction[];
    try {
      list = await request<Transaction[]>(this.api(), 'GET', `/api/households/${hid}/transactions?limit=1000`);
    } catch {
      return;
    }
    if (!Array.isArray(list)) return;
    this.store.updateHousehold(hid, (cur) => reorder(cur, list));
  }

  // ---------- live ----------
  startLive(hid: string): void {
    this.stopLive();
    const Impl = this.opts.WebSocketImpl === undefined ? globalThis.WebSocket : this.opts.WebSocketImpl;
    if (!Impl) return;
    this.liveHid = hid;
    const connect = () => {
      this.liveTimer = null;
      const s = this.store.getState();
      if (this.liveHid !== hid || !s.session || s.currentHid !== hid) return;
      this.lastLiveAttempt = Date.now();
      const url = `${s.serverUrl.replace(/^http/, 'ws')}/api/households/${hid}/live?token=${encodeURIComponent(s.session.token)}`;
      let ws: WebSocket;
      try {
        ws = new Impl(url);
      } catch {
        schedule();
        return;
      }
      this.ws = ws;
      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.store.set({ liveConnected: true });
        void this.sync();
      };
      ws.onmessage = (ev: MessageEvent) => {
        if (this.ws !== ws) return;
        let msg: { type?: string };
        try {
          msg = JSON.parse(String(ev.data)) as { type?: string };
        } catch {
          return;
        }
        if (msg.type === 'changes') void this.sync();
        else if (msg.type === 'billing') void this.refreshBilling(false, true);
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        this.store.set({ liveConnected: false });
        schedule();
      };
      ws.onerror = () => {
        /* close will follow */
      };
    };
    const schedule = () => {
      if (this.liveHid !== hid || this.liveTimer) return;
      const wait = Math.max(1000, 1000 - (Date.now() - this.lastLiveAttempt));
      this.liveTimer = setTimeout(connect, wait);
    };
    connect();
  }

  stopLive(): void {
    this.liveHid = null;
    if (this.liveTimer) clearTimeout(this.liveTimer);
    this.liveTimer = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
    if (this.store.getState().liveConnected) this.store.set({ liveConnected: false });
  }

  /** Periodic tick: push pending ops (≤10 s) and poll when live is down. */
  onTick(): void {
    const s = this.store.getState();
    if (!s.session || !s.currentHid) return;
    const d = this.store.household();
    if (!d || this.syncPromise) return;
    const since = Date.now() - this.lastSyncAt;
    if (d.queue.length > 0 && since >= 2000) void this.sync();
    else if (!s.liveConnected && since >= 4000) void this.sync();
    else if (since >= 30000) void this.sync();
  }

  startTimers(): void {
    if (this.tick) return;
    this.tick = setInterval(() => this.onTick(), this.opts.tickMs ?? 1000);
  }

  stopTimers(): void {
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
    this.stopLive();
  }

  /** Called on app start: resume the session / household and handle return from checkout. */
  start(): void {
    const s = this.store.getState();
    let screen: Screen | null = null;
    let fromCheckout = false;
    try {
      const params = new URLSearchParams(globalThis.location?.search ?? '');
      const sc = params.get('screen');
      if (sc === 'billing') {
        screen = 'billing';
        fromCheckout = true;
        globalThis.history?.replaceState?.(null, '', globalThis.location.pathname);
      }
    } catch {
      /* ignore */
    }
    if (s.session) {
      void this.loadHouseholds(true);
      if (s.currentHid && s.data[s.currentHid]) {
        this.openHousehold(s.currentHid, screen ?? s.screen);
        if (fromCheckout) void this.refreshBilling(true);
      }
    }
    if (this.opts.autoTimers !== false) this.startTimers();
  }

  // ---------- billing ----------
  async refreshBilling(refresh = false, silent = false): Promise<Billing | undefined> {
    let hid: string;
    try {
      hid = this.hid();
    } catch {
      return undefined;
    }
    const path = `/api/households/${hid}/billing${refresh ? '?refresh=true' : ''}`;
    if (silent) {
      try {
        const b = await request<Billing>(this.api(), 'GET', path);
        if (this.store.getState().currentHid === hid) this.store.set({ billing: b });
        return b;
      } catch {
        return undefined;
      }
    }
    const b = await this.online((cfg) => request<Billing>(cfg, 'GET', path));
    if (b && this.store.getState().currentHid === hid) this.store.set({ billing: b });
    return b;
  }

  async checkout(plan: 'plus' | 'family'): Promise<void> {
    const origin = globalThis.location?.origin ?? '';
    const back = `${origin}/?screen=billing`;
    const r = await this.online((cfg) =>
      request<{ url: string }>(cfg, 'POST', this.H('/billing/checkout'), { plan, successUrl: back, cancelUrl: back }),
    );
    if (r?.url) (this.opts.navigate ?? ((u: string) => globalThis.location.assign(u)))(r.url);
  }

  async cancelSubscription(): Promise<void> {
    const b = await this.online((cfg) => request<Billing>(cfg, 'POST', this.H('/billing/cancel'), { atPeriodEnd: true }));
    if (b) this.store.set({ billing: b });
  }
}

export function applyChanges(cur: HouseholdData, res: ChangesResponse, reset: boolean): HouseholdData {
  const server = (reset ? emptyEntities() : { ...cur.server }) as any;
  const order = { ...cur.order };
  let nextOrder = cur.nextOrder;
  const touched = new Set<string>();
  for (const c of res.changes ?? []) {
    if (!entityTypeOk(c.entity)) continue;
    if (!touched.has(c.entity)) {
      server[c.entity] = { ...server[c.entity] };
      touched.add(c.entity);
    }
    if (c.deleted || !c.data) delete server[c.entity][c.id];
    else {
      server[c.entity][c.id] = c.data;
      if (order[c.id] === undefined) order[c.id] = nextOrder++;
    }
  }
  return { ...cur, server, order, nextOrder, cursor: typeof res.cursor === 'number' ? res.cursor : cur.cursor };
}

/** Reassign order numbers so that same-date transactions follow server order; pending local creations stay newest. */
export function reorder(cur: HouseholdData, serverList: Transaction[]): HouseholdData {
  const order = { ...cur.order };
  let next = cur.nextOrder;
  const byDate = new Map<string, Transaction[]>();
  for (const t of serverList) {
    const l = byDate.get(t.date) ?? [];
    l.push(t);
    byDate.set(t.date, l);
  }
  for (const group of byDate.values()) {
    if (group.length < 2) continue;
    // server list: later created first → assign ascending numbers from the end
    const existing = group.map((t) => order[t.id]).filter((x): x is number => x !== undefined).sort((a, b) => a - b);
    if (existing.length !== group.length) continue;
    const reversed = [...group].reverse();
    reversed.forEach((t, i) => {
      order[t.id] = existing[i];
    });
  }
  for (const op of cur.queue) if (op.action === 'create' && op.entity === 'transaction') order[op.id] = next++;
  return { ...cur, order, nextOrder: next };
}

export type { Account, Budget, Category };
