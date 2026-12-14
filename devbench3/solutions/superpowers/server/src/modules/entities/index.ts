/** ENTITIES.md — legal entities, ownerships (invariants), structure, look-through networth. */
import type { App } from '../../app.js';
import { ApiError, notFound, STATUS, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import { type Db, dataMigrations, metaGet, metaSet, q } from '../../db.js';
import type { Router } from '../../http/router.js';
import { accountBalance } from '../../core/balance.js';
import { isDate } from '../../core/dates.js';
import { RateBook, rateMissing } from '../../core/rates.js';
import { registerEntity, type EntityDef, type ReadCtx, type WriteCtx } from '../../core/registry.js';
import { bindCrud } from '../../core/rest.js';
import { getEntity, listEntities, listVisible } from '../../core/store.js';
import { reqIdStr, reqName } from '../../core/validate.js';
import { activeOwnerships, effectivePercents, formatPercent6 } from '../../lib/accounting.js';
import { Rational, Q } from '../../lib/rational.js';
import { accountTrades, allPrices, asOfParam, positionsValue, priceMissing, restoreItems, stripVersion } from '../invest/index.js';
import { backupSections } from '../lifecycle/backup.js';
import { assetValueOn, type Asset } from '../assets/index.js';
import { loanBalance, type Loan } from '../loans/index.js';

/** Extra checks run before deleting an `entity` (Task 6 pushes checks for documents/events/bills). Throw ApiError to refuse. */
export const entityDeleteChecks: ((c: WriteCtx, entityId: string) => void)[] = [];

export const ENTITY_TYPES = ['individual', 'trust', 'llc', 'partnership', 'foundation', 'other'];

export interface LegalEntity {
  id: string;
  name: string;
  type: string;
  taxId: string | null;
  /** CHANGE.md §1: ISO 3166-1 alpha-2 tax residence or null. */
  residence: string | null;
  version: number;
}

export interface Ownership {
  id: string;
  ownerId: string;
  ownedId: string;
  percent: string;
  from: string;
  to: string | null;
  version: number;
}

function optTaxId(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.length > 30) throw validation('taxId must be a string of at most 30 characters or null');
  return v;
}

const RESIDENCE_RE = /^[A-Z]{2}$/;

function optResidence(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || !RESIDENCE_RE.test(v)) throw validation('residence must be an ISO 3166-1 alpha-2 code (two capital letters) or null');
  return v;
}

export const entityDef: EntityDef<LegalEntity> = {
  type: 'entity',
  syncable: true,
  mergeFields: ['name', 'type', 'taxId', 'residence'],
  // CHANGE.md §6: migrateResidence sets it without rewriting history
  addedFields: ['residence'],
  immutable: ['type'],
  normalizeCreate(_c, d) {
    const name = reqName(d.name, 'name');
    if (!ENTITY_TYPES.includes(d.type)) throw validation(`type must be one of ${ENTITY_TYPES.join(', ')}`);
    return { name, type: d.type, taxId: optTaxId(d.taxId), residence: optResidence(d.residence) } as LegalEntity;
  },
  normalizeUpdate(_c, cur, p) {
    return {
      name: 'name' in p ? reqName(p.name, 'name') : cur.name,
      type: cur.type,
      taxId: 'taxId' in p ? optTaxId(p.taxId) : cur.taxId,
      residence: 'residence' in p ? optResidence(p.residence) : (cur.residence ?? null),
    } as LegalEntity;
  },
  toRest(_c, obj) {
    return { ...obj, residence: obj.residence ?? null };
  },
  checkUnique(c, obj, selfId) {
    const n = obj.name.trim().toLowerCase();
    for (const e of listEntities(c.db, c.hid, 'entity')) {
      if (e.id !== selfId && String(e.name).trim().toLowerCase() === n) throw new ApiError('DUPLICATE_NAME', 'entity name taken');
    }
  },
  checkDelete(c, cur) {
    const inUse = (m: string) => new ApiError('IN_USE', m);
    for (const a of listEntities(c.db, c.hid, 'account')) if (a.entityId === cur.id) throw inUse('entity has accounts');
    for (const a of listEntities(c.db, c.hid, 'asset')) if (a.entityId === cur.id) throw inUse('entity has assets');
    for (const o of listEntities(c.db, c.hid, 'ownership')) if (o.ownerId === cur.id || o.ownedId === cur.id) throw inUse('entity has ownerships');
    for (const l of listEntities(c.db, c.hid, 'loan')) if (l.entityId === cur.id) throw inUse('entity has loans');
    for (const chk of entityDeleteChecks) chk(c, cur.id);
  },
};

