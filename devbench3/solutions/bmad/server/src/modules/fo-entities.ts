/** ENTITIES.md — legal entities, ownership structure, look-through net worth. */
import { route, ok } from '../http.js';
import { ApiError, fail, invalid, notFound } from '../lib/errors.js';
import { Frac, ZERO } from '../lib/frac.js';
import { MissingRate } from '../lib/money.js';
import { isValidDate, optNullStr, reqDate, reqName, type Obj } from '../lib/validate.js';
import { accountVisible, entityVisible, today, type Ctx } from '../context.js';
import { defineEntity, listEnt, loadEnt } from '../store.js';
import { restEntity } from '../routes/rest.js';
import { accountBalance, nameKey } from '../entities/account.js';
import { accountExtraValue, checkInUse, runGuards } from '../hooks.js';
import { rateTable } from '../reports.js';
import { assetValueAt } from './assets.js';
import { loanBalanceAt } from './loans.js';

const TYPES = ['individual', 'trust', 'llc', 'partnership', 'foundation', 'other'];
const PCT_RE = /^\d{1,3}(\.\d{1,4})?$/;
const RESIDENCE_RE = /^[A-Z]{2}$/;

const cmpNameId = (a: Obj, b: Obj): number => {
  const x = nameKey(a.name), y = nameKey(b.name);
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

export const legalEntityDef = defineEntity({
  type: 'entity',
  plural: 'entities',
  immutable: ['type'],
  undoable: true,
  normalize(_ctx, input) {
    const name = reqName(input.name);
    if (!TYPES.includes(input.type)) invalid(`type must be one of ${TYPES.join(', ')}`);
    const taxId = optNullStr(input.taxId, 'taxId', 30);
    const residence = input.residence === undefined || input.residence === null ? null : input.residence;
    if (residence !== null && (typeof residence !== 'string' || !RESIDENCE_RE.test(residence))) invalid('residence must be an ISO 3166-1 alpha-2 code or null');
    return { name, type: input.type, taxId, residence };
  },
  guard(ctx, prev, next) {
    runGuards(ctx, 'entity', prev, next);
  },
  conflicts(ctx, prev, next) {
    const key = nameKey(next.name);
    if (prev && nameKey(prev.name) === key) return;
    for (const e of listEnt(ctx.hid, 'entity')) if (e.id !== prev?.id && nameKey(e.name) === key) fail('DUPLICATE_NAME', 'entity name taken');
  },
  canDelete(ctx, prev) {
    const id = prev.id;
    if (listEnt(ctx.hid, 'account').some((a) => a.entityId === id)) fail('IN_USE', 'entity has accounts');
    if (listEnt(ctx.hid, 'ownership').some((o) => o.ownerId === id || o.ownedId === id)) fail('IN_USE', 'entity has ownerships');
    checkInUse(ctx, 'entity', id, prev);
  },
});

/** "25.50" -> "25.5", "100.0" -> "100" */
function normPercent(s: string): string {
  if (!s.includes('.')) return s;
  return s.replace(/0+$/, '').replace(/\.$/, '');
}

export const ownershipDef = defineEntity({
  type: 'ownership',
  plural: 'ownerships',
  undoable: true,
  normalize(_ctx, input) {
    if (typeof input.ownerId !== 'string') invalid('ownerId must be a string');
    if (typeof input.ownedId !== 'string') invalid('ownedId must be a string');
    if (input.ownerId === input.ownedId) invalid('ownerId must differ from ownedId');
    if (typeof input.percent !== 'string' || !PCT_RE.test(input.percent)) invalid('percent must be a decimal string');
    const p = Frac.parse(input.percent);
    if (p.sign() <= 0 || p.cmp(100) > 0) invalid('percent must be > 0 and <= 100');
    const from = reqDate(input.from, 'from');
    const to = input.to === undefined || input.to === null ? null : reqDate(input.to, 'to');
    if (to !== null && to < from) invalid('to must be >= from');
    return { ownerId: input.ownerId, ownedId: input.ownedId, percent: normPercent(input.percent), from, to };
  },
  refs(ctx, next, prev) {
    if (!loadEnt(ctx.hid, 'entity', next.ownerId)) notFound('owner entity not found');
    const owned = loadEnt(ctx.hid, 'entity', next.ownedId);
    if (!owned) notFound('owned entity not found');
    if (owned.type === 'individual') invalid('an individual cannot be owned');
    // invariants live here (not in `conflicts`) so every path incl. backup restore enforces them
    const all = listEnt(ctx.hid, 'ownership').filter((o) => o.id !== prev?.id);
    all.push({ ...next, id: prev?.id ?? '__new__' });
    checkOwnershipInvariants(all);
  },
  guard(ctx, prev, next) {
    runGuards(ctx, 'ownership', prev, next);
  },
  sort: (a, b) => (a.ownedId < b.ownedId ? -1 : a.ownedId > b.ownedId ? 1 : a.from < b.from ? -1 : a.from > b.from ? 1 : 0),
  remapIds(data, map) {
    return { ...data, ownerId: map(data.ownerId), ownedId: map(data.ownedId) };
  },
});

const activeAt = (o: Obj, d: string): boolean => o.from <= d && (o.to === null || o.to >= d);

function hasCycle(edges: Obj[]): boolean {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    let l = adj.get(e.ownerId);
    if (!l) adj.set(e.ownerId, (l = []));
    l.push(e.ownedId);
  }
  const state = new Map<string, number>();
  const visit = (n: string): boolean => {
    state.set(n, 1);
    for (const m of adj.get(n) ?? []) {
      const s = state.get(m) ?? 0;
      if (s === 1) return true;
      if (s === 0 && visit(m)) return true;
    }
    state.set(n, 2);
    return false;
  };
  for (const n of adj.keys()) if ((state.get(n) ?? 0) === 0 && visit(n)) return true;
  return false;
}

