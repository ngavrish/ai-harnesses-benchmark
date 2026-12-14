// Change request №3 (docs/CHANGE3.md): lessee lease accounting (ФСБУ 25/2018) — contracts (§1), schedule and
// liability (§2), modification (§3), posting (§4), backup/restore (§5). Only `ru` books.
// Change request №4 (docs/CHANGE4.md): the contract is a synchronizable entity `lease` — `version`,
// `postedThrough`, every change (create / modify / effective posting) is a budget change (seq, change journal
// mirror row in `ents`, live, audit); sync `create`; restore as `create` changes; migration `lease-version`.
import { route, res, type Req } from '../core/http.js';
import { all, get, registerMigration, registerSchema, run } from '../core/db.js';
import { ApiError, fail, notFound, validation } from '../core/errors.js';
import { requireWriter, type Ctx } from '../core/ctx.js';
import { addMonthsClamp, isDate } from '../core/dates.js';
import { Rat, divRoundHalfAway } from '../core/money.js';
import { isObj, isUuid, uuid } from '../core/util.js';
import { audit, nextSeq } from '../store/store.js';
import { defineEntity, hooks } from '../domain/registry.js';
import { hctx } from './households.js';
import { backupParts, householdDeleters } from './hooks.js';
import {
  type Books, type Line, R, chartOf, closedYear, entityAccessible, entryJson, inAccount, insertEntry, leavesOf, loadBooks, ratesOf, ratio,
  readBooks, text,
} from './accounting.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS fo_leases (hid TEXT, id TEXT, entity_id TEXT, ord INTEGER, data TEXT, PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS fo_leases_ent ON fo_leases(hid, entity_id, ord);
CREATE TABLE IF NOT EXISTS fo_lease_posted (hid TEXT, lease_id TEXT, n INTEGER, entry_id TEXT, PRIMARY KEY (hid, lease_id, n));
`);

const B = '/api/households/:hid/entities/:id';
const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;

interface Mod {
  date: string; payment: number; annualRate: string; termMonths: number; liability: number; difference: number; entryId: string | null;
  /** internal: index j of the payment date; signed change of the right-of-use asset booked (book currency) */
  j: number; assetChange: number;
}
interface Lease {
  id: string; entityId: string; name: string; assetAccount: string; liabilityAccount: string; cashAccount: string; currency: string;
  startDate: string; termMonths: number; payment: number; annualRate: string; initialLiability: number; modifications: Mod[];
  /** CHANGE4 §1: 1 at creation, +1 per change (absent in rows of the previous version → 1) */
  version?: number;
}
interface Row {
  n: number; date: string; opening: number; interest: number; payment: number; principal: number; closing: number;
  depreciation: number | null;
}

// ---------- arithmetic ----------
/** monthly rate r = annualRate / 1200 */
const monthly = (annualRate: string): Rat => Rat.parse(annualRate).div(1200);

/** R(PV(P, r, m)) = R(Σ_{i=1..m} P / (1 + r)^i), exact: with 1 + r = N/D, PV = P·D·(N^m − D^m) / ((N − D)·N^m) */
export function presentValue(P: number, annualRate: string, m: number): number {
  const r = monthly(annualRate);
  if (r.isZero()) return P * m;
  const D = r.d;
  const N = r.d + r.n;
  const Nm = N ** BigInt(m);
  const Dm = D ** BigInt(m);
  return Number(divRoundHalfAway(BigInt(P) * D * (Nm - Dm), (N - D) * Nm));
}

const payDate = (l: Lease, k: number): string => addMonthsClamp(l.startDate, k);
const currentTerm = (l: Lease): number => (l.modifications.length ? l.modifications[l.modifications.length - 1].termMonths : l.termMonths);

/** effective schedule (§2, §3); depreciation is null when rouCost is unknown (missing rate) */
function buildRows(l: Lease, rouCost: number | null): Row[] {
  const rows: Row[] = [];
  const segment = (start: number, n: number, opening: number, P: number, rate: string, ca: number | null, j: number): void => {
    const r = monthly(rate);
    const m = n - j;
    let open = opening;
    for (let k = start; k <= n; k++) {
      const interest = R(r.mul(open));
      const due = open + interest;
      const payment = k === n ? due : Math.min(P, due);
      const i = k - j;
      const depreciation = ca === null ? null : R(new Rat(BigInt(ca) * BigInt(i), BigInt(m))) - R(new Rat(BigInt(ca) * BigInt(i - 1), BigInt(m)));
      rows.push({ n: k, date: payDate(l, k), opening: open, interest, payment, principal: payment - interest, closing: due - payment, depreciation });
      open = due - payment;
    }
  };
  segment(1, l.termMonths, l.initialLiability, l.payment, l.annualRate, rouCost, 0);
  let changes = 0;
  for (const mod of l.modifications) {
    rows.length = mod.j;
    changes += mod.assetChange;
    let ca: number | null = null;
    if (rouCost !== null) {
      ca = rouCost + changes;
      for (const x of rows) ca -= x.depreciation!;
    }
    segment(mod.j + 1, mod.termMonths, mod.liability, mod.payment, mod.annualRate, ca, mod.j);
  }
  return rows;
}

/** rouCost = R(initialLiability × k(V→B, startDate)); RATE_MISSING if the rate is unknown */
function rouCostOf(ctx: Ctx, books: Books, l: Lease): number {
  return R(ratio(ratesOf(ctx), l.currency, books.currency, l.startDate).mul(l.initialLiability));
}

// ---------- storage ----------
function nextOrd(hid: string): number {
  return (get<{ m: number | null }>('SELECT MAX(ord) m FROM fo_leases WHERE hid = ?', hid)?.m ?? 0) + 1;
}
function leasesOf(hid: string, entityId: string): Lease[] {
  return all<{ data: string }>('SELECT data FROM fo_leases WHERE hid = ? AND entity_id = ? ORDER BY ord', hid, entityId).map((r) => JSON.parse(r.data));
}
function saveLease(hid: string, l: Lease): void {
  run('UPDATE fo_leases SET data = ? WHERE hid = ? AND id = ?', JSON.stringify(l), hid, l.id);
}
function insertLease(hid: string, l: Lease): void {
  run('INSERT INTO fo_leases (hid, id, entity_id, ord, data) VALUES (?,?,?,?,?)', hid, l.id, l.entityId, nextOrd(hid), JSON.stringify(l));
}
function postedOf(hid: string, leaseId: string): Map<number, string | null> {
  return new Map(all<{ n: number; entry_id: string | null }>('SELECT n, entry_id FROM fo_lease_posted WHERE hid = ? AND lease_id = ? ORDER BY n', hid, leaseId).map((r) => [Number(r.n), r.entry_id ?? null]));
}
function markPosted(hid: string, leaseId: string, n: number, entryId: string | null): void {
  run('INSERT OR REPLACE INTO fo_lease_posted (hid, lease_id, n, entry_id) VALUES (?,?,?,?)', hid, leaseId, n, entryId);
}

/** CHANGE4 §1: date of the last posted position (recognition = startDate, row k = d_k) or null */
function postedThroughOf(l: Lease, posted: Map<number, string | null>): string | null {
  let max = -1;
  for (const n of posted.keys()) if (n > max) max = n;
  return max < 0 ? null : max === 0 ? l.startDate : payDate(l, max);
}

function leaseJson(l: Lease, posted?: Map<number, string | null>, hid?: string): any {
  const p = posted ?? (hid ? postedOf(hid, l.id) : new Map<number, string | null>());
  return {
    id: l.id,
    entityId: l.entityId,
    name: l.name,
    assetAccount: l.assetAccount,
    liabilityAccount: l.liabilityAccount,
    cashAccount: l.cashAccount,
    currency: l.currency,
    startDate: l.startDate,
    termMonths: l.termMonths,
    payment: l.payment,
    annualRate: l.annualRate,
    initialLiability: l.initialLiability,
    modifications: l.modifications.map((m) => ({
      date: m.date, payment: m.payment, annualRate: m.annualRate, termMonths: m.termMonths, liability: m.liability, difference: m.difference, entryId: m.entryId,
    })),
    version: l.version ?? 1,
    postedThrough: postedThroughOf(l, p),
  };
}

// ---------- CHANGE4 §1: lease changes as budget changes ----------
defineEntity({
  type: 'lease',
  fields: [],
  syncable: false,
  normalize: () => validation('lease is managed by its own routes'),
  visible: (ctx, obj) => !!obj && typeof obj.entityId === 'string' && entityAccessible(ctx, obj.entityId),
});

/** next seq + change-journal mirror row (`ents`, type `lease`) + audit; live via the seq bus. Webhooks: none. */
function recordLeaseChange(ctx: Ctx, before: any | null, after: any, action: 'create' | 'update'): void {
  const seq = nextSeq(ctx.hid);
  const ord = get<{ ord: number }>('SELECT ord FROM fo_leases WHERE hid = ? AND id = ?', ctx.hid, after.id)?.ord ?? seq;
  run(
    `INSERT INTO ents (hid, type, id, ord, seq, version, deleted, data) VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(hid, type, id) DO UPDATE SET ord=excluded.ord, seq=excluded.seq, version=excluded.version, deleted=excluded.deleted, data=excluded.data`,
    ctx.hid, 'lease', after.id, ord, seq, after.version, 0, JSON.stringify(after),
  );
  audit(ctx, 'lease', after.id, action, before, after, seq);
}

// ---------- access ----------
/** entity/books → 404; fr books → 422 UNSUPPORTED; viewer writing → 403 */
function leaseCtx(req: Req, write: boolean): { ctx: Ctx; books: Books } {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  if (books.framework !== 'ru') fail('UNSUPPORTED', 'leases are only supported for ru books');
  if (write) requireWriter(ctx);
  return { ctx, books };
}
function loadLease(ctx: Ctx, books: Books, lid: string): Lease {
  const r = get<{ data: string }>('SELECT data FROM fo_leases WHERE hid = ? AND entity_id = ? AND id = ?', ctx.hid, books.entityId, lid);
  if (!r) notFound('lease not found');
  return JSON.parse(r.data);
}

// ---------- validation helpers ----------
const posInt = (v: unknown, k: string): number => {
  if (!Number.isSafeInteger(v) || (v as number) <= 0) validation(`${k} must be a positive integer`);
  return v as number;
};
const term = (v: unknown): number => {
  if (!Number.isSafeInteger(v) || (v as number) < 1 || (v as number) > 600) validation('termMonths must be 1..600');
  return v as number;
};
const rateStr = (v: unknown): string => {
  if (typeof v !== 'string' || !RATE_RE.test(v)) validation('annualRate must match ^\\d{1,2}(\\.\\d{1,4})?$');
  return v;
};

// ---------- line helpers ----------
const bookLine = (account: string, debit: number, credit: number, label: string): Line => ({ account, debit, credit, label, partnerId: null });
/** line in currency V on `account` (CHANGE2 §3): currency sub-account → V amount + book amount; else book currency */
function vLine(books: Books, accCurrency: string | undefined, account: string, side: 'D' | 'C', amountV: number, book: number, label: string): Line {
  const currency = accCurrency ?? books.currency;
  const currencyAmount = currency === books.currency ? book : amountV;
  return { account, debit: side === 'D' ? book : 0, credit: side === 'C' ? book : 0, label, partnerId: null, currency, currencyAmount };
}
const compact = (d: string): string => d.replace(/-/g, '');

function checkLeaves(ctx: Ctx, books: Books, lines: Line[]): void {
  const leaves = leavesOf(chartOf(ctx.hid, books.entityId, books.framework), books.framework);
  for (const l of lines) if (!leaves.has(l.account)) fail('ACCOUNT_NOT_LEAF', 'account is not a leaf', { account: l.account });
}

// ======================= §1 contracts =======================
/** validate a new contract (CHANGE3 §1 order) and build it; `id` checks (sync) come after field validation */
function buildLease(ctx: Ctx, books: Books, b: any, id: string | null): Lease {
  if (!isObj(b)) validation('body required');
  const name = text(b.name, 'name', 1, 100);
  const leaves = leavesOf(chartOf(ctx.hid, books.entityId, 'ru'), 'ru');
  const leaf = (v: unknown, k: string, roots: string[]): string => {
    if (typeof v !== 'string' || !leaves.has(v) || !roots.some((r) => inAccount('ru', r, v))) validation(`${k} must be a leaf under ${roots.join('/')}`);
    return v;
  };
  const assetAccount = leaf(b.assetAccount, 'assetAccount', ['01']);
  const liabilityAccount = leaf(b.liabilityAccount, 'liabilityAccount', ['76']);
  const cashAccount = leaf(b.cashAccount, 'cashAccount', ['51', '52']);
  const currency = leaves.get(liabilityAccount)!.currency ?? books.currency;
  if ((leaves.get(cashAccount)!.currency ?? books.currency) !== currency) validation('cashAccount currency must equal the lease currency');
  if (!isDate(b.startDate)) validation('startDate must be YYYY-MM-DD');
  const termMonths = term(b.termMonths);
  const payment = posInt(b.payment, 'payment');
  const annualRate = rateStr(b.annualRate);
  if (id !== null) {
    if (!isUuid(id)) validation('id must be a UUID');
    if (idTaken(ctx.hid, id)) fail('ID_TAKEN', 'id already taken');
  }
  return {
    id: id ?? uuid(),
    entityId: books.entityId,
    name,
    assetAccount,
    liabilityAccount,
    cashAccount,
    currency,
    startDate: b.startDate,
    termMonths,
    payment,
    annualRate,
    initialLiability: presentValue(payment, annualRate, termMonths),
    modifications: [],
    version: 1,
  };
}

function idTaken(hid: string, id: string): boolean {
  return !!(get('SELECT 1 FROM ents WHERE hid = ? AND id = ? LIMIT 1', hid, id)
    || get('SELECT 1 FROM txs WHERE hid = ? AND id = ?', hid, id)
    || get('SELECT 1 FROM fo_leases WHERE hid = ? AND id = ?', hid, id));
}

function createLease(ctx: Ctx, l: Lease): any {
  insertLease(ctx.hid, l);
  const out = leaseJson(l, new Map());
  recordLeaseChange(ctx, null, out, 'create');
  return out;
}

route('POST', `${B}/leases`, (req) => {
  const { ctx, books } = leaseCtx(req, true);
  return res(201, createLease(ctx, buildLease(ctx, books, req.body, null)));
});

route('GET', `${B}/leases`, (req) => {
  const { ctx, books } = leaseCtx(req, false);
  return leasesOf(ctx.hid, books.entityId).map((l) => leaseJson(l, undefined, ctx.hid));
});

route('GET', `${B}/leases/:lid`, (req) => {
  const { ctx, books } = leaseCtx(req, false);
  return leaseJson(loadLease(ctx, books, req.params.lid), undefined, ctx.hid);
});

// ======================= §2 schedule, liability =======================
route('GET', `${B}/leases/:lid/schedule`, (req) => {
  const { ctx, books } = leaseCtx(req, false);
  const l = loadLease(ctx, books, req.params.lid);
  const rouCost = rouCostOf(ctx, books, l);
  const posted = postedOf(ctx.hid, l.id);
  return {
    currency: l.currency,
    initialLiability: l.initialLiability,
    rouCost,
    rows: buildRows(l, rouCost).map((x) => ({ ...x, entryId: posted.get(x.n) ?? null })),
  };
});

route('GET', `${B}/leases/:lid/liability`, (req) => {
  const { ctx, books } = leaseCtx(req, false);
  const l = loadLease(ctx, books, req.params.lid);
  const D = req.query.get('date');
  if (!isDate(D)) validation('date must be YYYY-MM-DD');
  const rows = buildRows(l, rouCostOf(ctx, books, l));
  const past = rows.filter((x) => x.date <= D);
  const balance = past.length ? past[past.length - 1].closing : D >= l.startDate ? l.initialLiability : 0;
  const end = addMonthsClamp(D, 12);
  const due = rows.filter((x) => x.date > D && x.date <= end).reduce((s, x) => s + x.principal, 0);
  const shortTerm = Math.min(due, balance);
  return { currency: l.currency, balance, shortTerm, longTerm: balance - shortTerm };
});

// ======================= §3 modification =======================
route('POST', `${B}/leases/:lid/modify`, (req) => {
  const { ctx, books } = leaseCtx(req, true);
  const l = loadLease(ctx, books, req.params.lid);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (!isDate(b.date)) validation('date must be YYYY-MM-DD');
  const payment = posInt(b.payment, 'payment');
  const annualRate = rateStr(b.annualRate);
  const termMonths = term(b.termMonths);
  const date: string = b.date;
  const n = currentTerm(l);
  let j = 0;
  for (let k = 1; k < n; k++) {
    const d = payDate(l, k);
    if (d === date) j = k;
    if (d >= date) break;
  }
  if (j === 0) validation('date must be a payment date d_j with 1 ≤ j < n');
  if (termMonths <= j) validation('termMonths must exceed the number of elapsed periods');
  // posted rows must be exactly 1..j
  const posted = [...postedOf(ctx.hid, l.id).keys()].filter((k) => k >= 1);
  if (posted.length !== j || posted.some((k) => k > j)) fail('LEASE_PERIODS', `rows 1..${j} must be posted exactly`);
  const rows = buildRows(l, null);
  const closing = rows[j - 1].closing;
  const liability = presentValue(payment, annualRate, termMonths - j);
  const diff = liability - closing;
  const rates = ratesOf(ctx);
  const db = R(ratio(rates, l.currency, books.currency, date).mul(Math.abs(diff)));
  const label = `Модификация аренды ${l.name}`;
  const chart = leavesOf(chartOf(ctx.hid, books.entityId, 'ru'), 'ru');
  const liabCur = chart.get(l.liabilityAccount)?.currency;
  const lines: Line[] = [];
  let assetChange = 0;
  if (db > 0) {
    if (diff > 0) {
      assetChange = db;
      lines.push(bookLine(l.assetAccount, db, 0, label), vLine(books, liabCur, l.liabilityAccount, 'C', Math.abs(diff), db, label));
    } else {
      const rouCost = rouCostOf(ctx, books, l);
      let ca = rouCost + l.modifications.reduce((s, m) => s + m.assetChange, 0);
      for (const x of buildRows(l, rouCost).slice(0, j)) ca -= x.depreciation!;
      const toAsset = Math.max(0, Math.min(db, ca));
      assetChange = -toAsset;
      lines.push(vLine(books, liabCur, l.liabilityAccount, 'D', Math.abs(diff), db, label));
      if (toAsset > 0) lines.push(bookLine(l.assetAccount, 0, toAsset, label));
      if (db - toAsset > 0) lines.push(bookLine('91.01', 0, db - toAsset, label));
    }
  }
  let entryId: string | null = null;
  if (lines.length) {
    checkLeaves(ctx, books, lines);
    if (closedYear(books, date)) fail('YEAR_CLOSED', 'year is closed');
    entryId = insertEntry(ctx, { entityId: books.entityId, date, journal: 'OD', label, pieceRef: 'LM' + compact(date), lines, reversalOf: null }).id;
  }
  const before = leaseJson(l, undefined, ctx.hid);
  l.modifications.push({ date, payment, annualRate, termMonths, liability, difference: diff, entryId, j, assetChange });
  l.version = (l.version ?? 1) + 1;
  saveLease(ctx.hid, l);
  const after = leaseJson(l, undefined, ctx.hid);
  recordLeaseChange(ctx, before, after, 'update');
  return after;
});

// ======================= §4 posting =======================
interface Item { l: Lease; ord: number; n: number; date: string }

route('POST', `${B}/leases/post`, (req) => {
  const { ctx, books } = leaseCtx(req, true);
  const b = req.body;
  if (!isObj(b) || !isDate(b.through)) validation('through must be YYYY-MM-DD');
  const through: string = b.through;
  const leases = leasesOf(ctx.hid, books.entityId);
  const items: Item[] = [];
  const postedBy = new Map<string, Map<number, string | null>>();
  leases.forEach((l, ord) => {
    const posted = postedOf(ctx.hid, l.id);
    postedBy.set(l.id, posted);
    if (!posted.has(0) && l.startDate <= through) items.push({ l, ord, n: 0, date: l.startDate });
    const n = currentTerm(l);
    for (let k = 1; k <= n; k++) {
      const d = payDate(l, k);
      if (d > through) break;
      if (!posted.has(k)) items.push({ l, ord, n: k, date: d });
    }
  });
  items.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.ord - y.ord || x.n - y.n));
  // rates, in posting order
  const rates = ratesOf(ctx);
  for (const it of items) {
    if (it.l.currency === books.currency) continue;
    ratio(rates, it.l.currency, books.currency, it.l.startDate);
    if (it.n > 0) ratio(rates, it.l.currency, books.currency, it.date);
  }
  // planned entries
  const chart = leavesOf(chartOf(ctx.hid, books.entityId, 'ru'), 'ru');
  const sched = new Map<string, { rouCost: number; rows: Row[] }>();
  const planned = items.map((it) => {
    const l = it.l;
    let s = sched.get(l.id);
    if (!s) {
      const rouCost = rouCostOf(ctx, books, l);
      sched.set(l.id, (s = { rouCost, rows: buildRows(l, rouCost) }));
    }
    const liabCur = chart.get(l.liabilityAccount)?.currency;
    const cashCur = chart.get(l.cashAccount)?.currency;
    const lines: Line[] = [];
    let label: string;
    if (it.n === 0) {
      label = `Признание аренды ${l.name}`;
      if (s.rouCost > 0) lines.push(bookLine(l.assetAccount, s.rouCost, 0, label), vLine(books, liabCur, l.liabilityAccount, 'C', l.initialLiability, s.rouCost, label));
    } else {
      label = `Аренда ${l.name} ${it.n}`;
      const row = s.rows[it.n - 1];
      const k = ratio(rates, l.currency, books.currency, it.date);
      const bi = R(k.mul(row.interest));
      const bp = R(k.mul(row.payment));
      if (bi > 0) lines.push(bookLine('91.02', bi, 0, label), vLine(books, liabCur, l.liabilityAccount, 'C', row.interest, bi, label));
      if (bp > 0) lines.push(vLine(books, liabCur, l.liabilityAccount, 'D', row.payment, bp, label), vLine(books, cashCur, l.cashAccount, 'C', row.payment, bp, label));
      const dep = row.depreciation!;
      if (dep > 0) lines.push(bookLine('91.02', dep, 0, label), bookLine('02', 0, dep, label));
    }
    return { it, label, lines };
  });
  checkLeaves(ctx, books, planned.flatMap((p) => p.lines));
  for (const p of planned) if (p.lines.length && closedYear(books, p.it.date)) fail('YEAR_CLOSED', 'year is closed');
  const entries: any[] = [];
  const beforeOf = new Map<string, any>();
  for (const p of planned) if (!beforeOf.has(p.it.l.id)) beforeOf.set(p.it.l.id, leaseJson(p.it.l, postedBy.get(p.it.l.id)));
  for (const p of planned) {
    let entryId: string | null = null;
    if (p.lines.length) {
      const e = insertEntry(ctx, { entityId: books.entityId, date: p.it.date, journal: 'OD', label: p.label, pieceRef: 'LS' + compact(p.it.date), lines: p.lines, reversalOf: null });
      entryId = e.id;
      entries.push(entryJson(e));
    }
    markPosted(ctx.hid, p.it.l.id, p.it.n, entryId);
  }
  // CHANGE4 §1: one `update` per contract with newly posted positions, in creation order, after all entries
  for (const l of leases) {
    const before = beforeOf.get(l.id);
    if (!before) continue;
    l.version = (l.version ?? 1) + 1;
    saveLease(ctx.hid, l);
    recordLeaseChange(ctx, before, leaseJson(l, undefined, ctx.hid), 'update');
  }
  return { entries };
});

// ======================= §5 backup / restore =======================
function mapEntryId(ctx: Ctx, id: unknown): string | null {
  if (id === null || id === undefined) return null;
  const m: Map<string, string> | undefined = (ctx as any).entryIdMap;
  const n = typeof id === 'string' ? m?.get(id) : undefined;
  if (!n) validation('reference to an unknown entry');
  return n;
}

backupParts.push({
  key: 'leases',
  dump(ctx) {
    return all<{ id: string; data: string }>('SELECT id, data FROM fo_leases WHERE hid = ? ORDER BY ord', ctx.hid).map((r) => {
      const l: Lease = JSON.parse(r.data);
      const posted = postedOf(ctx.hid, r.id);
      return {
        ...l,
        version: l.version ?? 1,
        postedThrough: postedThroughOf(l, posted),
        posted: [...posted].map(([n, entryId]) => ({ n, entryId })),
      };
    });
  },
  restore(ctx, data) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) validation('leases must be an array');
    for (const x of data) {
      if (!isObj(x) || typeof x.entityId !== 'string') validation('invalid lease');
      const books = readBooks(ctx.hid, x.entityId);
      if (!books) validation('lease references unknown books');
      for (const k of ['name', 'assetAccount', 'liabilityAccount', 'cashAccount', 'startDate', 'annualRate']) if (typeof x[k] !== 'string') validation('invalid lease');
      if (!isDate(x.startDate) || !RATE_RE.test(x.annualRate) || !Number.isSafeInteger(x.termMonths) || !Number.isSafeInteger(x.payment)) validation('invalid lease');
      const l: Lease = {
        id: uuid(),
        entityId: x.entityId,
        name: x.name,
        assetAccount: x.assetAccount,
        liabilityAccount: x.liabilityAccount,
        cashAccount: x.cashAccount,
        currency: typeof x.currency === 'string' ? x.currency : books.currency,
        startDate: x.startDate,
        termMonths: x.termMonths,
        payment: x.payment,
        annualRate: x.annualRate,
        initialLiability: Number.isSafeInteger(x.initialLiability) ? x.initialLiability : presentValue(x.payment, x.annualRate, x.termMonths),
        modifications: [],
        version: 1,
      };
      for (const m of Array.isArray(x.modifications) ? x.modifications : []) {
        if (!isObj(m) || !isDate(m.date) || typeof m.annualRate !== 'string' || !RATE_RE.test(m.annualRate)) validation('invalid lease modification');
        if (!Number.isSafeInteger(m.payment) || !Number.isSafeInteger(m.termMonths) || !Number.isSafeInteger(m.liability) || !Number.isSafeInteger(m.difference)) validation('invalid lease modification');
        let j = Number.isSafeInteger(m.j) ? m.j : 0;
        if (!j) for (let k = 1; k <= currentTerm(l); k++) if (payDate(l, k) === m.date) j = k;
        if (j < 1) validation('invalid lease modification');
        const entryId = mapEntryId(ctx, m.entryId);
        let assetChange = Number.isSafeInteger(m.assetChange) ? m.assetChange : 0;
        if (!Number.isSafeInteger(m.assetChange) && entryId) {
          const e = get<{ lines: string }>('SELECT lines FROM acc_entries WHERE hid = ? AND id = ?', ctx.hid, entryId);
          for (const ln of e ? (JSON.parse(e.lines) as Line[]) : []) if (ln.account === l.assetAccount) assetChange += ln.debit - ln.credit;
        }
        l.modifications.push({ date: m.date, payment: m.payment, annualRate: m.annualRate, termMonths: m.termMonths, liability: m.liability, difference: m.difference, entryId, j, assetChange });
      }
      insertLease(ctx.hid, l);
      for (const p of Array.isArray(x.posted) ? x.posted : []) {
        if (!isObj(p) || !Number.isSafeInteger(p.n) || p.n < 0) validation('invalid posted lease row');
        markPosted(ctx.hid, l.id, p.n, mapEntryId(ctx, p.entryId));
      }
      // CHANGE4 §4: each restored contract is one `create` change (version 1, postedThrough as in the copy)
      recordLeaseChange(ctx, null, leaseJson(l, undefined, ctx.hid), 'create');
    }
  },
});

householdDeleters.push((hid) => {
  run('DELETE FROM fo_leases WHERE hid = ?', hid);
  run('DELETE FROM fo_lease_posted WHERE hid = ?', hid);
});

// ======================= CHANGE4 §2: offline creation (sync) =======================
function leaseOut(ctx: Ctx, id: unknown): any | null {
  if (typeof id !== 'string') return null;
  const r = get<{ data: string }>('SELECT data FROM fo_leases WHERE hid = ? AND id = ?', ctx.hid, id);
  if (!r) return null;
  const l: Lease = JSON.parse(r.data);
  if (!entityAccessible(ctx, l.entityId) || !readBooks(ctx.hid, l.entityId)) return null;
  return leaseJson(l, undefined, ctx.hid);
}

hooks.customSync.set('lease', {
  apply(ctx, op) {
    if (op.action !== 'create') throw new ApiError('VALIDATION', 'lease can only be created through sync');
    const data = op.data;
    if (!isObj(data)) validation('data required');
    const entityId = typeof data.entityId === 'string' ? data.entityId : '';
    const { books } = loadBooks(ctx, entityId);
    if (books.framework !== 'ru') fail('UNSUPPORTED', 'leases are only supported for ru books');
    const out = createLease(ctx, buildLease(ctx, books, data, op.id));
    return { status: 'applied', entity: out };
  },
  output: leaseOut,
});

// ======================= CHANGE4 §4: migration =======================
// Contracts of the previous version get `version: 1` in place; postedThrough is derived on read. No seq, change
// journal or audit is written, so these contracts reach `GET H/changes` only with their next change.
registerMigration('lease-version', () => {
  if (!get("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fo_leases'")) return;
  for (const r of all<{ hid: string; id: string; data: string }>('SELECT hid, id, data FROM fo_leases')) {
    const l = JSON.parse(r.data);
    if (!l || typeof l !== 'object' || Number.isSafeInteger(l.version)) continue;
    l.version = 1;
    run('UPDATE fo_leases SET data = ? WHERE hid = ? AND id = ?', JSON.stringify(l), r.hid, r.id);
  }
});
