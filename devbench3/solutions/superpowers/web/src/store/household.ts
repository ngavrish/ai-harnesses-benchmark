import { Api, ApiError, NetworkError, errorText, onConnectivity, uuid } from '../api';
import {
  applyChanges,
  buildLocal,
  Change,
  diffFields,
  Entity,
  EntityMap,
  enqueueOp,
  Op,
  OpAction,
  OpResult,
  processResults,
} from './engine';
import { LiveConnection } from './live';
import { KEYS, loadJson, saveJson } from './storage';

export interface HouseholdInfo {
  id: string;
  name: string;
  baseCurrency: string;
  role: string;
  timezone?: string;
}

export interface Rate {
  currency: string;
  date: string;
  rate: string;
}

export interface PersistedHousehold {
  info: HouseholdInfo;
  server: EntityMap;
  cursor: number;
  queue: Op[];
  order: Record<string, number>;
  nextOrder: number;
  rates: Rate[];
  conflict: string | null;
  paywall: string | null;
  serverBudgets: Record<string, Entity>;
}

export type Status = 'online' | 'offline';

const MAX_BATCH = 500;

export function getClientId(): string {
  let id = loadJson<string | null>(KEYS.clientId, null);
  if (!id) {
    id = uuid();
    saveJson(KEYS.clientId, id);
  }
  return id;
}

export class HouseholdStore {
  state: PersistedHousehold;
  status: Status = 'online';
  lastError: string | null = null;
  readonly inflight = new Set<string>();
  private listeners = new Set<() => void>();
  private billingListeners = new Set<() => void>();
  private localCache: { server: EntityMap; queue: Op[]; value: EntityMap } | null = null;
  private syncing: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private live: LiveConnection | null = null;
  private unsubConn: (() => void) | null = null;
  private ratesFetchedAt = 0;
  version = 0;
  readonly hid: string;
  private readonly key: string;

  constructor(
    public api: Api,
    public userId: string,
    info: HouseholdInfo,
    public clientId: string = getClientId(),
  ) {
    this.hid = info.id;
    this.key = KEYS.household(userId, info.id);
    const loaded = loadJson<PersistedHousehold | null>(this.key, null);
    this.state = {
      info,
      server: {},
      cursor: 0,
      queue: [],
      order: {},
      nextOrder: 1,
      rates: [],
      conflict: null,
      paywall: null,
      serverBudgets: {},
      ...(loaded ?? {}),
    };
    if (loaded) this.state.info = info.name === '' && loaded.info ? loaded.info : { ...loaded.info, ...info };
    this.persist();
  }

  get base(): string {
    return `/api/households/${encodeURIComponent(this.hid)}`;
  }

  get role(): string {
    return this.state.info.role;
  }

