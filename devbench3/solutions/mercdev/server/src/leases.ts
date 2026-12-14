import { Ctx, requireWrite, defineKind, listEnt, writeEnt, audit } from './core.js';
import { route, H, hctx, reply } from './http.js';
import { syncCreateHooks } from './api.js';
import { ApiError, fail, v, isObj, isStr, isInt, isDate, uuid, Q, addMonthsClamp } from './util.js';
import { backupHooks } from './lifecycle.js';
import { RateBook } from './ledger.js';
import { TEXT_RE, entityFor, entityAllowed, books, chartOf, isLeaf, insertEntry, yearClosed, builtinOf, fxRateOrFail, type ChartRow } from './accounting.js';

/** CHANGE3.md: lessee leases under ФСБУ 25/2018 (ru books only); CHANGE4.md: a synchronized entity `lease`. */

const R = (x: Q): number => Number(x.round());
const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;
const monthly = (annualRate: string): Q => Q.dec(annualRate).div(1200);

/** PV(P, r, m) = Σ_{i=1..m} P / (1 + r)^i, in closed form P × (1 − (1+r)^−m) / r. */
function pv(p: number, r: Q, m: number): Q {
  if (r.isZero()) return new Q(p * m);
  const a = r.n + r.d, b = r.d; // 1 + r = a / b
  const am = a ** BigInt(m), bm = b ** BigInt(m);
  return new Q(BigInt(p) * (am - bm) * r.d, am * r.n);
}

interface Modification { date: string; payment: number; annualRate: string; termMonths: number; liability: number; difference: number; entryId: string | null; j: number }
interface Lease {
  id: string; entityId: string; name: string; assetAccount: string; liabilityAccount: string; cashAccount: string; currency: string;
  startDate: string; termMonths: number; payment: number; annualRate: string; initialLiability: number; modifications: Modification[];
  /** Posted schedule rows (row number → entry id or null); key "0" is the recognition. */
  posted: Record<string, string | null>;
  version?: number;
}
const modOut = (m: Modification) => ({ date: m.date, payment: m.payment, annualRate: m.annualRate, termMonths: m.termMonths, liability: m.liability, difference: m.difference, entryId: m.entryId });
const payDate = (l: Lease, k: number) => addMonthsClamp(l.startDate, k);
/** Date of the last posted position (recognition or schedule row), CHANGE4.md §1. */
const postedThrough = (l: Lease): string | null =>
  Object.keys(l.posted).map((k) => (k === '0' ? l.startDate : payDate(l, Number(k)))).sort().at(-1) ?? null;
const leaseOut = (l: Lease) => ({
  id: l.id, entityId: l.entityId, name: l.name, assetAccount: l.assetAccount, liabilityAccount: l.liabilityAccount, cashAccount: l.cashAccount, currency: l.currency,
  startDate: l.startDate, termMonths: l.termMonths, payment: l.payment, annualRate: l.annualRate, initialLiability: l.initialLiability, modifications: l.modifications.map(modOut),
  version: l.version ?? 1, postedThrough: postedThrough(l),
});

// Leases change only through the routes below (and sync create), never through generic create/update/delete or undo.
defineKind({
  name: 'lease',
  plural: 'leases',
  fields: [],
  create: () => v('leases are created through the lease routes'),
  update: () => v('lease cannot be updated'),
  noUpdate: true,
  syncCreateOnly: true,
  visible: (ctx, d) => entityAllowed(ctx, d.entityId),
  out: (_ctx, d) => leaseOut(d),
});

function leasesOf(ctx: Ctx, eid?: string): Lease[] {
  const all = listEnt(ctx, 'lease', true) as Lease[];
  return eid ? all.filter((l) => l.entityId === eid) : all;
}
/** One change of a lease: seq, history, live and an audit entry with the GET form before and after. */
function writeLease(ctx: Ctx, before: Lease | null, after: Lease): Lease {
  const { version: _v, ...data } = after;
  void _v;
  const stored = writeEnt(ctx, 'lease', after.id, data, { audit: false }) as Lease;
  audit(ctx, 'lease', after.id, before ? 'update' : 'create', before && leaseOut(before), leaseOut(stored));
  return stored;
}

/** Currency of an account: its sub-account currency, else the books' currency. */
const currencyOf = (chart: ChartRow[], code: string, booksCurrency: string) => chart.find((c) => c.code === code)?.currency ?? booksCurrency;

