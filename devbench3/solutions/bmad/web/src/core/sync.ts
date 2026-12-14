import { ApiError, NetworkError, onNetStatus, paywallText, request, type Conn } from './api';
import { LiveClient, liveUrl } from './live';
import { applyChanges, applyQueue, diffFields, emptyState, makeOp } from './model';
import { storage } from './storage';
import type {
  Change,
  Entity,
  EntityMap,
  Household,
  HouseholdState,
  Op,
  Rate,
  ServerBudget,
  Session,
  SyncResult,
  Transaction,
} from './types';

export const PUSH_BATCH = 500;
export const AUTO_SYNC_MS = 3000;

const ENTITY_LIMIT: Record<string, string> = {
  account: 'accounts',
  recurring: 'recurring',
  member: 'members',
};

let lastNetStatus: boolean | null = null;
onNetStatus((online) => {
  lastNetStatus = online;
});

export interface Snapshot {
  state: HouseholdState;
  view: EntityMap;
  status: 'online' | 'offline';
  conflict: string | null;
  paywall: string | null;
  syncing: boolean;
}

export interface StoreOptions {
  live?: boolean;
  timers?: boolean;
}

export class HouseholdStore {
  readonly session: Session;
  readonly hid: string;
  private state: HouseholdState;
  private snap: Snapshot;
  private listeners = new Set<() => void>();
  private billingListeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private live: LiveClient | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private unsubNet: (() => void) | null = null;
  private status: 'online' | 'offline';
  private conflict: string | null = null;
  private paywall: string | null = null;
  private disposed = false;

  constructor(session: Session, household: Household) {
    this.session = session;
    this.hid = household.id;
    const saved = storage.getHousehold(session.userId, household.id);
    this.state = saved ?? emptyState(household);
    if (!this.state.order) this.state.order = {};
    if (!this.state.budgetsCache) this.state.budgetsCache = {};
    if (!this.state.rates) this.state.rates = [];
    this.state.household = { ...this.state.household, ...household };
    this.status = lastNetStatus === true ? 'online' : 'offline';
    this.snap = this.makeSnap();
    this.persist();
  }

  get conn(): Conn {
    return { base: this.session.serverUrl, token: this.session.token };
  }

  get H(): string {
    return `/api/households/${encodeURIComponent(this.hid)}`;
  }

  /* ---------- React plumbing ---------- */

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getSnapshot = (): Snapshot => this.snap;

  onBilling(l: () => void): () => void {
    this.billingListeners.add(l);
    return () => {
      this.billingListeners.delete(l);
    };
  }

  private makeSnap(): Snapshot {
    return {
      state: this.state,
      view: applyQueue(this.state.server, this.state.queue),
      status: this.status,
      conflict: this.conflict,
      paywall: this.paywall,
      syncing: this.running !== null,
    };
  }

  private emit(): void {
    this.snap = this.makeSnap();
    for (const l of this.listeners) l();
  }

  private persist(): void {
    if (this.disposed) return;
    try {
      storage.setHousehold(this.session.userId, this.state);
    } catch {
      /* quota: ignore */
    }
  }

  private commit(): void {
    this.state = { ...this.state };
    this.persist();
    this.emit();
  }

  /* ---------- lifecycle ---------- */

  start(opts: StoreOptions = {}): void {
    const { live = true, timers = true } = opts;
    this.unsubNet = onNetStatus((online) => {
      const s = online ? 'online' : 'offline';
      if (s !== this.status) {
        this.status = s;
        this.emit();
      }
    });
    if (live) {
      this.live = new LiveClient(liveUrl(this.session.serverUrl, this.hid, this.session.token), {
        onChanges: (cursor) => {
          if (cursor > this.state.cursor || this.state.queue.length > 0) void this.sync();
        },
        onBilling: () => {
          for (const l of this.billingListeners) l();
        },
        onOpen: () => {
          void this.sync();
        },
      });
      this.live.start();
    }
    if (timers) {
      this.interval = setInterval(() => {
        if (this.state.queue.length > 0 || !this.live?.open) void this.sync();
      }, AUTO_SYNC_MS);
    }
    void this.refreshHousehold();
    void this.sync();
  }