/** sums and cycles only change when an edge becomes active, i.e. on `from` dates */
export function checkOwnershipInvariants(all: Obj[]): void {
  const dates = [...new Set(all.map((o) => o.from as string))].sort();
  let exceeds = false;
  for (const d of dates) {
    const active = all.filter((o) => activeAt(o, d));
    if (hasCycle(active)) fail('OWNERSHIP_CYCLE', 'ownership cycle');
    if (!exceeds) {
      const sums = new Map<string, Frac>();
      for (const o of active) {
        const s = (sums.get(o.ownedId) ?? ZERO).add(Frac.parse(o.percent));
        sums.set(o.ownedId, s);
        if (s.cmp(100) > 0) exceeds = true;
      }
    }
  }
  if (exceeds) fail('OWNERSHIP_EXCEEDS', 'ownership exceeds 100%');
}

function asOfParam(ctx: Ctx, q: URLSearchParams): string {
  const v = q.get('asOf');
  if (v === null) return today(ctx);
  if (!isValidDate(v)) invalid('asOf must be a date');
  return v;
}

/** exact direct values (base currency) of the given entities at D; PRICE_MISSING before RATE_MISSING */
export function directValues(ctx: Ctx, ids: Set<string>, d: string): Map<string, Frac> {
  const out = new Map<string, Frac>([...ids].map((id) => [id, ZERO]));
  const accounts = listEnt(ctx.hid, 'account').filter((a) => a.entityId && ids.has(a.entityId) && accountVisible(ctx, a.id));
  const assets = listEnt(ctx.hid, 'asset').filter((a) => a.entityId && ids.has(a.entityId));
  const loans = listEnt(ctx.hid, 'loan').filter((l) => l.entityId && ids.has(l.entityId));
  // market values first (PRICE_MISSING: earliest date — single date here — then symbol)
  const amounts: { entityId: string; currency: string; amount: number }[] = [];
  let missing: ApiError | null = null;
  for (const a of accounts) {
    let mv = 0;
    try {
      mv = accountExtraValue(ctx, a.id, d);
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'PRICE_MISSING') throw e;
      if (!missing || String(e.extra.symbol) < String(missing.extra.symbol)) missing = e;
      continue;
    }
    amounts.push({ entityId: a.entityId, currency: a.currency, amount: accountBalance(ctx.hid, a, d) + mv });
  }
  if (missing) throw missing;
  if (assets.length) {
    const vals = listEnt(ctx.hid, 'valuation');
    for (const a of assets) amounts.push({ entityId: a.entityId, currency: a.currency, amount: assetValueAt(a, d, vals) });
  }
  const rates = rateTable(ctx);
  const miss = new MissingRate();
  for (const x of amounts) {
    if (x.amount === 0) continue;
    const r = rates.get(x.currency, d);
    if (r === null) {
      miss.note(x.currency, d);
      continue;
    }
    out.set(x.entityId, out.get(x.entityId)!.add(new Frac(BigInt(x.amount) * r, 1000000n)));
  }
  miss.throwIf();
  for (const l of loans) out.set(l.entityId, out.get(l.entityId)!.sub(loanBalanceAt(l, d)));
  return out;
}