/** Books of a lease-capable entity: 404 without books, 422 UNSUPPORTED for fr. */
function ruBooks(ctx: Ctx, id: string): any {
  const b0 = books(ctx, entityFor(ctx, id).id);
  if (b0.framework !== 'ru') fail('UNSUPPORTED', 'leases are supported for ru books only');
  return b0;
}
function leaseFor(ctx: Ctx, b0: any, lid: string): Lease {
  const l = leasesOf(ctx, b0.entity_id).find((x) => x.id === lid);
  if (!l) fail('NOT_FOUND', 'lease not found');
  return l;
}

const term = (l: Lease) => l.modifications.at(-1)?.termMonths ?? l.termMonths;

interface LiabRow { n: number; date: string; opening: number; interest: number; payment: number; principal: number; closing: number }
/** Liability side of the schedule (rate-free), §2–3. */
function liabilityRows(l: Lease): LiabRow[] {
  const n = term(l);
  const rows: LiabRow[] = [];
  let r = monthly(l.annualRate), p = l.payment, opening = l.initialLiability;
  for (let k = 1; k <= n; k++) {
    const mod = l.modifications.filter((m) => m.j === k - 1).at(-1);
    if (mod) [r, p, opening] = [monthly(mod.annualRate), mod.payment, mod.liability];
    const interest = R(r.mul(opening));
    const payment = k === n ? opening + interest : Math.min(p, opening + interest);
    const closing = opening + interest - payment;
    rows.push({ n: k, date: payDate(l, k), opening, interest, payment, principal: payment - interest, closing });
    opening = closing;
  }
  return rows;
}

interface RouState { rouCost: number; depreciation: number[]; mods: { db: number; rouChange: number; ca: number }[] }
/** Right-of-use asset side: cost, depreciation per row and each modification's book effect; `upTo` limits to the first modifications. */
function rouState(l: Lease, rb: RateBook, booksCurrency: string, upTo = l.modifications.length): RouState {
  const rouCost = R(fxRateOrFail(rb, l.currency, booksCurrency, l.startDate).mul(l.initialLiability));
  const depreciation: number[] = [];
  const mods: RouState['mods'] = [];
  const linear = (base: number, from: number, m: number) => {
    for (let i = 1; i <= m; i++) depreciation[from + i - 1] = R(new Q(base * i, m)) - R(new Q(base * (i - 1), m));
  };
  linear(rouCost, 1, l.termMonths);
  let carrying = rouCost;
  l.modifications.slice(0, upTo).forEach((mod, idx) => {
    const prevJ = idx ? l.modifications[idx - 1].j : 0;
    for (let k = prevJ + 1; k <= mod.j; k++) carrying -= depreciation[k];
    const ca = carrying;
    const db = mod.difference === 0 ? 0 : R(fxRateOrFail(rb, l.currency, booksCurrency, mod.date).mul(Math.abs(mod.difference)));
    const rouChange = mod.difference > 0 ? db : -Math.min(db, ca);
    carrying += rouChange;
    mods.push({ db, rouChange, ca });
    depreciation.length = mod.j + 1;
    linear(carrying, mod.j + 1, mod.termMonths - mod.j);
  });
  return { rouCost, depreciation, mods };
}

function schedule(ctx: Ctx, b0: any, l: Lease) {
  const rou = rouState(l, new RateBook(ctx), b0.currency);
  return {
    currency: l.currency,
    initialLiability: l.initialLiability,
    rouCost: rou.rouCost,
    rows: liabilityRows(l).map((row) => ({ ...row, depreciation: rou.depreciation[row.n] ?? 0, entryId: l.posted[row.n] ?? null })),
  };
}

interface Line { account: string; debit: number; credit: number; currency: string; currencyAmount: number; label: string; partnerId: null }
/** A line in currency V on `account` (CHANGE2.md §3): currency sub-accounts keep the V amount, other accounts are in the books' currency. */
function lineFactory(chart: ChartRow[], booksCurrency: string, label: string) {
  return (account: string, side: 'D' | 'C', book: number, vAmount = book): Line => {
    const cur = currencyOf(chart, account, booksCurrency);
    const amount = cur === booksCurrency ? book : vAmount;
    return { account, debit: side === 'D' ? book : 0, credit: side === 'C' ? book : 0, currency: cur, currencyAmount: amount, label, partnerId: null };
  };
}
function firstNonLeaf(chart: ChartRow[], lines: Line[]): void {
  const bad = lines.find((x) => !isLeaf(chart, 'ru', x.account));
  if (bad) throw new ApiError('ACCOUNT_NOT_LEAF', `account ${bad.account} is not a leaf`, { account: bad.account });
}
const compact = (d: string) => d.replace(/-/g, '');

