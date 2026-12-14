// ENTITIES.md — legal entities, ownership structure, look-through networth.
import { route } from '../core/http.js';
import { all, get, registerMigration, run } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { addDays, isDate } from '../core/dates.js';
import { Rat } from '../core/money.js';
import { accountVisible, type Ctx } from '../core/ctx.js';
import { nameKey } from '../core/util.js';
import { getLive, listLive } from '../store/store.js';
import { defineEntity } from '../domain/registry.js';
import { getVisible } from '../domain/ops.js';
import { balancesAsOf } from '../domain/core.js';
import { Missing, MissingPrice, RateTable } from '../domain/rates.js';
import { crud } from './crud.js';
import { hctx, todayOf } from './households.js';
import { entityRefCheckers } from './hooks.js';
import { marketValueOn, PriceTable } from './invest.js';
import { assetValueOn } from './assets.js';
import { loanBalanceOn } from './loans.js';

const TYPES = ['individual', 'trust', 'llc', 'partnership', 'foundation', 'other'];
const PCT_RE = /^\d{1,3}(\.\d{1,4})?$/;
const RESIDENCE_RE = /^[A-Z]{2}$/;

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** documents are owned by another module; best effort if its table has an entity_id column (else use entityRefCheckers) */
function documentRefs(hid: string, entityId: string): boolean {
  if (!get("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'documents'")) return false;
  try {
    return !!get('SELECT 1 FROM documents WHERE hid = ? AND entity_id = ? LIMIT 1', hid, entityId);
  } catch {
    return false;
  }
}

// ---------------- entity ----------------
defineEntity({
  type: 'entity',
  syncable: true,
  fields: ['name', 'type', 'taxId', 'residence'],
  immutable: ['type'],
  normalize(_ctx, o, before) {
    if (typeof o.name !== 'string') validation('name must be a string');
    const name = o.name.trim();
    if (name.length < 1 || name.length > 50) validation('name must be 1-50 characters');
    if (!TYPES.includes(o.type)) validation('type invalid');
    const taxId = o.taxId ?? null;
    if (taxId !== null && (typeof taxId !== 'string' || taxId.length > 30)) validation('taxId must be a string up to 30');
    // CHANGE.md §1: ISO 3166-1 alpha-2 (two uppercase Latin letters) or null; omitted → keep (undo of old images)
    const residence = o.residence === undefined ? (before?.residence ?? null) : o.residence;
    if (residence !== null && (typeof residence !== 'string' || !RESIDENCE_RE.test(residence))) validation('residence must be an ISO 3166-1 alpha-2 code or null');
    return { name, type: o.type, taxId, residence };
  },
  validate(ctx, e, _before, id) {
    const key = nameKey(e.name);
    for (const x of listLive(ctx.hid, 'entity')) if (x.id !== id && nameKey(x.name) === key) fail('DUPLICATE_NAME', 'entity name taken');
  },
  checkDelete(ctx, e) {
    const id = e.id;
    const used =
      listLive(ctx.hid, 'account').some((a) => a.entityId === id) ||
      listLive(ctx.hid, 'asset').some((a) => a.entityId === id) ||
      listLive(ctx.hid, 'ownership').some((o) => o.ownerId === id || o.ownedId === id) ||
      listLive(ctx.hid, 'loan').some((l) => l.entityId === id) ||
      listLive(ctx.hid, 'event').some((v) => v.entityId === id) ||
      listLive(ctx.hid, 'bill').some((b) => b.entityId === id) ||
      documentRefs(ctx.hid, id) ||
      entityRefCheckers.some((f) => f(ctx, id));
    if (used) fail('IN_USE', 'entity is in use');
  },
});

// CHANGE.md §6: entities of the previous version get residence from their books; in place, without touching
// version, seq, the change journal or the audit chain.
registerMigration('entity-residence', () => {
  if (!get("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'acc_books'")) return;
  const fw = new Map<string, string>();
  for (const b of all<{ hid: string; entity_id: string; framework: string }>('SELECT hid, entity_id, framework FROM acc_books')) {
    fw.set(`${b.hid}|${b.entity_id}`, b.framework);
  }
  for (const r of all<{ hid: string; id: string; data: string }>("SELECT hid, id, data FROM ents WHERE type = 'entity'")) {
    const d = JSON.parse(r.data);
    if (d === null || typeof d !== 'object' || 'residence' in d) continue;
    const f = fw.get(`${r.hid}|${r.id}`);
    const residence = f === 'ru' ? 'RU' : f === 'fr' ? 'FR' : null;
    const { id, version, ...rest } = d;
    const next: any = { ...rest, residence };
    if (id !== undefined) next.id = id;
    if (version !== undefined) next.version = version;
    run("UPDATE ents SET data = ? WHERE hid = ? AND type = 'entity' AND id = ?", JSON.stringify(next), r.hid, r.id);
  }
});

