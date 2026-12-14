import { newId } from './storage';
import type { Change, Entity, EntityMap, Household, HouseholdState, Op, OpAction } from './types';

export function emptyState(household: Household): HouseholdState {
  return {
    household,
    server: {},
    cursor: 0,
    queue: [],
    rates: [],
    order: {},
    orderCounter: 0,
    budgetsCache: {},
  };
}

function cloneMap(m: EntityMap): EntityMap {
  const out: EntityMap = {};
  for (const [t, ents] of Object.entries(m)) out[t] = { ...ents };
  return out;
}

/** Apply one op to a (mutable, shallow-cloned) view. */
export function applyOp(view: EntityMap, op: Op): void {
  const table = (view[op.entity] ??= {});
  if (op.action === 'create') {
    table[op.id] = { ...(op.data ?? {}), id: op.id, version: 1 } as Entity;
  } else if (op.action === 'update') {
    const cur = table[op.id];
    if (!cur) return;
    const next: Entity = { ...cur, ...(op.data ?? {}), id: op.id, version: (cur.version ?? 0) + 1 };
    // Same-currency transfer: toAmount follows amount when not given explicitly.
    if (op.entity === 'transaction' && next.type === 'transfer' && op.data && 'amount' in op.data && !('toAmount' in op.data)) {
      const accounts = view.account ?? {};
      const from = accounts[String(next.accountId)];
      const to = accounts[String(next.toAccountId)];
      if (from && to && from.currency === to.currency) next.toAmount = next.amount;
    }
    table[op.id] = next;
  } else {
    delete table[op.id];
    if (op.entity === 'category') {
      const budgets = view.budget ?? {};
      for (const [bid, b] of Object.entries(budgets)) if (b.categoryId === op.id) delete budgets[bid];
    }
  }
}

/** Optimistic view = server state with queued ops applied in order. */
export function applyQueue(server: EntityMap, queue: Op[]): EntityMap {
  const view = cloneMap(server);
  for (const op of queue) applyOp(view, op);
  return view;
}

export function makeOp(
  entity: string,
  action: OpAction,
  id: string,
  data?: Record<string, unknown>,
  baseVersion?: number,
): Op {
  const op: Op = { opId: newId(), entity, action, id };
  if (action !== 'create') op.baseVersion = baseVersion ?? 1;
  if (data !== undefined) op.data = data;
  return op;
}

/** Return only fields of `next` whose JSON value differs from `cur`. */
export function diffFields(cur: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(next)) {
    if (JSON.stringify(cur[k] ?? null) !== JSON.stringify(v ?? null)) out[k] = v;
  }
  return out;
}

/** Apply pulled changes to server state (mutates `state`). */
export function applyChanges(state: HouseholdState, changes: Change[]): void {
  for (const c of changes) {
    if (c.entity === 'access') continue;
    const table = (state.server[c.entity] ??= {});
    if (c.deleted || !c.data) {
      delete table[c.id];
    } else {
      table[c.id] = c.data;
      if (state.order[c.id] === undefined) state.order[c.id] = ++state.orderCounter;
    }
  }
}

export function list<T>(view: EntityMap, type: string): T[] {
  return Object.values(view[type] ?? {}) as unknown as T[];
}