  stop(): void {
    this.disposed = true;
    this.live?.stop();
    this.live = null;
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    this.unsubNet?.();
    this.unsubNet = null;
    this.listeners.clear();
    this.billingListeners.clear();
  }

  /* ---------- UI state ---------- */

  get household(): Household {
    return this.state.household;
  }

  get canWrite(): boolean {
    return this.state.household.role !== 'viewer';
  }

  dismissConflict(): void {
    this.conflict = null;
    this.emit();
  }

  setPaywall(text: string | null): void {
    this.paywall = text;
    this.emit();
  }

  /* ---------- local mutations (queued) ---------- */

  private enqueue(ops: Op[]): boolean {
    if (!this.canWrite || ops.length === 0) return false;
    for (const op of ops) {
      if (op.action === 'create' && this.state.order[op.id] === undefined) {
        this.state.order = { ...this.state.order, [op.id]: ++this.state.orderCounter };
      }
    }
    this.state.queue = [...this.state.queue, ...ops];
    this.commit();
    void this.sync();
    return true;
  }

  create(entity: string, data: Record<string, unknown>, id: string): boolean {
    return this.enqueue([makeOp(entity, 'create', id, data)]);
  }

  /** Queue an update with only the changed fields; returns false if nothing changed or not allowed. */
  update(entity: string, id: string, patch: Record<string, unknown>): boolean {
    const cur = this.snap.view[entity]?.[id];
    if (!cur) return false;
    const changed = diffFields(cur, patch);
    if (Object.keys(changed).length === 0) return false;
    return this.enqueue([makeOp(entity, 'update', id, changed, cur.version ?? 1)]);
  }

  remove(entity: string, id: string): boolean {
    const cur = this.snap.view[entity]?.[id];
    return this.enqueue([makeOp(entity, 'delete', id, undefined, cur?.version ?? 1)]);
  }

  saveBudget(month: string, categoryId: string, limit: number, rollover: boolean): boolean {
    const id = `${month}:${categoryId}`;
    const cur = this.snap.view.budget?.[id];
    if (cur) {
      if (cur.limit === limit && cur.rollover === rollover) return this.canWrite;
      return this.update('budget', id, { limit, rollover });
    }
    return this.create('budget', { month, categoryId, limit, rollover }, id);
  }