/** Create a lease (REST or sync): checks in the REST order, then a taken id. */
function createLease(ctx: Ctx, entityId: unknown, b: any, id: string): Lease {
  requireWrite(ctx);
  const b0 = ruBooks(ctx, entityId as string);
  if (!isObj(b)) v('body must be an object');
  if (!isStr(b.name) || b.name.length < 1 || b.name.length > 100 || !TEXT_RE.test(b.name)) v('name invalid');
  const chart = chartOf(ctx, b0);
  const leafUnder = (x: unknown, roots: string[]) => isStr(x) && roots.includes(builtinOf('ru', x)) && isLeaf(chart, 'ru', x);
  if (!leafUnder(b.assetAccount, ['01'])) v('assetAccount must be a leaf under 01');
  if (!leafUnder(b.liabilityAccount, ['76'])) v('liabilityAccount must be a leaf under 76');
  if (!leafUnder(b.cashAccount, ['51', '52'])) v('cashAccount must be a leaf under 51 or 52');
  const currency = currencyOf(chart, b.liabilityAccount, b0.currency);
  if (currencyOf(chart, b.cashAccount, b0.currency) !== currency) v('cashAccount currency must equal the lease currency');
  if (!isDate(b.startDate)) v('startDate invalid');
  if (!isInt(b.termMonths) || b.termMonths < 1 || b.termMonths > 600) v('termMonths must be 1..600');
  if (!isInt(b.payment) || b.payment <= 0) v('payment must be a positive integer');
  if (!isStr(b.annualRate) || !RATE_RE.test(b.annualRate)) v('annualRate invalid');
  if (ctx.db.get('SELECT 1 FROM ent WHERE hid=? AND id=?', ctx.hh.id, id)) fail('ID_TAKEN', 'id already used');
  return writeLease(ctx, null, {
    id, entityId: b0.entity_id, name: b.name, assetAccount: b.assetAccount, liabilityAccount: b.liabilityAccount, cashAccount: b.cashAccount, currency,
    startDate: b.startDate, termMonths: b.termMonths, payment: b.payment, annualRate: b.annualRate,
    initialLiability: R(pv(b.payment, monthly(b.annualRate), b.termMonths)), modifications: [], posted: {},
  });
}
route('POST', H + '/entities/:id/leases', (r) => reply(201, leaseOut(createLease(hctx(r), r.params.id, r.body, uuid()))));
syncCreateHooks.lease = (ctx, op) => createLease(ctx, op.data.entityId, op.data, String(op.id).toLowerCase());
route('GET', H + '/entities/:id/leases', (r) => {
  const ctx = hctx(r);
  return leasesOf(ctx, ruBooks(ctx, r.params.id).entity_id).map(leaseOut);
});
route('GET', H + '/entities/:id/leases/:lid', (r) => {
  const ctx = hctx(r);
  return leaseOut(leaseFor(ctx, ruBooks(ctx, r.params.id), r.params.lid));
});
route('GET', H + '/entities/:id/leases/:lid/schedule', (r) => {
  const ctx = hctx(r);
  const b0 = ruBooks(ctx, r.params.id);
  return schedule(ctx, b0, leaseFor(ctx, b0, r.params.lid));
});
route('GET', H + '/entities/:id/leases/:lid/liability', (r) => {
  const ctx = hctx(r);
  const b0 = ruBooks(ctx, r.params.id);
  const l = leaseFor(ctx, b0, r.params.lid);
  const date = r.query.date;
  if (!isDate(date)) v('date required');
  const rows = schedule(ctx, b0, l).rows;
  const last = rows.filter((x) => x.date <= date).at(-1);
  const balance = last ? last.closing : date >= l.startDate ? l.initialLiability : 0;
  const horizon = addMonthsClamp(date, 12);
  const due = rows.filter((x) => x.date > date && x.date <= horizon).reduce((s, x) => s + x.principal, 0);
  const shortTerm = Math.min(due, balance);
  return { currency: l.currency, balance, shortTerm, longTerm: balance - shortTerm };
});

