/**
 * CHANGE3.md №3 — lessee leases (ФСБУ 25/2018), ru books only: contract with the initial liability R(PV), schedule
 * (liability + right-of-use depreciation), liability balance short/long term, modification (п. 37) with an adjusting
 * entry, posting of recognition and schedule rows, backup part `leases`.
 * CHANGE4.md — a lease is a synchronizable budget entity `lease`: `version` / `postedThrough`, every create / modify /
 * effective post is a change (seq, changes, audit, live) mirrored into ent/hist; sync create; snapshot part; restore as
 * create changes. `fo_leases` stays the source of truth (migrated rows without `version` read as version 1).
 */
import { db, registerSchema } from '../db.js';
import { route, ok, type Req } from '../http.js';
import { ApiError, fail, invalid, notFound } from '../lib/errors.js';
import { Frac, ONE } from '../lib/frac.js';
import { addMonthsClamp, isInt, isObj, isValidDate, reqDate, UUID_RE, uuid, type Obj } from '../lib/validate.js';
import { entityVisible, requireWriter, type Ctx } from '../context.js';
import { rateTable } from '../reports.js';
import { addBackupPart, addInUse, addSnapshotPart, setSyncHandler } from '../hooks.js';
import { allEntityDefs, audit, defineEntity, rawEnt, writeEnt } from '../store.js';
import type { RateTable } from '../lib/money.js';
import {
  addBooksInUse, ccyAccounts, chartOf, insertEntry, leafSet, loadBooks, reqBooks, reqCrossRate, reqText, rootOf, roundAway, yearClosed,
  type Books, type Line,
} from './accounting.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS fo_leases (hid TEXT NOT NULL, id TEXT NOT NULL, entity_id TEXT NOT NULL, data TEXT NOT NULL, ord INTEGER NOT NULL,
  PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS fo_leases_ent ON fo_leases(hid, entity_id, ord);
CREATE TABLE IF NOT EXISTS fo_lease_posted (hid TEXT NOT NULL, lease_id TEXT NOT NULL, n INTEGER NOT NULL, entry_id TEXT,
  PRIMARY KEY (hid, lease_id, n));
