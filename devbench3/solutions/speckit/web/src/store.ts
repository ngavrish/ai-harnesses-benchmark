/** Persistent application store (localStorage) with derived local state. */
import type {
  Billing,
  Entities,
  EntityType,
  HouseholdInfo,
  Op,
  Rate,
  Screen,
  Session,
  BudgetView,
} from './types';
import { ENTITY_TYPES } from './types';

export const STORAGE_KEY = 'family-budget-state-v1';

export interface HouseholdData {
  info: HouseholdInfo;
  server: Entities;
  cursor: number;
  queue: Op[];
  order: Record<string, number>;
  nextOrder: number;
  rates: Rate[];
  serverBudgets: Record<string, BudgetView[]>;
}

export interface PersistedState {
  serverUrl: string;
  clientId: string;
  session: Session | null;
  households: HouseholdInfo[];
  currentHid: string | null;
  screen: Screen;
  data: Record<string, HouseholdData>;
}

export interface EphemeralState {
  syncStatus: 'online' | 'offline';
  conflict: string | null;
  paywall: string | null;
  formError: string | null;
  syncing: boolean;
  billing: Billing | null;
  liveConnected: boolean;
}

export type AppState = PersistedState & EphemeralState;

export function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function emptyEntities(): Entities {
  return { account: {}, category: {}, transaction: {}, budget: {}, recurring: {} };
}

export function newHouseholdData(info: HouseholdInfo): HouseholdData {
  return {
    info,
    server: emptyEntities(),
    cursor: 0,
    queue: [],
    order: {},
    nextOrder: 1,
    rates: [],
    serverBudgets: {},
  };
}

function defaultPersisted(): PersistedState {
  return {
    serverUrl: 'http://127.0.0.1:8080',
    clientId: uuid(),
    session: null,
    households: [],
    currentHid: null,
    screen: 'accounts',
    data: {},
  };
}

export function loadPersisted(storage: Storage | undefined = globalThis.localStorage): PersistedState {
  const def = defaultPersisted();
  if (!storage) return def;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const data: Record<string, HouseholdData> = {};
    for (const [k, v] of Object.entries(parsed.data ?? {})) {
      const base = newHouseholdData(v.info);
      data[k] = { ...base, ...v, server: { ...emptyEntities(), ...(v.server ?? {}) } };
    }
    return { ...def, ...parsed, data, clientId: parsed.clientId || def.clientId };
  } catch {
    return def;
  }
}

/** Apply an op to entity maps (mutates the given maps object, which must be a fresh copy). */
export function applyOp(e: Entities, op: Op): void {
  const map = e[op.entity] as Record<string, any>;
  if (!map) return;
  if (op.action === 'create') {
    const base: Record<string, unknown> = { ...(op.data ?? {}), id: op.id, version: 1 };
    if (op.entity === 'transaction') {
      base.payee = base.payee ?? '';
      base.note = base.note ?? '';
      base.splits = base.splits ?? [];
      base.toAccountId = base.toAccountId ?? null;
      base.toAmount = base.toAmount ?? null;
    }
    if (op.entity === 'account') base.openingBalance = base.openingBalance ?? 0;
    if (op.entity === 'budget') base.rollover = base.rollover ?? false;
    map[op.id] = base;
  } else if (op.action === 'update') {
    const cur = map[op.id];
    if (!cur) return;
    map[op.id] = { ...cur, ...(op.data ?? {}), version: (cur.version ?? 0) + 1 };
  } else {
    delete map[op.id];
  }
}

const derivedCache = new WeakMap<HouseholdData, Entities>();

/** Local state = server state + pending ops re-applied. */
export function deriveLocal(d: HouseholdData): Entities {
  const cached = derivedCache.get(d);
  if (cached) return cached;
  const e = emptyEntities();
  for (const t of ENTITY_TYPES) (e as any)[t] = { ...(d.server[t] ?? {}) };
  for (const op of d.queue) applyOp(e, op);
  derivedCache.set(d, e);
  return e;
}

export type Listener = () => void;

export class Store {
  private state: AppState;
  private listeners = new Set<Listener>();
  private storage: Storage | undefined;

  constructor(storage: Storage | undefined = globalThis.localStorage) {
    this.storage = storage;
    this.state = {
      ...loadPersisted(storage),
      syncStatus: 'offline',
      conflict: null,
      paywall: null,
      formError: null,
      syncing: false,
      billing: null,
      liveConnected: false,
    };
  }

  getState = (): AppState => this.state;

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  set(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)): void {
    const p = typeof patch === 'function' ? patch(this.state) : patch;
    this.state = { ...this.state, ...p };
    this.persist();
    for (const l of [...this.listeners]) l();
  }

  persist(): void {
    if (!this.storage) return;
    const s = this.state;
    const p: PersistedState = {
      serverUrl: s.serverUrl,
      clientId: s.clientId,
      session: s.session,
      households: s.households,
      currentHid: s.currentHid,
      screen: s.screen,
      data: s.data,
    };
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(p));
    } catch {
      /* quota exceeded — ignore */
    }
  }

  household(hid?: string | null): HouseholdData | null {
    const id = hid ?? this.state.currentHid;
    if (!id) return null;
    return this.state.data[id] ?? null;
  }

  updateHousehold(hid: string, fn: (d: HouseholdData) => HouseholdData): void {
    this.set((s) => {
      const cur = s.data[hid];
      if (!cur) return {};
      return { data: { ...s.data, [hid]: fn(cur) } };
    });
  }

  ensureHousehold(info: HouseholdInfo): void {
    this.set((s) => {
      const cur = s.data[info.id];
      const d = cur ? { ...cur, info: { ...cur.info, ...info } } : newHouseholdData(info);
      return { data: { ...s.data, [info.id]: d } };
    });
  }

  setError(msg: string | null): void {
    if (this.state.formError !== msg) this.set({ formError: msg });
  }
}

export function entityTypeOk(t: string): t is EntityType {
  return (ENTITY_TYPES as string[]).includes(t);
}