const PCT_RE = /^\d{1,3}(\.\d{1,4})?$/;

/** Validates a percent string (0 < p ≤ 100) and strips trailing zeros after the point. */
export function normPercent(v: unknown, field = 'percent'): string {
  if (typeof v !== 'string' || !PCT_RE.test(v)) throw validation(`${field} must match ^\\d{1,3}(\\.\\d{1,4})?$`);
  const q = Q(v);
  if (q.sign() <= 0 || q.gt(100)) throw validation(`${field} must be > 0 and ≤ 100`);
  if (!v.includes('.')) return v;
  const s = v.replace(/0+$/, '');
  return s.endsWith('.') ? s.slice(0, -1) : s;
}

/** 1e-4 units of a percent string (exact). */
function pctUnits(p: string): bigint {
  const [i, f = ''] = p.split('.');
  return BigInt(i) * 10000n + BigInt(f.padEnd(4, '0'));
}

function normOwnership(c: WriteCtx, d: Record<string, any>): Omit<Ownership, 'id' | 'version'> {
  const ownerId = reqIdStr(d.ownerId, 'ownerId');
  const ownedId = reqIdStr(d.ownedId, 'ownedId');
  const percent = normPercent(d.percent);
  if (!isDate(d.from)) throw validation('from must be YYYY-MM-DD');
  let to: string | null = null;
  if (d.to !== undefined && d.to !== null) {
    if (!isDate(d.to)) throw validation('to must be YYYY-MM-DD or null');
    to = d.to;
  }
  if (to !== null && to < d.from) throw validation('to must be ≥ from');
  if (ownerId === ownedId) throw validation('ownerId must differ from ownedId');
  if (!getEntity(c.db, c.hid, 'entity', ownerId)) throw notFound('owner entity not found');
  const owned = getEntity(c.db, c.hid, 'entity', ownedId);
  if (!owned) throw notFound('owned entity not found');
  if (owned.type === 'individual') throw validation('an individual cannot be owned');
  return { ownerId, ownedId, percent, from: d.from, to };
}

function hasCycle(edges: Ownership[]): boolean {
  const adj = new Map<string, string[]>();
  for (const e of edges) adj.set(e.ownerId, [...(adj.get(e.ownerId) ?? []), e.ownedId]);
  const state = new Map<string, number>(); // 1 visiting, 2 done
  const dfs = (n: string): boolean => {
    const s = state.get(n);
    if (s === 1) return true;
    if (s === 2) return false;
    state.set(n, 1);
    for (const m of adj.get(n) ?? []) if (dfs(m)) return true;
    state.set(n, 2);
    return false;
  };
  for (const n of adj.keys()) if (dfs(n)) return true;
  return false;
}

/** OWNERSHIP_CYCLE / OWNERSHIP_EXCEEDS over the full set of ownership rows. */
export function checkOwnershipInvariants(all: Ownership[]): void {
  const dates = [...new Set(all.map((e) => e.from))].sort();
  for (const d of dates) if (hasCycle(activeOwnerships(all, d))) throw new ApiError('OWNERSHIP_CYCLE', `ownership cycle on ${d}`, { date: d });
  for (const d of dates) {
    const sums = new Map<string, bigint>();
    for (const e of activeOwnerships(all, d)) sums.set(e.ownedId, (sums.get(e.ownedId) ?? 0n) + pctUnits(e.percent));
    for (const [owned, s] of sums) if (s > 1000000n) throw new ApiError('OWNERSHIP_EXCEEDS', `ownership of ${owned} exceeds 100% on ${d}`, { entityId: owned, date: d });
  }
}

