/** Pure sync-engine primitives: entity maps, op queue coalescing, change application, result processing. */

export type Entity = Record<string, any> & { id: string; version?: number };
export type EntityMap = Record<string, Record<string, Entity>>;

export type OpAction = 'create' | 'update' | 'delete';
export interface Op {
  opId: string;
  entity: string;
  action: OpAction;
  id: string;
  baseVersion?: number;
  data?: Record<string, any>;
}

export interface Change {
  seq: number;
  entity: string;
  id: string;
  deleted: boolean;
  data?: Entity | null;
}

export interface OpResult {
  opId: string;
  status: 'applied' | 'merged' | 'rejected';
  code?: string;
  conflicts?: string[];
  entity?: Entity | null;
  limit?: string;
  [k: string]: unknown;
}

const DEFAULTS: Record<string, Record<string, any>> = {
  account: { openingBalance: 0 },
  transaction: { payee: '', note: '', splits: [], toAccountId: null, toAmount: null, recurringId: null, tags: [] },
  budget: { rollover: false },
};

export function cloneMap(m: EntityMap): EntityMap {
  const out: EntityMap = {};
  for (const t of Object.keys(m)) out[t] = { ...m[t] };
  return out;
}

/** Apply a single op to an entity map (mutates `m`, which must be a clone owned by the caller). */
export function applyOpInPlace(m: EntityMap, op: Op): void {
  const bucket = (m[op.entity] ??= {});
  const cur = bucket[op.id];
  if (op.action === 'create') {
    if (cur) return; // already exists (e.g. already applied on server)
    bucket[op.id] = { ...(DEFAULTS[op.entity] ?? {}), ...(op.data ?? {}), id: op.id, version: 1 };
  } else if (op.action === 'update') {
    if (!cur) return; // deleted on server: delete wins
    bucket[op.id] = { ...cur, ...(op.data ?? {}), id: op.id, version: (cur.version ?? 0) + 1 };
  } else {
    if (!cur) return;
    delete bucket[op.id];
    if (op.entity === 'category') {
      const budgets = m.budget ?? {};
      for (const [bid, b] of Object.entries(budgets)) if (b.categoryId === op.id) delete budgets[bid];
    }
  }
}

export function buildLocal(server: EntityMap, queue: Op[]): EntityMap {
  const m = cloneMap(server);
  for (const op of queue) applyOpInPlace(m, op);
  return m;
}

/**
 * Add an op to the queue, coalescing with queued (not in-flight) ops for the same entity:
 * create+update → create, update+update → update (first baseVersion), create+delete → nothing,
 * update+delete → delete.
 */
export function enqueueOp(queue: Op[], op: Op, inflight: ReadonlySet<string> = new Set()): Op[] {
  const sameIdx: number[] = [];
  queue.forEach((q, i) => {
    if (q.entity === op.entity && q.id === op.id) sameIdx.push(i);
  });
  const anyInflight = sameIdx.some((i) => inflight.has(queue[i].opId));
  if (sameIdx.length === 0 || anyInflight) return [...queue, op];
  const last = queue[sameIdx[sameIdx.length - 1]];
  if (op.action === 'update') {
    if (last.action === 'create' || last.action === 'update') {
      const merged: Op = { ...last, data: { ...(last.data ?? {}), ...(op.data ?? {}) } };
      return queue.map((q) => (q === last ? merged : q));
    }
    return [...queue, op];
  }
  if (op.action === 'delete') {
    const hasCreate = sameIdx.some((i) => queue[i].action === 'create');
    const rest = queue.filter((_, i) => !sameIdx.includes(i));
    if (hasCreate) return rest; // never reached the server: drop everything
    const firstBase = queue[sameIdx[0]].baseVersion;
    return [...rest, { ...op, baseVersion: firstBase ?? op.baseVersion }];
  }
  return [...queue, op];
}

/** Apply pulled changes to the server mirror (returns a new map). */
export function applyChanges(server: EntityMap, changes: Change[]): EntityMap {
  const m = cloneMap(server);
  for (const ch of changes) {
    const bucket = (m[ch.entity] ??= {});
    if (ch.deleted || !ch.data) delete bucket[ch.id];
    else bucket[ch.id] = ch.data;
  }
  return m;
}

const LIMIT_BY_ENTITY: Record<string, string> = {
  account: 'accounts',
  recurring: 'recurring',
  member: 'members',
};

export interface ResultSummary {
  queue: Op[];
  merged: { op: Op; conflicts: string[] }[];
  rejected: { op: Op; code: string }[];
  paywall: string | null;
  conflictText: string | null;
}

export function processResults(queue: Op[], sent: Op[], results: OpResult[]): ResultSummary {
  const byId = new Map(results.map((r) => [r.opId, r]));
  const done = new Set<string>();
  const merged: ResultSummary['merged'] = [];
  const rejected: ResultSummary['rejected'] = [];
  let paywall: string | null = null;
  for (const op of sent) {
    const r = byId.get(op.opId);
    if (!r) continue;
    done.add(op.opId);
    if (r.status === 'merged') merged.push({ op, conflicts: r.conflicts ?? [] });
    if (r.status === 'rejected') {
      const code = r.code ?? 'REJECTED';
      rejected.push({ op, code });
      if (code === 'PLAN_LIMIT' || code === 'PLAN_REQUIRED') {
        const limit = typeof r.limit === 'string' ? r.limit : (LIMIT_BY_ENTITY[op.entity] ?? op.entity);
        paywall = paywallText(code, limit);
      }
    }
  }
  const parts: string[] = [];
  for (const m of merged) parts.push(`${m.op.entity} merged (conflicts: ${m.conflicts.join(', ') || 'none'})`);
  for (const r of rejected) parts.push(`${r.op.entity} ${r.op.action} rejected: ${r.code}`);
  return {
    queue: queue.filter((q) => !done.has(q.opId)),
    merged,
    rejected,
    paywall,
    conflictText: parts.length ? `Sync conflict: ${parts.join('; ')}` : null,
  };
}

export function paywallText(code: string, limit: string): string {
  if (code === 'PLAN_REQUIRED') return `Upgrade required (${code}): ${limit} is not available on your plan.`;
  return `Plan limit reached (${code}): ${limit}. Upgrade your plan to add more.`;
}

/** Fields of `next` that differ from `cur` (deep compare via JSON). */
export function diffFields(cur: Record<string, any>, next: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const k of Object.keys(next)) {
    if (JSON.stringify(cur[k]) !== JSON.stringify(next[k])) out[k] = next[k];
  }
  return out;
}