route('POST', H + '/entities/:id/leases/:lid/modify', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const b0 = ruBooks(ctx, r.params.id);
  const l = leaseFor(ctx, b0, r.params.lid);
  const b = r.body;
  if (!isObj(b) || !isDate(b.date)) v('date invalid');
  if (!isInt(b.payment) || b.payment <= 0) v('payment must be a positive integer');
  if (!isStr(b.annualRate) || !RATE_RE.test(b.annualRate)) v('annualRate invalid');
  if (!isInt(b.termMonths) || b.termMonths < 1 || b.termMonths > 600) v('termMonths must be 1..600');
  const rows = liabilityRows(l);
  const j = rows.findIndex((x) => x.date === b.date) + 1;
  if (j < 1 || j >= rows.length) v('date must be a payment date before the last one');
  if (b.termMonths <= j) v('termMonths must exceed the elapsed periods');
  for (let k = 1; k <= rows.length; k++) if ((k <= j) !== (k in l.posted)) fail('LEASE_PERIODS', `exactly periods 1..${j} must be posted`);

  const liability = R(pv(b.payment, monthly(b.annualRate), b.termMonths - j));
  const mod: Modification = { date: b.date, payment: b.payment, annualRate: b.annualRate, termMonths: b.termMonths, liability, difference: liability - rows[j - 1].closing, entryId: null, j };
  const next: Lease = { ...l, modifications: [...l.modifications, mod] };
  const rou = rouState(next, new RateBook(ctx), b0.currency);
  const { db, ca } = rou.mods.at(-1)!;
  if (db > 0) {
    const label = `Модификация аренды ${l.name}`;
    const line = lineFactory(chartOf(ctx, b0), b0.currency, label);
    const abs = Math.abs(mod.difference);
    const lines = mod.difference > 0
      ? [line(l.assetAccount, 'D', db), line(l.liabilityAccount, 'C', db, abs)]
      : [line(l.liabilityAccount, 'D', db, abs), line(l.assetAccount, 'C', Math.min(db, ca)), line('91.01', 'C', db - Math.min(db, ca))].filter((x) => x.debit || x.credit);
    firstNonLeaf(chartOf(ctx, b0), lines);
    if (yearClosed(b0, b.date)) fail('YEAR_CLOSED', 'year is closed');
    mod.entryId = insertEntry(ctx, b0, { date: b.date, journal: 'OD', label, pieceRef: 'LM' + compact(b.date), lines }).id;
  }
  return leaseOut(writeLease(ctx, l, next));
});

route('POST', H + '/entities/:id/leases/post', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const b0 = ruBooks(ctx, r.params.id);
  const through = r.body?.through;
  if (!isDate(through)) v('through invalid');
  const leases = leasesOf(ctx, b0.entity_id);
  const before = leases.map((l) => structuredClone(l));
  const rb = new RateBook(ctx);
  const chart = chartOf(ctx, b0);
  type Due = { l: Lease; i: number; k: number; date: string };
  const due: Due[] = [];
  leases.forEach((l, i) => {
    if (l.startDate <= through && !('0' in l.posted)) due.push({ l, i, k: 0, date: l.startDate });
    for (const row of liabilityRows(l)) if (row.date <= through && !(row.n in l.posted)) due.push({ l, i, k: row.n, date: row.date });
  });
  due.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.i - y.i || x.k - y.k));

  // Build every entry first (rates, then leaves, then closed years) so that a failure creates nothing.
  const rous = new Map<Lease, RouState>();
  const rowsOf = new Map<Lease, LiabRow[]>();
  const planned = due.map((d) => {
    const l = d.l;
    if (!rous.has(l)) rous.set(l, rouState(l, rb, b0.currency));
    const rou = rous.get(l)!;
    if (d.k === 0) {
      const label = `Признание аренды ${l.name}`;
      const line = lineFactory(chart, b0.currency, label);
      const lines = rou.rouCost ? [line(l.assetAccount, 'D', rou.rouCost), line(l.liabilityAccount, 'C', rou.rouCost, l.initialLiability)] : [];
      return { d, label, lines };
    }
    if (!rowsOf.has(l)) rowsOf.set(l, liabilityRows(l));
    const row = rowsOf.get(l)![d.k - 1];
    const kv = fxRateOrFail(rb, l.currency, b0.currency, d.date);
    const book = (x: number) => R(kv.mul(x));
    const label = `Аренда ${l.name} ${d.k}`;
    const line = lineFactory(chart, b0.currency, label);
    const lines: Line[] = [];
    if (book(row.interest)) lines.push(line('91.02', 'D', book(row.interest)), line(l.liabilityAccount, 'C', book(row.interest), row.interest));
    if (book(row.payment)) lines.push(line(l.liabilityAccount, 'D', book(row.payment), row.payment), line(l.cashAccount, 'C', book(row.payment), row.payment));
    const dep = rou.depreciation[d.k] ?? 0;
    if (dep) lines.push(line('91.02', 'D', dep), line('02', 'C', dep));
    return { d, label, lines };
  });
  firstNonLeaf(chart, planned.flatMap((p) => p.lines));
  if (planned.some((p) => p.lines.length && yearClosed(b0, p.d.date))) fail('YEAR_CLOSED', 'year is closed');

  const entries: any[] = [];
  for (const p of planned) {
    let entryId: string | null = null;
    if (p.lines.length) {
      const entry = insertEntry(ctx, b0, { date: p.d.date, journal: 'OD', label: p.label, pieceRef: 'LS' + compact(p.d.date), lines: p.lines });
      entries.push(entry);
      entryId = entry.id;
    }
    p.d.l.posted[p.d.k] = entryId;
  }
  // One change per lease that posted anything, in lease creation order, after all entries (CHANGE4.md §1).
  for (const i of [...new Set(due.map((d) => d.i))].sort((a, b) => a - b)) writeLease(ctx, before[i], leases[i]);
  return { entries };
});