export const ownershipDef: EntityDef<Ownership> = {
  type: 'ownership',
  syncable: true,
  mergeFields: ['ownerId', 'ownedId', 'percent', 'from', 'to'],
  normalizeCreate(c, d) {
    return normOwnership(c, d) as Ownership;
  },
  normalizeUpdate(c, cur, p) {
    const merged: Record<string, any> = { ...cur };
    for (const [k, v] of Object.entries(p)) if (k in merged) merged[k] = v;
    return normOwnership(c, merged) as Ownership;
  },
  checkUnique(c, obj) {
    const all = (listEntities(c.db, c.hid, 'ownership') as Ownership[]).filter((o) => o.id !== obj.id);
    all.push(obj);
    checkOwnershipInvariants(all);
  },
  keys(o) {
    return { k_acc: o.ownerId, k_acc2: o.ownedId, k_date: o.from };
  },
};

// ---------------- look-through value

/**
 * Exact direct values (base currency, Rational) of the given entities on D.
 * Throws PRICE_MISSING (alphabetically first symbol) before RATE_MISSING (alphabetically first currency).
 */
export function directValues(c: ReadCtx, ids: Set<string>, D: string): Map<string, Rational> {
  const out = new Map<string, Rational>();
  for (const id of ids) out.set(id, Q(0));
  const book = new RateBook(c.db, c.hid, c.hh.base_currency);
  const prices = allPrices(c.db, c.hid);
  let missingSym: string | null = null;
  let missingCur: string | null = null;
  const add = (id: string, amount: number, currency: string) => {
    if (amount === 0) return;
    const r = book.rate(currency, D);
    if (r === null) {
      if (missingCur === null || currency < missingCur) missingCur = currency;
      return;
    }
    out.set(id, out.get(id)!.add(Q(amount).mul(r).div(1000000)));
  };
  for (const a of listVisible(c, 'account')) {
    if (!a.entityId || !ids.has(a.entityId)) continue;
    const pv = positionsValue(accountTrades(c.db, c.hid, a.id), prices, D);
    if (pv.missing !== null && (missingSym === null || pv.missing < missingSym)) missingSym = pv.missing;
    add(a.entityId, accountBalance(c, a, D) + pv.value, a.currency);
  }
  for (const a of listEntities(c.db, c.hid, 'asset') as Asset[]) {
    if (!a.entityId || !ids.has(a.entityId)) continue;
    add(a.entityId, assetValueOn(c, a, D), a.currency);
  }
  for (const l of listEntities(c.db, c.hid, 'loan') as Loan[]) {
    if (!l.entityId || !ids.has(l.entityId)) continue;
    out.set(l.entityId, out.get(l.entityId)!.sub(loanBalance(l, D)));
  }
  if (missingSym !== null) throw priceMissing(missingSym, D);
  if (missingCur !== null) throw rateMissing(missingCur, D);
  return out;
}

const cmpStr = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** ENTITIES.md §3 access: restricted entity list of the reader (null = all). */
export function allowedEntities(c: ReadCtx): Set<string> | null {
  if (!c.member || c.member.role === 'owner' || !c.member.entities) return null;
  try {
    const v = JSON.parse(c.member.entities);
    return Array.isArray(v) ? new Set(v.map(String)) : null;
  } catch {
    return null;
  }
}

/**
 * CHANGE.md §6: give pre-existing entities `residence` — "RU"/"FR" from their books' framework, else null. Touches only
 * `ent.data` of live entity rows lacking the key (no version/seq/history/audit change); guarded by meta `mig_residence`.
 */