function networth(ctx: Ctx, root: string, d: string): Obj {
  const edges = listEnt(ctx.hid, 'ownership').filter((o) => activeAt(o, d));
  const children = new Map<string, { id: string; f: Frac }[]>();
  for (const e of edges) {
    let l = children.get(e.ownerId);
    if (!l) children.set(e.ownerId, (l = []));
    l.push({ id: e.ownedId, f: Frac.parse(e.percent).div(100) });
  }
  // effective fraction per reachable entity: sum over paths of products (graph acyclic)
  const eff = new Map<string, Frac>();
  const path = new Set<string>([root]);
  const walk = (n: string, f: Frac): void => {
    for (const c of children.get(n) ?? []) {
      if (path.has(c.id)) continue; // defensive: invariants forbid cycles
      const p = f.mul(c.f);
      eff.set(c.id, (eff.get(c.id) ?? ZERO).add(p));
      path.add(c.id);
      walk(c.id, p);
      path.delete(c.id);
    }
  };
  walk(root, new Frac(1n));
  const ids = new Set<string>([root, ...eff.keys()]);
  const direct = directValues(ctx, ids, d);
  let total = direct.get(root)!;
  const holdings = [...eff.keys()].sort().map((id) => {
    const v = eff.get(id)!.mul(direct.get(id)!);
    total = total.add(v);
    return { entityId: id, effectivePercent: eff.get(id)!.mul(100).toFixed(6), value: Number(v.roundHalfAway()) };
  });
  return { entityId: root, asOf: d, direct: Number(direct.get(root)!.roundHalfAway()), total: Number(total.roundHalfAway()), holdings };
}

export function register(): void {
  const H = '/api/households/:hid';
  restEntity('entity', 'entities');
  restEntity('ownership', 'ownerships');

  route('GET', `${H}/structure`, (r) => {
    const ctx = r.ctx;
    const d = asOfParam(ctx, r.query);
    const owns = listEnt(ctx.hid, 'ownership').filter((o) => activeAt(o, d));
    const entities = listEnt(ctx.hid, 'entity')
      .filter((e) => entityVisible(ctx, e.id))
      .sort(cmpNameId)
      .map((e) => ({
        id: e.id,
        name: e.name,
        type: e.type,
        owners: owns
          .filter((o) => o.ownedId === e.id)
          .sort((a, b) => (a.ownerId < b.ownerId ? -1 : a.ownerId > b.ownerId ? 1 : 0))
          .map((o) => ({ ownerId: o.ownerId, percent: o.percent })),
      }));
    return ok({ asOf: d, entities });
  });

  route('GET', `${H}/entities/:id/networth`, (r) => {
    const ctx = r.ctx;
    const e = loadEnt(ctx.hid, 'entity', r.params.id);
    if (!e || !entityVisible(ctx, e.id)) notFound('entity not found');
    return ok(networth(ctx, e.id, asOfParam(ctx, r.query)));
  });
}