route('GET', '/api/households/:hid/entities', (req) => {
  const ctx = hctx(req);
  return [...listLive(ctx.hid, 'entity')].sort((a, b) => cmpStr(a.name.toLowerCase(), b.name.toLowerCase()) || cmpStr(a.id, b.id));
});
crud('/api/households/:hid/entities', 'entity');

// ---------------- ownership ----------------
export function normPercent(p: unknown): string {
  if (typeof p !== 'string' || !PCT_RE.test(p)) validation('percent invalid');
  const r = Rat.parse(p);
  if (r.sign() <= 0 || r.cmp(100) > 0) validation('percent must be in (0, 100]');
  let s = p.includes('.') ? p.replace(/0+$/, '').replace(/\.$/, '') : p;
  s = s.replace(/^0+(?=\d)/, '');
  return s;
}

const activeOn = (o: any, d: string) => o.from <= d && (o.to === null || d <= o.to);

function checkInvariants(all: any[], cand: any): void {
  // critical dates inside the candidate's interval: its start and every start / end+1 of other edges
  const pts = new Set<string>([cand.from]);
  const inCand = (d: string) => d >= cand.from && (cand.to === null || d <= cand.to);
  for (const o of all) {
    if (inCand(o.from)) pts.add(o.from);
    if (o.to !== null) {
      const n = addDays(o.to, 1);
      if (inCand(n)) pts.add(n);
    }
  }
  const dates = [...pts].sort();
  // cycle: on any date, path ownedId → … → ownerId
  for (const d of dates) {
    const adj = new Map<string, string[]>();
    for (const o of all) {
      if (!activeOn(o, d)) continue;
      let l = adj.get(o.ownerId);
      if (!l) adj.set(o.ownerId, (l = []));
      l.push(o.ownedId);
    }
    const seen = new Set<string>();
    const stack = [cand.ownedId];
    while (stack.length) {
      const x = stack.pop()!;
      if (x === cand.ownerId) fail('OWNERSHIP_CYCLE', 'ownership cycle');
      if (seen.has(x)) continue;
      seen.add(x);
      for (const y of adj.get(x) ?? []) stack.push(y);
    }
  }
  for (const d of dates) {
    let sum = new Rat(0n);
    for (const o of all) if (o.ownedId === cand.ownedId && activeOn(o, d)) sum = sum.add(Rat.parse(o.percent));
    if (sum.cmp(100) > 0) fail('OWNERSHIP_EXCEEDS', 'ownership exceeds 100%');
  }
}

defineEntity({
  type: 'ownership',
  syncable: true,
  fields: ['ownerId', 'ownedId', 'percent', 'from', 'to'],
  normalize(_ctx, o) {
    if (typeof o.ownerId !== 'string' || !o.ownerId) validation('ownerId required');
    if (typeof o.ownedId !== 'string' || !o.ownedId) validation('ownedId required');
    if (o.ownerId === o.ownedId) validation('ownerId must differ from ownedId');
    const percent = normPercent(o.percent);
    if (!isDate(o.from)) validation('from must be a date');
    const to = o.to ?? null;
    if (to !== null && (!isDate(to) || to < o.from)) validation('to must be a date >= from');
    return { ownerId: o.ownerId, ownedId: o.ownedId, percent, from: o.from, to };
  },
  validate(ctx, o, _before, id) {
    const owner = getLive(ctx.hid, 'entity', o.ownerId);
    const owned = getLive(ctx.hid, 'entity', o.ownedId);
    if (!owner || !owned) fail('NOT_FOUND', 'entity not found');
    if (owned.type === 'individual') validation('individual cannot be owned');
    const all = listLive(ctx.hid, 'ownership').filter((x) => x.id !== id);
    all.push({ ...o, id });
    checkInvariants(all, o);
  },
});

route('GET', '/api/households/:hid/ownerships', (req) => {
  const ctx = hctx(req);
  return [...listLive(ctx.hid, 'ownership')].sort((a, b) => cmpStr(a.ownedId, b.ownedId) || cmpStr(a.from, b.from));
});
crud('/api/households/:hid/ownerships', 'ownership');

// ---------------- structure ----------------
function asOfParam(ctx: Ctx, req: any): string {
  const q = req.query.get('asOf');
  if (q !== null && !isDate(q)) validation('asOf must be a date');
  return q ?? todayOf(ctx);
}