export function migrateResidence(db: Db): void {
  if (metaGet(db, 'mig_residence') === '1') return;
  // fo_books comes from the accounting schema hook (run before data migrations); checked anyway so the migration
  // stays safe if that module is not loaded (then every entity gets null).
  const hasBooks = !!q(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fo_books'").get();
  const fw = hasBooks ? q(db, 'SELECT framework FROM fo_books WHERE hid = ? AND entity_id = ?') : null;
  const upd = q(db, 'UPDATE ent SET data = ? WHERE ord = ?');
  const rows = q(db, "SELECT ord, hid, id, data FROM ent WHERE type = 'entity' AND deleted = 0 AND data IS NOT NULL").all() as Array<{
    ord: number;
    hid: string;
    id: string;
    data: string;
  }>;
  for (const r of rows) {
    const o = JSON.parse(r.data);
    if ('residence' in o) continue;
    const b = fw?.get(r.hid, r.id) as { framework: string } | undefined;
    o.residence = b?.framework === 'ru' ? 'RU' : b?.framework === 'fr' ? 'FR' : null;
    upd.run(JSON.stringify(o), r.ord);
  }
  metaSet(db, 'mig_residence', '1');
}

export function initEntities(): void {
  if (!dataMigrations.includes(migrateResidence)) dataMigrations.push(migrateResidence);
  STATUS.OWNERSHIP_EXCEEDS = 409;
  STATUS.OWNERSHIP_CYCLE = 409;
  registerEntity(entityDef);
  registerEntity(ownershipDef);
  backupSections.push({
    name: 'entities',
    order: 1,
    dump: (c) => listEntities(c.db, c.hid, 'entity').map(stripVersion),
    restore: (c, items, idMap) => restoreItems(c, 'entity', items, idMap, []),
  });
  backupSections.push({
    name: 'ownerships',
    order: 2,
    dump: (c) => listEntities(c.db, c.hid, 'ownership').map(stripVersion),
    restore: (c, items, idMap) => restoreItems(c, 'ownership', items, idMap, ['ownerId', 'ownedId']),
  });
}

export function registerEntities(r: Router, _app: App): void {
  const H = '/api/households/:hid';
  bindCrud(r, { type: 'entity', path: `${H}/entities` });
  r.get(`${H}/ownerships`, (ctx: Ctx) => {
    const c = ctx.rc();
    const list = listEntities(c.db, c.hid, 'ownership') as Ownership[];
    return list
      .map((o, i) => ({ o, i }))
      .sort((a, b) => cmpStr(a.o.ownedId, b.o.ownedId) || cmpStr(a.o.from, b.o.from) || a.i - b.i)
      .map((x) => x.o);
  });
  bindCrud(r, { type: 'ownership', path: `${H}/ownerships`, list: false });

  r.get(`${H}/structure`, (ctx: Ctx) => {
    const c = ctx.rc();
    const asOf = asOfParam(c, ctx.query.asOf);
    const allowed = allowedEntities(c);
    const ents = (listEntities(c.db, c.hid, 'entity') as LegalEntity[]).filter((e) => !allowed || allowed.has(e.id));
    const active = activeOwnerships(listEntities(c.db, c.hid, 'ownership') as Ownership[], asOf);
    ents.sort((a, b) => cmpStr(a.name.toLowerCase(), b.name.toLowerCase()) || cmpStr(a.id, b.id));
    return {
      asOf,
      entities: ents.map((e) => ({
        id: e.id,
        name: e.name,
        type: e.type,
        owners: active
          .filter((o) => o.ownedId === e.id)
          .sort((a, b) => cmpStr(a.ownerId, b.ownerId))
          .map((o) => ({ ownerId: o.ownerId, percent: o.percent })),
      })),
    };
  });

  r.get(`${H}/entities/:id/networth`, (ctx: Ctx) => {
    const c = ctx.rc();
    const asOf = asOfParam(c, ctx.query.asOf);
    const e = getEntity(c.db, c.hid, 'entity', ctx.params.id);
    const allowed = allowedEntities(c);
    if (!e || (allowed && !allowed.has(e.id))) throw notFound('entity not found');
    const active = activeOwnerships(listEntities(c.db, c.hid, 'ownership') as Ownership[], asOf);
    const eff = effectivePercents(e.id, active);
    const ids = new Set<string>([e.id, ...eff.keys()]);
    const direct = directValues(c, ids, asOf);
    let total = direct.get(e.id)!;
    const holdings = [...eff.keys()].sort(cmpStr).map((oid) => {
      const p = eff.get(oid)!;
      const v = new Rational(p.n, p.d).mul(direct.get(oid)!).div(100);
      total = total.add(v);
      return { entityId: oid, effectivePercent: formatPercent6(p), value: Number(v.roundHalfAwayFromZero()) };
    });
    return {
      entityId: e.id,
      asOf,
      direct: Number(direct.get(e.id)!.roundHalfAwayFromZero()),
      total: Number(total.roundHalfAwayFromZero()),
      holdings,
    };
  });
}