  /* ---------- sync ---------- */

  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          await this.syncOnce();
        } while (this.again && !this.disposed);
      } finally {
        this.running = null;
        if (!this.disposed) this.emit();
      }
    })();
    this.emit();
    return this.running;
  }

  private async syncOnce(): Promise<void> {
    try {
      await this.push();
      await this.pull();
    } catch (e) {
      if (!(e instanceof NetworkError) && !(e instanceof ApiError)) throw e;
    }
  }

  private async push(): Promise<void> {
    const messages: string[] = [];
    let paywall: string | null = null;
    while (this.state.queue.length > 0 && !this.disposed) {
      const batch = this.state.queue.slice(0, PUSH_BATCH);
      const sent = new Set(batch.map((o) => o.opId));
      let res: { results: SyncResult[]; cursor: number };
      try {
        res = await request(this.conn, 'POST', `${this.H}/sync`, { clientId: storage.clientId(), ops: batch });
      } catch (e) {
        if (e instanceof ApiError && [400, 402, 403, 404, 409, 422].includes(e.status)) {
          // The whole batch was refused: drop it so the queue cannot get stuck forever.
          this.state.queue = this.state.queue.filter((o) => !sent.has(o.opId));
          this.commit();
          messages.push(`sync rejected ${e.code}`);
          const pw = paywallText(e.code, typeof e.detail.limit === 'string' ? e.detail.limit : null, 'accounts');
          if (pw) paywall = pw;
          break;
        }
        throw e;
      }
      const byOp = new Map(batch.map((o) => [o.opId, o]));
      const server = { ...this.state.server };
      for (const r of res.results ?? []) {
        const op = byOp.get(r.opId);
        if (!op) continue;
        const table = (server[op.entity] = { ...(server[op.entity] ?? {}) });
        if (r.entity) table[op.id] = r.entity as Entity;
        else if (op.action === 'delete' && r.status === 'applied') delete table[op.id];
        if (r.status === 'merged') {
          messages.push(`${op.entity} ${op.id} merged (${(r.conflicts ?? []).join(', ')})`);
        } else if (r.status === 'rejected') {
          messages.push(`${op.entity} ${op.id} rejected ${r.code ?? 'ERROR'}`);
          const pw = paywallText(r.code ?? '', r.limit ?? ENTITY_LIMIT[op.entity] ?? op.entity);
          if (pw) paywall = pw;
        }
      }
      this.state.server = server;
      this.state.queue = this.state.queue.filter((o) => !sent.has(o.opId));
      this.commit();
    }
    if (messages.length > 0) {
      this.conflict = `Conflict: ${messages.join('; ')}`;
      if (paywall) this.paywall = paywall;
      this.emit();
    }
  }

  async pull(): Promise<void> {
    let full = false;
    let res: { cursor: number; changes: Change[] };
    try {
      res = await request(this.conn, 'GET', `${this.H}/changes?since=${this.state.cursor}`);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 410 || e.code === 'RESYNC_REQUIRED')) {
        full = true;
        res = await request(this.conn, 'GET', `${this.H}/changes?since=0`);
      } else throw e;
    }
    if (full || this.state.cursor === 0) {
      this.state.server = {};
      this.state.order = {};
      this.state.orderCounter = 0;
      full = true;
    } else {
      this.state.server = { ...this.state.server };
    }
    applyChanges(this.state, res.changes ?? []);
    this.state.cursor = Number(res.cursor ?? this.state.cursor);
    if (full) {
      await this.fetchOrder();
      // Creates still queued sort after server entities, in queue order.
      const order = { ...this.state.order };
      for (const op of this.state.queue) {
        if (op.action === 'create' && order[op.id] === undefined) order[op.id] = ++this.state.orderCounter;
      }
      this.state.order = order;
    }
    this.commit();
    await this.refreshRates();
  }

  /** Establish creation order from server lists after a full pull. */
  private async fetchOrder(): Promise<void> {
    try {
      const order: Record<string, number> = { ...this.state.order };
      let counter = 0;
      for (const type of ['account', 'category']) {
        const path = type === 'account' ? 'accounts' : 'categories';
        const items = await request<Entity[]>(this.conn, 'GET', `${this.H}/${path}`);
        for (const it of items ?? []) order[it.id] = ++counter;
      }
      if (Object.keys(this.state.server.transaction ?? {}).length > 0) {
        const all: Transaction[] = [];
        for (let page = 0; page < 100; page++) {
          const items = await request<Transaction[]>(
            this.conn,
            'GET',
            `${this.H}/transactions?limit=1000&offset=${page * 1000}`,
          );
          all.push(...(items ?? []));
          if (!items || items.length < 1000) break;
        }
        for (let i = all.length - 1; i >= 0; i--) order[all[i].id] = ++counter;
      }
      for (const id of Object.keys(order)) if (order[id] > counter) counter = order[id];
      this.state.order = order;
      this.state.orderCounter = Math.max(counter, this.state.orderCounter);
    } catch (e) {
      if (!(e instanceof NetworkError) && !(e instanceof ApiError)) throw e;
    }
  }

  async refreshRates(): Promise<void> {
    try {
      const rates = await request<Rate[]>(this.conn, 'GET', `${this.H}/rates`);
      if (Array.isArray(rates) && JSON.stringify(rates) !== JSON.stringify(this.state.rates)) {
        this.state.rates = rates;
        this.commit();
      }
    } catch {
      /* keep cached */
    }
  }

  async refreshBudgets(month: string): Promise<void> {
    try {
      const rows = await request<ServerBudget[]>(this.conn, 'GET', `${this.H}/budgets?month=${encodeURIComponent(month)}`);
      if (Array.isArray(rows)) {
        this.state.budgetsCache = { ...this.state.budgetsCache, [month]: rows };
        this.commit();
      }
    } catch {
      /* offline: keep cache */
    }
  }

  async refreshHousehold(): Promise<void> {
    try {
      const h = await request<Household>(this.conn, 'GET', this.H);
      if (h && h.id) {
        this.state.household = { ...this.state.household, ...h };
        this.commit();
      }
    } catch {
      /* offline */
    }
  }
}