route('GET', '/api/households/:hid/structure', (req) => {
  const ctx = hctx(req);
  const asOf = asOfParam(ctx, req);
  const owns = listLive(ctx.hid, 'ownership').filter((o) => activeOn(o, asOf));
  const entities = [...listLive(ctx.hid, 'entity')]
    .sort((a, b) => cmpStr(a.name.toLowerCase(), b.name.toLowerCase()) || cmpStr(a.id, b.id))
    .map((e) => ({
      id: e.id,
      name: e.name,
      type: e.type,
      owners: owns
        .filter((o) => o.ownedId === e.id)
        .sort((a, b) => cmpStr(a.ownerId, b.ownerId))
        .map((o) => ({ ownerId: o.ownerId, percent: o.percent })),
    }));
  return { asOf, entities };
});

// ---------------- look-through networth ----------------
/** exact direct values (base currency) of the given entities on date d; throws PRICE_MISSING / RATE_MISSING */
export function directValues(ctx: Ctx, ids: string[], d: string): Map<string, Rat> {
  const want = new Set(ids);
  const out = new Map<string, Rat>(ids.map((id) => [id, new Rat(0n)]));
  const accounts = listLive(ctx.hid, 'account').filter((a) => a.entityId && want.has(a.entityId) && accountVisible(ctx, a.id));
  const bal = balancesAsOf(ctx.hid, d);
  const prices = PriceTable.load(ctx.hid);
  const rates = RateTable.load(ctx.hid, ctx.h.base);
  const mp = new MissingPrice();
  const nat = new Map<string, number>();
  for (const a of accounts) nat.set(a.id, a.openingBalance + (bal.get(a.id) ?? 0) + marketValueOn(ctx.hid, a.id, d, prices, mp));
  mp.throwIf();
  const missing = new Missing();
  const add = (e: string, v: Rat) => out.set(e, out.get(e)!.add(v));
  for (const a of accounts) {
    const v = nat.get(a.id)!;
    if (v === 0) continue;
    const r = rates.get(a.currency, d);
    if (r === null) {
      missing.add(a.currency, d);
      continue;
    }
    add(a.entityId, new Rat(BigInt(v) * BigInt(r), 1_000_000n));
  }
  const vals = listLive(ctx.hid, 'valuation');
  for (const a of listLive(ctx.hid, 'asset')) {
    if (!a.entityId || !want.has(a.entityId)) continue;
    const v = assetValueOn(a, vals, d);
    if (v === 0) continue;
    const r = rates.get(a.currency, d);
    if (r === null) {
      missing.add(a.currency, d);
      continue;
    }
    add(a.entityId, new Rat(BigInt(v) * BigInt(r), 1_000_000n));
  }
  missing.throwIf();
  for (const l of listLive(ctx.hid, 'loan')) {
    if (!l.entityId || !want.has(l.entityId)) continue;
    add(l.entityId, new Rat(BigInt(-loanBalanceOn(l, d))));
  }
  return out;
}

/** effective (fractional, 0..1 per unit) holdings of e on d over all paths */
function effectiveHoldings(ctx: Ctx, e: string, d: string): Map<string, Rat> {
  const adj = new Map<string, Array<{ to: string; p: Rat }>>();
  for (const o of listLive(ctx.hid, 'ownership')) {
    if (!activeOn(o, d)) continue;
    let l = adj.get(o.ownerId);
    if (!l) adj.set(o.ownerId, (l = []));
    l.push({ to: o.ownedId, p: Rat.parse(o.percent).div(100) });
  }
  const out = new Map<string, Rat>();
  const walk = (x: string, f: Rat, depth: number) => {
    if (depth > 1000) throw new ApiError('OWNERSHIP_CYCLE', 'ownership cycle');
    for (const { to, p } of adj.get(x) ?? []) {
      const g = f.mul(p);
      out.set(to, (out.get(to) ?? new Rat(0n)).add(g));
      walk(to, g, depth + 1);
    }
  };
  walk(e, new Rat(1n), 0);
  out.delete(e);
  return out;
}

route('GET', '/api/households/:hid/entities/:id/networth', (req) => {
  const ctx = hctx(req);
  const asOf = asOfParam(ctx, req);
  const e = getVisible(ctx, 'entity', req.params.id);
  const hold = effectiveHoldings(ctx, e.id, asOf);
  const ids = [...hold.keys()].sort();
  const direct = directValues(ctx, [e.id, ...ids], asOf);
  let total = direct.get(e.id)!;
  const holdings = ids.map((id) => {
    const f = hold.get(id)!;
    const v = f.mul(direct.get(id)!);
    total = total.add(v);
    return { entityId: id, effectivePercent: f.mul(100).toFixed(6), value: Number(v.roundHalfAway()) };
  });
  return {
    entityId: e.id,
    asOf,
    direct: Number(direct.get(e.id)!.roundHalfAway()),
    total: Number(total.roundHalfAway()),
    holdings,
  };
});