  get canWrite(): boolean {
    return this.role !== 'viewer';
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onBilling(fn: () => void): () => void {
    this.billingListeners.add(fn);
    return () => this.billingListeners.delete(fn);
  }

  private persist(): void {
    saveJson(this.key, this.state);
  }

  private changed(): void {
    this.persist();
    this.version++;
    for (const fn of this.listeners) fn();
  }

  setStatus(s: Status): void {
    if (this.status !== s) {
      this.status = s;
      this.version++;
      for (const fn of this.listeners) fn();
    }
  }

  local(): EntityMap {
    const { server, queue } = this.state;
    if (this.localCache && this.localCache.server === server && this.localCache.queue === queue) return this.localCache.value;
    const value = buildLocal(server, queue);
    this.localCache = { server, queue, value };
    return value;
  }

  list(entity: string): Entity[] {
    const m = this.local()[entity] ?? {};
    const order = this.state.order;
    return Object.values(m).sort((a, b) => (order[a.id] ?? 0) - (order[b.id] ?? 0));
  }

  get pending(): number {
    return this.state.queue.length;
  }

  updateInfo(info: Partial<HouseholdInfo>): void {
    this.state.info = { ...this.state.info, ...info };
    this.changed();
  }

  setPaywall(text: string | null): void {
    this.state.paywall = text;
    this.changed();
  }

  dismissConflict(): void {
    this.state.conflict = null;
    this.changed();
  }

  setServerBudgets(list: Entity[]): void {
    const m = { ...this.state.serverBudgets };
    for (const b of list) m[b.id] = b;
    this.state.serverBudgets = m;
    this.changed();
  }

  /** Enqueue a local change. Throws ApiError(FORBIDDEN) for viewers (never enqueued). */
  mutate(entity: string, action: OpAction, id: string, data?: Record<string, any>): Op | null {
    if (!this.canWrite) throw new ApiError(403, 'FORBIDDEN', 'Viewer cannot change data');
    const cur = this.local()[entity]?.[id];
    const op: Op = { opId: uuid(), entity, action, id };
    if (action === 'create') {
      op.data = { ...(data ?? {}) };
    } else if (action === 'update') {
      if (!cur) throw new ApiError(404, 'NOT_FOUND', 'Entity not found');
      const patch = diffFields(cur, data ?? {});
      if (Object.keys(patch).length === 0) return null;
      op.baseVersion = cur.version ?? 1;
      op.data = patch;
    } else {
      op.baseVersion = cur?.version ?? 1;
    }
    this.state.queue = enqueueOp(this.state.queue, op, this.inflight);
    if (action === 'create' && this.state.order[id] === undefined) this.state.order = { ...this.state.order, [id]: this.state.nextOrder++ };
    this.changed();
    void this.sync();
    return op;
  }

  sync(): Promise<void> {
    if (this.syncing) {
      this.again = true;
      return this.syncing;
    }
    const run = async () => {
      do {
        this.again = false;
        await this.doSync();
      } while (this.again);
    };
    this.syncing = run().finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async doSync(): Promise<void> {
    const conflicts: string[] = [];
    let paywall: string | null = null;
    try {
      for (;;) {
        const batch = this.state.queue.slice(0, MAX_BATCH);
        if (batch.length === 0) break;
        for (const op of batch) this.inflight.add(op.opId);
        let res: { results: OpResult[]; cursor?: number };
        try {
          res = await this.api.post(`${this.base}/sync`, {
            clientId: this.clientId,
            ops: batch.map(toWire),
          });
        } finally {
          this.inflight.clear();
        }
        const results = res?.results ?? [];
        this.state.server = applyResultEntities(this.state.server, batch, results);
        const summary = processResults(this.state.queue, batch, results);
        const progressed = summary.queue.length < this.state.queue.length;
        this.state.queue = summary.queue;
        if (summary.conflictText) conflicts.push(summary.conflictText);
        if (summary.paywall) paywall = summary.paywall;
        this.changed();
        if (!progressed) break;
      }
      await this.pull();
      if (Date.now() - this.ratesFetchedAt > 30000) await this.fetchRates();
      this.lastError = null;
      this.setStatus('online');
    } catch (e) {
      if (e instanceof NetworkError) this.setStatus('offline');
      else {
        this.setStatus('online');
        this.lastError = errorText(e);
      }
    } finally {
      if (conflicts.length) this.state.conflict = conflicts.join(' | ');
      if (paywall) this.state.paywall = paywall;
      this.changed();
    }
  }

  async pull(): Promise<void> {
    let full = this.state.cursor === 0;
    let res: { cursor: number; changes: Change[] };
    try {
      res = await this.api.get(`${this.base}/changes?since=${this.state.cursor}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) {
        full = true;
        res = await this.api.get(`${this.base}/changes?since=0`);
      } else throw e;
    }
    const changes = (res?.changes ?? []).filter((c) => c.entity !== 'access');
    const server = applyChanges(full ? {} : this.state.server, changes);
    const order = { ...this.state.order };
    let next = this.state.nextOrder;
    for (const ch of changes) if (!ch.deleted && order[ch.id] === undefined) order[ch.id] = next++;
    this.state.server = server;
    this.state.order = order;
    this.state.nextOrder = next;
    this.state.cursor = Number(res?.cursor ?? this.state.cursor);
    this.changed();
    if (full) await this.fixTransactionOrder().catch(() => undefined);
  }

  /** After a full load, align creation order of transactions with the server ordering. */
  private async fixTransactionOrder(): Promise<void> {
    const list = await this.api.get<Entity[]>(`${this.base}/transactions?limit=1000`);
    if (!Array.isArray(list)) return;
    const order = { ...this.state.order };
    let next = this.state.nextOrder;
    const base = next;
    list.forEach((t, i) => {
      order[t.id] = base + (list.length - i);
    });
    next = base + list.length + 1;
    for (const op of this.state.queue) if (op.action === 'create') order[op.id] = next++;
    this.state.order = order;
    this.state.nextOrder = next;
    this.changed();
  }

  async fetchRates(): Promise<void> {
    try {
      const rates = await this.api.get<Rate[]>(`${this.base}/rates`);
      if (Array.isArray(rates)) {
        this.state.rates = rates;
        this.ratesFetchedAt = Date.now();
        this.changed();
      }
    } catch (e) {
      if (e instanceof NetworkError) throw e;
    }
  }

  start(intervalMs = 3000, liveEnabled = true): void {
    this.unsubConn = onConnectivity((online) => this.setStatus(online ? 'online' : 'offline'));
    if (liveEnabled && this.api.token) {
      this.live = new LiveConnection(this.api.baseUrl, this.hid, this.api.token, {
        onChanges: (cursor) => {
          if (cursor !== this.state.cursor) void this.sync();
        },
        onBilling: () => {
          for (const fn of this.billingListeners) fn();
        },
        onOpen: () => void this.sync(),
      });
      this.live.start();
    }
    this.timer = setInterval(() => {
      if (this.state.queue.length > 0 || !this.live?.open) void this.sync();
    }, intervalMs);
    void this.sync();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.live?.stop();
    this.live = null;
    this.unsubConn?.();
    this.unsubConn = null;
  }
}

/** Mirror the server state reported in push results (so applied ops stay visible even if the pull fails). */
export function applyResultEntities(server: EntityMap, sent: Op[], results: OpResult[]): EntityMap {
  const byId = new Map(sent.map((o) => [o.opId, o]));
  const m: EntityMap = { ...server };
  for (const r of results) {
    const op = byId.get(r.opId);
    if (!op || r.entity === undefined) continue;
    const bucket = { ...(m[op.entity] ?? {}) };
    if (r.entity === null) delete bucket[op.id];
    else bucket[op.id] = r.entity;
    m[op.entity] = bucket;
  }
  return m;
}

function toWire(op: Op): Record<string, unknown> {
  const w: Record<string, unknown> = { opId: op.opId, entity: op.entity, action: op.action, id: op.id };
  if (op.action !== 'create') w.baseVersion = op.baseVersion ?? 1;
  if (op.action !== 'delete') w.data = op.data ?? {};
  return w;
}