// ---------------- backup / restore ----------------
const prevExtra = backupHooks.extra;
const prevRestore = backupHooks.restore;
backupHooks.extra = (ctx) => ({
  ...(prevExtra?.(ctx) ?? {}),
  leases: leasesOf(ctx).map((l) => ({ ...leaseOut(l), modifications: l.modifications, posted: l.posted })),
});
backupHooks.restore = (ctx, b, map) => {
  const entryIds = (prevRestore?.(ctx, b, map) as Map<string, string> | undefined) ?? new Map<string, string>();
  const remapEntry = (id: unknown): string | null => {
    if (id === null) return null;
    if (!isStr(id) || !entryIds.has(id)) v('invalid entry reference');
    return entryIds.get(id as string)!;
  };
  if (b.leases !== undefined && !Array.isArray(b.leases)) v('leases must be an array');
  for (const raw of b.leases ?? []) {
    const l = map(raw);
    const bk = isObj(l) ? ctx.db.get<{ framework: string }>('SELECT framework FROM books WHERE hid=? AND entity_id=?', ctx.hh.id, l.entityId) : undefined;
    if (bk?.framework !== 'ru' || !isStr(l.name) || !isStr(l.assetAccount) || !isStr(l.liabilityAccount) || !isStr(l.cashAccount) || !isStr(l.currency) || !isDate(l.startDate)
      || !isInt(l.termMonths) || !isInt(l.payment) || !isStr(l.annualRate) || !RATE_RE.test(l.annualRate) || !isInt(l.initialLiability) || !Array.isArray(raw.modifications)) v('invalid lease');
    const modifications = (raw.modifications as any[]).map((m) => {
      if (!isObj(m) || !isDate(m.date) || !isInt(m.payment) || !isStr(m.annualRate) || !RATE_RE.test(m.annualRate) || !isInt(m.termMonths) || !isInt(m.liability) || !isInt(m.difference) || !isInt(m.j)) v('invalid lease modification');
      return { date: m.date, payment: m.payment, annualRate: m.annualRate, termMonths: m.termMonths, liability: m.liability, difference: m.difference, entryId: remapEntry(m.entryId ?? null), j: m.j };
    });
    const posted: Record<string, string | null> = {};
    for (const [k, id] of Object.entries(isObj(raw.posted) ? raw.posted : {})) posted[k] = remapEntry(id);
    writeLease(ctx, null, {
      id: uuid(), entityId: l.entityId, name: l.name, assetAccount: l.assetAccount, liabilityAccount: l.liabilityAccount, cashAccount: l.cashAccount, currency: l.currency,
      startDate: l.startDate, termMonths: l.termMonths, payment: l.payment, annualRate: l.annualRate, initialLiability: l.initialLiability, modifications, posted,
    });
  }
  return entryIds;
};