CREATE TABLE IF NOT EXISTS fo_lease_base (hid TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (hid, id));
`);

const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;

interface Modification {
  date: string;
  payment: number;
  annualRate: string;
  termMonths: number;
  liability: number;
  difference: number;
  entryId: string | null;
}

interface Lease {
  id: string;
  entityId: string;
  name: string;
  assetAccount: string;
  liabilityAccount: string;
  cashAccount: string;
  currency: string;
  startDate: string;
  termMonths: number;
  payment: number;
  annualRate: string;
  initialLiability: number;
  modifications: Modification[];
  /** CHANGE4: absent on leases of the previous version (= 1) */
  version?: number;
}

interface Row {
  n: number;
  date: string;
  opening: number;
  interest: number;
  payment: number;
  principal: number;
  closing: number;
  depreciation: number;
}

// ------------------------------------------------------------------ arithmetic

/** monthly rate r = annualRate / 1200 */
const monthly = (rate: string): Frac => Frac.parse(rate).div(1200);

/** PV(P, r, m) = Σ_{i=1..m} P / (1 + r)^i, exact: P·(1 − q^−m)/r with q = 1 + r; r = 0 → P·m */
export function pv(P: number, rate: string, m: number): Frac {
  const r = monthly(rate);
  if (r.isZero()) return new Frac(BigInt(P) * BigInt(m));
  // r = a/b, q = (b + a)/b → PV = P·((b+a)^m − b^m)·b / ((b+a)^m · a)
  const a = r.n, b = r.d;
  const A = (b + a) ** BigInt(m), B = b ** BigInt(m);
  return new Frac(BigInt(P) * (A - B) * b, A * a);
}

/** R(x): half away from zero */
const R = roundAway;

/** linear depreciation of `base` over m rows: R(base·i/m) − R(base·(i−1)/m) */
const linear = (base: number, i: number, m: number): number =>
  R(new Frac(BigInt(base) * BigInt(i), BigInt(m))) - R(new Frac(BigInt(base) * BigInt(i - 1), BigInt(m)));

/** liability rows from+1..T with opening0, rate r, payment P (dates d_k from start) */
function segment(start: string, from: number, T: number, opening0: number, r: Frac, P: number): Row[] {
  const out: Row[] = [];
  let opening = opening0;
  for (let k = from + 1; k <= T; k++) {
    const interest = R(r.mul(opening));
    const payment = k === T ? opening + interest : Math.min(P, opening + interest);
    const closing = opening + interest - payment;
    out.push({ n: k, date: addMonthsClamp(start, k), opening, interest, payment, principal: payment - interest, closing, depreciation: 0 });
    opening = closing;
  }
  return out;
}

/** k(V→B, date) provider; throws RATE_MISSING */
type RateFn = (date: string) => Frac;

interface Engine {
  rows: Row[];
  rouCost: number;
  /** Σ ROU changes of all modifications (+Δb or −min(Δb, CA)) */
  assetChange: number;
}

/**
 * Schedule engine with modification replay. `rate` null → liability part only (depreciation 0, rouCost 0, no lookups).
 * Rate lookups in order: startDate (rouCost), then each modification date.
 */
function engine(l: Lease, rate: RateFn | null): Engine {
  const rouCost = rate ? R(rate(l.startDate).mul(l.initialLiability)) : 0;
  let rows = segment(l.startDate, 0, l.termMonths, l.initialLiability, monthly(l.annualRate), l.payment);
  if (rate) rows.forEach((x, i) => (x.depreciation = linear(rouCost, i + 1, l.termMonths)));
  let assetChange = 0;
  for (const mod of l.modifications) {
    const j = rows.findIndex((x) => x.date === mod.date) + 1;
    if (j < 1) throw new Error('corrupt lease modification');
    rows = rows.slice(0, j);
    const m = mod.termMonths - j;
    const next = segment(l.startDate, j, mod.termMonths, mod.liability, monthly(mod.annualRate), mod.payment);
    if (rate) {
      const ca = rouCost + assetChange - rows.reduce((s, x) => s + x.depreciation, 0);
      const ch = change(mod.difference, R(rate(mod.date).mul(Math.abs(mod.difference))), ca);
      assetChange += ch;
      const ca2 = ca + ch;
      next.forEach((x, i) => (x.depreciation = linear(ca2, i + 1, m)));
    }
    rows = rows.concat(next);
  }
  return { rows, rouCost, assetChange };
}

/** ROU change of a modification: Δ > 0 → +Δb; Δ < 0 → −min(Δb, CA); Δ = 0 → 0 */
const change = (delta: number, deltaB: number, ca: number): number => (delta > 0 ? deltaB : delta < 0 ? -Math.min(deltaB, Math.max(ca, 0)) : 0);

function rateFn(ctx: Ctx, l: Lease, books: Books): RateFn {
  if (l.currency === books.currency) return () => ONE;
  let table: RateTable | null = null;
  const cache = new Map<string, Frac>();
  return (date) => {
    let k = cache.get(date);
    if (!k) {
      table ??= rateTable(ctx);
      k = reqCrossRate(table, l.currency, books.currency, date);
      cache.set(date, k);
    }
    return k;
  };
}

// ------------------------------------------------------------------ storage

const nextOrd = (hid: string): number =>
  (db().get<{ o: number | null }>('SELECT MAX(ord) AS o FROM fo_leases WHERE hid = ?', hid)!.o ?? 0) + 1;

function leasesOf(hid: string, entityId: string): Lease[] {
  return db()
    .all<{ data: string }>('SELECT data FROM fo_leases WHERE hid = ? AND entity_id = ? ORDER BY ord', hid, entityId)
    .map((r) => JSON.parse(r.data));
}

function postedOf(hid: string, leaseId: string): Map<number, string | null> {
  return new Map(
    db()
      .all<{ n: number; entry_id: string | null }>('SELECT n, entry_id FROM fo_lease_posted WHERE hid = ? AND lease_id = ? ORDER BY n', hid, leaseId)
      .map((r) => [r.n, r.entry_id]),
  );
}

function insertLease(hid: string, l: Lease): void {
  db().run('INSERT INTO fo_leases (hid, id, entity_id, data, ord) VALUES (?, ?, ?, ?, ?)', hid, l.id, l.entityId, JSON.stringify(l), nextOrd(hid));
}

// ------------------------------------------------------------------ CHANGE4: view + change stream

const versionOf = (l: Lease): number => l.version ?? 1;

/** date of the latest posted item (recognition → startDate, row k → d_k) or null */
function postedThroughOf(hid: string, l: Lease): string | null {
  const n = db().get<{ n: number | null }>('SELECT MAX(n) AS n FROM fo_lease_posted WHERE hid = ? AND lease_id = ?', hid, l.id)!.n;
  if (n === null) return null;
  if (n === 0) return l.startDate;
  return engine(l, null).rows[n - 1]?.date ?? addMonthsClamp(l.startDate, n);
}

/** the lease as returned by GET (and stored in ent/hist/audit) */
function view(hid: string, l: Lease): Obj {
  const { version: _v, ...rest } = l;
  return { ...rest, postedThrough: postedThroughOf(hid, l), version: versionOf(l) };
}

/**
 * One lease change (CHANGE4 §1): mirror the GET view into ent/hist (seq, changes, live) and write the audit entry with
 * the true `before`. A lease of the previous version (no ent row yet) keeps its pre-change state in `fo_lease_base`
 * for snapshots.
 */
function recordChange(ctx: Ctx, before: Obj | null, l: Lease): Obj {
  if (before && !rawEnt(ctx.hid, 'lease', l.id)) {
    db().run('INSERT OR IGNORE INTO fo_lease_base (hid, id, data) VALUES (?, ?, ?)', ctx.hid, l.id, JSON.stringify(before));
  }
  const v = view(ctx.hid, l);
  const ord = db().get<{ ord: number }>('SELECT ord FROM fo_leases WHERE hid = ? AND id = ?', ctx.hid, l.id)!.ord;
  writeEnt(ctx, 'lease', l.id, v, { noAudit: true, forceVersion: true, version: versionOf(l), ord });
  audit(ctx, 'lease', l.id, before ? 'update' : 'create', before, v);
  return v;
}

const leaseIdTaken = (hid: string, id: string): boolean =>
  // per-type primary-key lookups (ent is keyed by (hid, type, id); a scan over all rows of a large household is avoided)
  ['access', ...allEntityDefs().map((d) => d.type)].some((t) => !!db().get('SELECT 1 FROM ent WHERE hid = ? AND type = ? AND id = ?', hid, t, id)) ||
  !!db().get('SELECT 1 FROM fo_leases WHERE hid = ? AND id = ?', hid, id);

// ------------------------------------------------------------------ access

/** books of a ru entity: 404 without books / invisible entity, 422 UNSUPPORTED for fr */
function ruBooks(ctx: Ctx, id: string): Books {
  const { books } = reqBooks(ctx, id);
  if (books.framework === 'fr') fail('UNSUPPORTED', 'leases are only supported for ru books');
  return books;
}

function reqLease(ctx: Ctx, id: string, lid: string): Lease {
  const r = db().get<{ data: string }>('SELECT data FROM fo_leases WHERE hid = ? AND entity_id = ? AND id = ?', ctx.hid, id, lid);
  if (!r) notFound('lease not found');
  return JSON.parse(r.data);
}

const reqRate = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || !RATE_RE.test(v)) invalid(`${name} must match ^\\d{1,2}(\\.\\d{1,4})?$`);
  return v;
};
const reqTerm = (v: unknown): number => {
  if (!isInt(v) || v < 1 || v > 600) invalid('termMonths must be an integer 1..600');
  return v;
};
const reqPayment = (v: unknown): number => {
  if (!isInt(v) || v <= 0) invalid('payment must be an integer > 0');
  return v;
};

// ------------------------------------------------------------------ contract

/** create a lease; `clientId` = id chosen by a sync client (validated after the body: VALIDATION, then ID_TAKEN) */
function createLease(ctx: Ctx, id: string, body: unknown, clientId?: string): Obj {
  requireWriter(ctx);
  const books = ruBooks(ctx, id);
  if (!isObj(body)) invalid('body must be an object');
  const name = reqText(body.name, 'name', 1, 100);
  const leaves = leafSet(chartOf(ctx.hid, books), books.framework);
  const leafUnder = (v: unknown, roots: string[], field: string): string => {
    if (typeof v !== 'string' || !leaves.has(v) || !roots.includes(rootOf('ru', v) ?? '')) invalid(`${field} must be a leaf account under ${roots.join('/')}`);
    return v;
  };
  const assetAccount = leafUnder(body.assetAccount, ['01'], 'assetAccount');
  const liabilityAccount = leafUnder(body.liabilityAccount, ['76'], 'liabilityAccount');
  const cashAccount = leafUnder(body.cashAccount, ['51', '52'], 'cashAccount');
  const ccy = ccyAccounts(ctx.hid, id);
  const currency = ccy.get(liabilityAccount) ?? books.currency;
  if ((ccy.get(cashAccount) ?? books.currency) !== currency) invalid('cashAccount currency must equal the lease currency');
  const startDate = reqDate(body.startDate, 'startDate');
  const termMonths = reqTerm(body.termMonths);
  const payment = reqPayment(body.payment);
  const annualRate = reqRate(body.annualRate, 'annualRate');
  if (clientId !== undefined) {
    if (!UUID_RE.test(clientId)) invalid('id must be a UUID');
    if (leaseIdTaken(ctx.hid, clientId)) fail('ID_TAKEN', 'id already taken');
  }
  const l: Lease = {
    id: clientId ?? uuid(), entityId: id, name, assetAccount, liabilityAccount, cashAccount, currency, startDate, termMonths, payment, annualRate,
    initialLiability: R(pv(payment, annualRate, termMonths)), modifications: [], version: 1,
  };
  insertLease(ctx.hid, l);
  return recordChange(ctx, null, l);
}

function getSchedule(ctx: Ctx, id: string, lid: string): Obj {
  const books = ruBooks(ctx, id);
  const l = reqLease(ctx, id, lid);
  const e = engine(l, rateFn(ctx, l, books));
  const posted = postedOf(ctx.hid, l.id);
  return {
    currency: l.currency, initialLiability: l.initialLiability, rouCost: e.rouCost,
    rows: e.rows.map((x) => ({ ...x, entryId: posted.get(x.n) ?? null })),
  };
}

function getLiability(ctx: Ctx, id: string, lid: string, r: Req): Obj {
  const books = ruBooks(ctx, id);
  const l = reqLease(ctx, id, lid);
  const D = r.query.get('date');
  if (D === null || !isValidDate(D)) invalid('date must be YYYY-MM-DD');
  const { rows } = engine(l, rateFn(ctx, l, books));
  let balance = D >= l.startDate ? l.initialLiability : 0;
  for (const x of rows) if (x.date <= D) balance = x.closing;
  const until = addMonthsClamp(D, 12);
  const next = rows.filter((x) => x.date > D && x.date <= until).reduce((s, x) => s + x.principal, 0);
  const shortTerm = Math.min(balance, next);
  return { currency: l.currency, balance, shortTerm, longTerm: balance - shortTerm };
}

// ------------------------------------------------------------------ lines

/** line in currency V on `account`: currency sub-account → V line with book amount; else a book-currency line */
function vLine(ccy: Map<string, string>, account: string, side: 'debit' | 'credit', book: number, amountV: number, label: string): Line {
  const l: Line = { account, debit: side === 'debit' ? book : 0, credit: side === 'credit' ? book : 0, label, partnerId: null };
  const c = ccy.get(account);
  if (c !== undefined) {
    l.currency = c;
    l.currencyAmount = amountV;
  }
  return l;
}

const plain = (account: string, side: 'debit' | 'credit', book: number, label: string): Line =>
  ({ account, debit: side === 'debit' ? book : 0, credit: side === 'credit' ? book : 0, label, partnerId: null });

function checkLeaves(hid: string, books: Books, lines: Line[]): void {
  if (lines.length === 0) return;
  const leaves = leafSet(chartOf(hid, books), books.framework);
  for (const l of lines) if (!leaves.has(l.account)) throw new ApiError('ACCOUNT_NOT_LEAF', 'account is not a leaf', { account: l.account });
}

const ymdRef = (prefix: string, date: string): string => prefix + date.replace(/-/g, '');

// ------------------------------------------------------------------ modification

function modify(ctx: Ctx, id: string, lid: string, body: unknown): Obj {
  requireWriter(ctx);
  const books = ruBooks(ctx, id);
  const l = reqLease(ctx, id, lid);
  // 1. VALIDATION
  if (!isObj(body)) invalid('body must be an object');
  const date = reqDate(body.date, 'date');
  const payment = reqPayment(body.payment);
  const annualRate = reqRate(body.annualRate, 'annualRate');
  const termMonths = reqTerm(body.termMonths);
  const liab = engine(l, null).rows;
  const n = liab.length;
  const j = liab.findIndex((x) => x.date === date) + 1;
  if (j < 1 || j >= n) invalid('date must be a payment date d_j of the schedule with 1 ≤ j < n');
  if (termMonths <= j) invalid('termMonths must be greater than the number of elapsed periods');
  // 2. LEASE_PERIODS: exactly recognition + rows 1..j posted
  const posted = postedOf(ctx.hid, l.id);
  let exact = posted.size === j + 1;
  for (let k = 0; k <= j && exact; k++) if (!posted.has(k)) exact = false;
  if (!exact) fail('LEASE_PERIODS', 'exactly the rows 1..j must be posted');
  // 3. RATE_MISSING: startDate (rouCost), prior modification dates, then date
  const rate = rateFn(ctx, l, books);
  const e = engine(l, rate);
  const k = rate(date);
  // 4. amounts and lines
  const closingJ = liab[j - 1].closing;
  const L2 = R(pv(payment, annualRate, termMonths - j));
  const delta = L2 - closingJ;
  const deltaB = R(k.mul(Math.abs(delta)));
  const ca = e.rouCost + e.assetChange - e.rows.slice(0, j).reduce((s, x) => s + x.depreciation, 0);
  const label = `Модификация аренды ${l.name}`;
  const ccy = ccyAccounts(ctx.hid, id);
  let lines: Line[] = [];
  if (deltaB > 0) {
    if (delta > 0) {
      lines = [plain(l.assetAccount, 'debit', deltaB, label), vLine(ccy, l.liabilityAccount, 'credit', deltaB, Math.abs(delta), label)];
    } else {
      const toAsset = Math.min(deltaB, Math.max(ca, 0));
      lines = [
        vLine(ccy, l.liabilityAccount, 'debit', deltaB, Math.abs(delta), label),
        plain(l.assetAccount, 'credit', toAsset, label),
        plain('91.01', 'credit', deltaB - toAsset, label),
      ];
    }
    lines = lines.filter((x) => x.debit !== 0 || x.credit !== 0);
  }
  checkLeaves(ctx.hid, books, lines);
  // 5. YEAR_CLOSED
  if (lines.length > 0 && yearClosed(books, date)) fail('YEAR_CLOSED', 'year is closed');
  // write
  let entryId: string | null = null;
  if (lines.length > 0) {
    entryId = insertEntry(ctx, { entityId: id, date, journal: 'OD', label, pieceRef: ymdRef('LM', date), lines, reversalOf: null }).id;
  }
  const before = view(ctx.hid, l);
  const next: Lease = {
    ...l, modifications: [...l.modifications, { date, payment, annualRate, termMonths, liability: L2, difference: delta, entryId }], version: versionOf(l) + 1,
  };
  updateLease(ctx.hid, next);
  return recordChange(ctx, before, next);
}

function updateLease(hid: string, l: Lease): void {
  db().run('UPDATE fo_leases SET data = ? WHERE hid = ? AND id = ?', JSON.stringify(l), hid, l.id);
}

// ------------------------------------------------------------------ posting

interface Item {
  lease: Lease;
  li: number;
  n: number;
  date: string;
}

interface Draft {
  item: Item;
  label: string;
  lines: Line[];
}

function post(ctx: Ctx, id: string, body: unknown): { entries: Obj[] } {
  requireWriter(ctx);
  const books = ruBooks(ctx, id);
  // 1. through
  if (!isObj(body)) invalid('body must be an object');
  const through = reqDate(body.through, 'through');
  // 2. items
  const leases = leasesOf(ctx.hid, id);
  const items: Item[] = [];
  const postedBy = new Map<string, Map<number, string | null>>();
  leases.forEach((lease, li) => {
    const posted = postedOf(ctx.hid, lease.id);
    postedBy.set(lease.id, posted);
    if (!posted.has(0) && lease.startDate <= through) items.push({ lease, li, n: 0, date: lease.startDate });
    for (const x of engine(lease, null).rows) if (x.date <= through && !posted.has(x.n)) items.push({ lease, li, n: x.n, date: x.date });
  });
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.li - b.li || a.n - b.n));
  // 3. rates, in posting order
  const rates = new Map<string, RateFn>();
  const engines = new Map<string, Engine>();
  const full = (lease: Lease): Engine => {
    let e = engines.get(lease.id);
    if (!e) {
      let rf = rates.get(lease.id);
      if (!rf) rates.set(lease.id, (rf = rateFn(ctx, lease, books)));
      engines.set(lease.id, (e = engine(lease, rf)));
    }
    return e;
  };
  /** k(V→B, item date); the lease engine (startDate, modification dates) is resolved first */
  const kAt = (item: Item): Frac => {
    full(item.lease);
    return rates.get(item.lease.id)!(item.date);
  };
  for (const it of items) {
    full(it.lease);
    if (it.n > 0) kAt(it);
  }
  // 4. drafts
  const ccy = ccyAccounts(ctx.hid, id);
  const drafts: Draft[] = items.map((it) => {
    const l = it.lease;
    const e = full(l);
    if (it.n === 0) {
      const label = `Признание аренды ${l.name}`;
      const lines = e.rouCost === 0 ? [] : [plain(l.assetAccount, 'debit', e.rouCost, label), vLine(ccy, l.liabilityAccount, 'credit', e.rouCost, l.initialLiability, label)];
      return { item: it, label, lines };
    }
    const row = e.rows[it.n - 1];
    const k = kAt(it);
    const label = `Аренда ${l.name} ${it.n}`;
    const lines: Line[] = [];
    const ib = R(k.mul(row.interest));
    if (ib !== 0) lines.push(plain('91.02', 'debit', ib, label), vLine(ccy, l.liabilityAccount, 'credit', ib, row.interest, label));
    const pb = R(k.mul(row.payment));
    if (pb !== 0) lines.push(vLine(ccy, l.liabilityAccount, 'debit', pb, row.payment, label), vLine(ccy, l.cashAccount, 'credit', pb, row.payment, label));
    if (row.depreciation !== 0) lines.push(plain('91.02', 'debit', row.depreciation, label), plain('02', 'credit', row.depreciation, label));
    return { item: it, label, lines };
  });
  // 5. leaves, first in order
  checkLeaves(ctx.hid, books, drafts.flatMap((d) => d.lines));
  // 6. closed years
  for (const d of drafts) if (d.lines.length > 0 && yearClosed(books, d.item.date)) fail('YEAR_CLOSED', 'year is closed');
  // 7. write (state of the affected leases before the call, for their changes)
  const before = new Map<string, Obj>();
  for (const it of items) if (!before.has(it.lease.id)) before.set(it.lease.id, view(ctx.hid, it.lease));
  const entries: Obj[] = [];
  for (const d of drafts) {
    let entryId: string | null = null;
    if (d.lines.length > 0) {
      const en = insertEntry(ctx, {
        entityId: id, date: d.item.date, journal: 'OD', label: d.label, pieceRef: ymdRef('LS', d.item.date), lines: d.lines, reversalOf: null,
      });
      entries.push(en);
      entryId = en.id;
    }
    db().run('INSERT INTO fo_lease_posted (hid, lease_id, n, entry_id) VALUES (?, ?, ?, ?)', ctx.hid, d.item.lease.id, d.item.n, entryId);
  }
  // 8. CHANGE4: one `update` change per lease that got new posted items, in lease creation order, after all entries
  for (const lease of leases) {
    const b = before.get(lease.id);
    if (!b) continue;
    const next: Lease = { ...lease, version: versionOf(lease) + 1 };
    updateLease(ctx.hid, next);
    recordChange(ctx, b, next);
  }
  return { entries };
}

// ------------------------------------------------------------------ hooks: IN_USE + backup

const hasLeases = (hid: string, entityId: string): boolean => !!db().get('SELECT 1 FROM fo_leases WHERE hid = ? AND entity_id = ? LIMIT 1', hid, entityId);

addInUse('entity', (ctx, id) => hasLeases(ctx.hid, id));
addBooksInUse(hasLeases);

function entryMapper(ctx: Ctx): (id: unknown) => string | null {
  const m = ctx.scratch.get('entryIdMap') as Map<string, string> | undefined;
  return (id) => (typeof id === 'string' ? m?.get(id) ?? null : null);
}

const isDateStr = (v: unknown): v is string => isValidDate(v);

addBackupPart({
  key: 'leases',
  export(ctx) {
    return db()
      .all<{ id: string; data: string }>('SELECT id, data FROM fo_leases WHERE hid = ? ORDER BY ord', ctx.hid)
      .map((r) => {
        const l: Lease = JSON.parse(r.data);
        const posted = [...postedOf(ctx.hid, r.id).entries()].map(([n, entryId]) => ({ n, entryId }));
        return { ...view(ctx.hid, l), posted };
      });
  },
  import(ctx, data, map) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) invalid('leases must be an array');
    const entry = entryMapper(ctx);
    for (const x of data) {
      if (
        !isObj(x) || typeof x.assetAccount !== 'string' || typeof x.liabilityAccount !== 'string' || typeof x.cashAccount !== 'string' ||
        typeof x.currency !== 'string' || !isDateStr(x.startDate) || !isInt(x.termMonths) || x.termMonths < 1 || x.termMonths > 600 ||
        !isInt(x.payment) || x.payment <= 0 || typeof x.annualRate !== 'string' || !RATE_RE.test(x.annualRate) ||
        !isInt(x.initialLiability) || !Array.isArray(x.modifications)
      ) invalid('invalid lease');
      const name = reqText(x.name, 'name', 1, 100);
      const entityId = map(x.entityId);
      if (!entityId) invalid('lease entity not found');
      if (!loadBooks(ctx.hid, entityId)) invalid('lease entity has no books');
      const modifications: Modification[] = x.modifications.map((m: unknown) => {
        if (
          !isObj(m) || !isDateStr(m.date) || !isInt(m.payment) || m.payment <= 0 || typeof m.annualRate !== 'string' || !RATE_RE.test(m.annualRate) ||
          !isInt(m.termMonths) || m.termMonths < 1 || m.termMonths > 600 || !isInt(m.liability) || !isInt(m.difference)
        ) invalid('invalid lease modification');
        return {
          date: m.date, payment: m.payment, annualRate: m.annualRate, termMonths: m.termMonths, liability: m.liability, difference: m.difference,
          entryId: entry(m.entryId),
        };
      });
      const l: Lease = {
        id: uuid(), entityId, name, assetAccount: x.assetAccount, liabilityAccount: x.liabilityAccount, cashAccount: x.cashAccount,
        currency: x.currency, startDate: x.startDate, termMonths: x.termMonths, payment: x.payment, annualRate: x.annualRate,
        initialLiability: x.initialLiability, modifications, version: 1,
      };
      insertLease(ctx.hid, l);
      for (const p of Array.isArray(x.posted) ? x.posted : []) {
        if (!isObj(p) || !isInt(p.n) || p.n < 0) invalid('invalid lease posted row');
        db().run('INSERT OR IGNORE INTO fo_lease_posted (hid, lease_id, n, entry_id) VALUES (?, ?, ?, ?)', ctx.hid, l.id, p.n, entry(p.entryId));
      }
      // CHANGE4 §4: each restored lease is one `create` change (version 1, postedThrough from the restored marks)
      recordChange(ctx, null, l);
    }
  },
});

// ------------------------------------------------------------------ CHANGE4: entity `lease`, sync, snapshot

/**
 * Change-stream entity only: no generic REST routes, not in the generic backup (`leases` part above), not undoable.
 * Writes go exclusively through recordChange; `normalize` is never reached by the generic paths.
 */
defineEntity({
  type: 'lease',
  plural: 'leases',
  normalize() {
    invalid('lease cannot be written through the generic entity API');
  },
  visible: (ctx, d) => typeof d.entityId === 'string' && entityVisible(ctx, d.entityId),
  undoable: false,
  backup: false,
});

function loadLease(hid: string, id: string): Lease | null {
  const r = db().get<{ data: string }>('SELECT data FROM fo_leases WHERE hid = ? AND id = ?', hid, id);
  return r ? JSON.parse(r.data) : null;
}

/** current lease (as GET) visible to ctx, or null */
function currentLease(ctx: Ctx, id: unknown): Obj | null {
  if (typeof id !== 'string') return null;
  const l = loadLease(ctx.hid, id);
  if (!l || !entityVisible(ctx, l.entityId)) return null;
  return view(ctx.hid, l);
}

setSyncHandler('lease', {
  apply(ctx, op) {
    if (op.action === 'create') {
      requireWriter(ctx);
      const data = op.data;
      if (!isObj(data)) invalid('data must be an object');
      if (typeof data.entityId !== 'string' || !data.entityId) notFound('entity not found');
      return { status: 'applied', entity: createLease(ctx, data.entityId, data, op.id as string) };
    }
    if (op.action === 'update' || op.action === 'delete') invalid(`lease cannot be ${op.action}d through sync`);
    invalid('action must be create, update or delete');
  },
  current: currentLease,
});

/** leases as of seq N (CHANGE4 §1): latest hist row ≤ N; migrated leases → pre-change base / current state; later ones absent */
addSnapshotPart('leases', (ctx, n) => {
  if (n === 0) return []; // AUDIT.md §2: seq 0 is the empty state
  const d = db();
  const out: Obj[] = [];
  for (const r of d.all<{ id: string; entity_id: string; data: string }>('SELECT id, entity_id, data FROM fo_leases WHERE hid = ? ORDER BY ord', ctx.hid)) {
    if (!entityVisible(ctx, r.entity_id)) continue;
    const h = d.get<{ data: string | null }>("SELECT data FROM hist WHERE hid = ? AND type = 'lease' AND id = ? AND seq <= ? ORDER BY seq DESC LIMIT 1", ctx.hid, r.id, n);
    if (h) {
      if (h.data) out.push(JSON.parse(h.data));
      continue;
    }
    const base = d.get<{ data: string }>('SELECT data FROM fo_lease_base WHERE hid = ? AND id = ?', ctx.hid, r.id);
    if (base) {
      out.push(JSON.parse(base.data));
      continue;
    }
    if (!d.get("SELECT 1 FROM hist WHERE hid = ? AND type = 'lease' AND id = ? LIMIT 1", ctx.hid, r.id)) out.push(view(ctx.hid, JSON.parse(r.data)));
  }
  return out;
});

// ------------------------------------------------------------------ routes

export function register(): void {
  const E = '/api/households/:hid/entities/:id';
  route('POST', `${E}/leases`, (r) => ok(createLease(r.ctx, r.params.id, r.body), 201));
  route('GET', `${E}/leases`, (r) => {
    ruBooks(r.ctx, r.params.id);
    return ok(leasesOf(r.ctx.hid, r.params.id).map((l) => view(r.ctx.hid, l)));
  });
  route('POST', `${E}/leases/post`, (r) => ok(post(r.ctx, r.params.id, r.body)));
  route('GET', `${E}/leases/:lid`, (r) => {
    ruBooks(r.ctx, r.params.id);
    return ok(view(r.ctx.hid, reqLease(r.ctx, r.params.id, r.params.lid)));
  });
  route('GET', `${E}/leases/:lid/schedule`, (r) => ok(getSchedule(r.ctx, r.params.id, r.params.lid)));
  route('GET', `${E}/leases/:lid/liability`, (r) => ok(getLiability(r.ctx, r.params.id, r.params.lid, r)));
  route('POST', `${E}/leases/:lid/modify`, (r) => ok(modify(r.ctx, r.params.id, r.params.lid, r.body)));
}
