/** CHANGE3.md — lessee leases (ФСБУ 25/2018): contract, schedule, liability, modification, posting, backup. ru books only. */
import crypto from 'node:crypto';
import { hidTables, q, schemaHooks } from '../../db.js';
import { ApiError, notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import { created, type Router } from '../../http/router.js';
import { registerEntity, snapshotHooks, syncHandlers, type ReadCtx, type WriteCtx } from '../../core/registry.js';
import { recordChange } from '../../core/mutate.js';
import { isObj, requireObj, UUID_RE } from '../../core/validate.js';
import { isDate } from '../../core/dates.js';
import { isLeaf, isUnder, type ChartAccount, type EntryDraft, type EntryLine } from '../../lib/accounting.js';
import { convertAmount, crossRate } from '../../lib/fx.js';
import { initialLiability, leasePlan, liabilitySplit, paymentDates, type LeaseModCalc, type LeaseRow } from '../../lib/lease.js';
import { backupSections } from '../lifecycle/backup.js';
import { CONTROL_RE, cpLen, entityAllowed, lib } from './common.js';
import { entriesOf, fullChart, makeEntry, rateFn, requireBooks, type Books } from './index.js';

interface LeaseMod extends LeaseModCalc {
  date: string;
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
  modifications: LeaseMod[];
  /** undefined = recognition not posted; null = posted without entry. */
  recognitionEntryId?: string | null;
  /** row number → entry id (null = posted without entry). */
  posted: Record<string, string | null>;
  /** CHANGE4 §1: absent on leases created before CHANGE4 (= 1). */
  version?: number;
}

const modView = (m: LeaseMod) => ({
  date: m.date, payment: m.payment, annualRate: m.annualRate, termMonths: m.termMonths, liability: m.liability, difference: m.difference, entryId: m.entryId,
});

const leaseView = (l: Lease) => ({
  id: l.id, entityId: l.entityId, name: l.name, assetAccount: l.assetAccount, liabilityAccount: l.liabilityAccount, cashAccount: l.cashAccount,
  currency: l.currency, startDate: l.startDate, termMonths: l.termMonths, payment: l.payment, annualRate: l.annualRate,
  initialLiability: l.initialLiability, modifications: l.modifications.map(modView), version: l.version ?? 1, postedThrough: postedThrough(l),
});

/** CHANGE4 §1: date of the last posted position (recognition or schedule row), or null. */
function postedThrough(l: Lease): string | null {
  const ks = Object.keys(l.posted).map(Number);
  let last: string | null = l.recognitionEntryId === undefined ? null : l.startDate;
  if (ks.length) {
    const dates = paymentDates(l.startDate, Math.max(...ks));
    for (const k of ks) if (last === null || dates[k - 1] > last) last = dates[k - 1];
  }
  return last;
}

// ---------------------------------------------------------------- storage

function leasesOf(c: ReadCtx, entityId: string): Lease[] {
  return (q(c.db, 'SELECT data FROM fo_leases WHERE hid = ? AND entity_id = ? ORDER BY ord').all(c.hid, entityId) as Array<{ data: string }>).map(
    (r) => JSON.parse(r.data) as Lease,
  );
}

const insertLease = (c: WriteCtx, l: Lease): void => {
  q(c.db, 'INSERT INTO fo_leases(hid, entity_id, id, data) VALUES (?,?,?,?)').run(c.hid, l.entityId, l.id, JSON.stringify(l));
};
const updateLease = (c: WriteCtx, l: Lease): void => {
  q(c.db, 'UPDATE fo_leases SET data = ? WHERE hid = ? AND id = ?').run(JSON.stringify(l), c.hid, l.id);
};

/** CHANGE4 §1: records a lease change (seq, `ent`/history mirror for GET H/changes, audit, live) + before/after for snapshots. */
function recordLease(c: WriteCtx, l: Lease, action: 'create' | 'update', before: ReturnType<typeof leaseView> | null): void {
  const after = leaseView(l);
  const seq = recordChange(c, 'lease', l.id, action, before, after);
  q(c.db, 'INSERT INTO fo_lease_changes(hid, seq, id, before, after) VALUES (?,?,?,?,?)').run(
    c.hid, seq, l.id, before === null ? null : JSON.stringify(before), JSON.stringify(after),
  );
}

/** Creates a new lease (version 1) and records the `create` change. */
function createLease(c: WriteCtx, l: Lease): void {
  l.version = 1;
  insertLease(c, l);
  recordLease(c, l, 'create', null);
}

/** Saves a changed lease with version + 1 and records the `update` change. */
function saveLeaseChange(c: WriteCtx, l: Lease, before: ReturnType<typeof leaseView>): void {
  l.version = (l.version ?? 1) + 1;
  updateLease(c, l);
  recordLease(c, l, 'update', before);
}

/** Books of a lease route: entity/books 404, fr → 422 UNSUPPORTED. */
function ruBooks(c: ReadCtx, id: string): Books {
  const b = requireBooks(c, id);
  if (b.framework !== 'ru') throw new ApiError('UNSUPPORTED', 'leases are supported for ru books only');
  return b;
}

function findLease(c: ReadCtx, b: Books, lid: string): Lease {
  const l = leasesOf(c, b.entityId).find((x) => x.id === lid);
  if (!l) throw notFound('lease not found');
  return l;
}

// ---------------------------------------------------------------- validation

const okName = (v: unknown): v is string => typeof v === 'string' && cpLen(v) >= 1 && cpLen(v) <= 100 && !CONTROL_RE.test(v) && !v.includes('|');
const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;
const okTerm = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 600;
const okPayment = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const okRate = (v: unknown): v is string => typeof v === 'string' && RATE_RE.test(v);

const currencyOfAccount = (chart: ChartAccount[], code: string, bookCurrency: string): string =>
  chart.find((a) => a.code === code)?.currency ?? bookCurrency;

function validateLease(body: Record<string, any>, b: Books, chart: ChartAccount[]) {
  const codes = chart.map((a) => a.code);
  const leafUnder = (v: unknown, roots: string[]): v is string =>
    typeof v === 'string' && codes.includes(v) && roots.some((r) => isUnder('ru', v, r)) && isLeaf('ru', v, codes);
  const { name, assetAccount, liabilityAccount, cashAccount, startDate, termMonths, payment, annualRate } = body;
  if (!okName(name)) throw validation('name must be 1–100 characters without "|" or control characters', { field: 'name' });
  if (!leafUnder(assetAccount, ['01'])) throw validation('assetAccount must be a leaf account under 01', { field: 'assetAccount' });
  if (!leafUnder(liabilityAccount, ['76'])) throw validation('liabilityAccount must be a leaf account under 76', { field: 'liabilityAccount' });
  if (!leafUnder(cashAccount, ['51', '52'])) throw validation('cashAccount must be a leaf account under 51 or 52', { field: 'cashAccount' });
  const currency = currencyOfAccount(chart, liabilityAccount, b.currency);
  if (currencyOfAccount(chart, cashAccount, b.currency) !== currency) {
    throw validation('cashAccount currency must equal the lease currency', { field: 'cashAccount' });
  }
  if (!isDate(startDate)) throw validation('startDate must be YYYY-MM-DD', { field: 'startDate' });
  if (!okTerm(termMonths)) throw validation('termMonths must be an integer 1–600', { field: 'termMonths' });
  if (!okPayment(payment)) throw validation('payment must be an integer > 0', { field: 'payment' });
  if (!okRate(annualRate)) throw validation('annualRate must match ^\\d{1,2}(\\.\\d{1,4})?$', { field: 'annualRate' });
  return { name, assetAccount, liabilityAccount, cashAccount, currency, startDate, termMonths, payment, annualRate };
}

// ---------------------------------------------------------------- computation

type Rate = ReturnType<typeof rateFn>;

const rouCostOf = (l: Lease, b: Books, rate: Rate): number =>
  lib(() => convertAmount(l.initialLiability, crossRate(rate, l.currency, b.currency, l.startDate)));

const planOf = (l: Lease, rouCost: number) => leasePlan(l, rouCost, l.modifications);

function scheduleView(c: ReadCtx, b: Books, l: Lease) {
  const rouCost = rouCostOf(l, b, rateFn(c));
  const rows = planOf(l, rouCost).rows.map((r) => ({ ...r, entryId: l.posted[String(r.n)] ?? null }));
  return { currency: l.currency, initialLiability: l.initialLiability, rouCost, rows };
}

const pieceDate = (d: string): string => d.replace(/-/g, '');

/** A line in currency V on `account` (CHANGE2 §3): currency subaccount → V/amountV/book amount; otherwise a books-currency line. */
function vLine(account: string, side: 'D' | 'C', amountV: number, book: number, label: string, l: Lease, b: Books, chart: ChartAccount[]): EntryLine {
  const cur = currencyOfAccount(chart, account, b.currency);
  const isV = cur !== b.currency;
  return {
    account, debit: side === 'D' ? book : 0, credit: side === 'C' ? book : 0, label, partnerId: null,
    currency: isV ? cur : b.currency, currencyAmount: isV ? amountV : book,
  };
}

function bookLine(account: string, side: 'D' | 'C', amount: number, label: string, b: Books): EntryLine {
  return { account, debit: side === 'D' ? amount : 0, credit: side === 'C' ? amount : 0, label, partnerId: null, currency: b.currency, currencyAmount: amount };
}

function checkLeaves(lines: EntryLine[], codes: string[]): void {
  for (const x of lines) {
    if (!isLeaf('ru', x.account, codes)) throw new ApiError('ACCOUNT_NOT_LEAF', `account ${x.account} is not a leaf`, { account: x.account });
  }
}

// ---------------------------------------------------------------- posting (§4)

interface Candidate {
  ord: number;
  lease: Lease;
  date: string;
  /** 0 = recognition. */
  k: number;
}

function postLeases(c: WriteCtx, b: Books, through: string) {
  const leases = leasesOf(c, b.entityId);
  const cands: Candidate[] = [];
  leases.forEach((l, ord) => {
    if (l.recognitionEntryId === undefined && l.startDate <= through) cands.push({ ord, lease: l, date: l.startDate, k: 0 });
    const n = l.modifications.length ? l.modifications[l.modifications.length - 1].termMonths : l.termMonths;
    paymentDates(l.startDate, n).forEach((d, i) => {
      if (d <= through && !(String(i + 1) in l.posted)) cands.push({ ord, lease: l, date: d, k: i + 1 });
    });
  });
  cands.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.ord - y.ord || x.k - y.k));
  // rates, in posting order
  const rate = rateFn(c);
  const rou = new Map<Lease, number>();
  const ks = cands.map((x) => {
    if (!rou.has(x.lease)) rou.set(x.lease, rouCostOf(x.lease, b, rate));
    return x.k === 0 ? null : lib(() => crossRate(rate, x.lease.currency, b.currency, x.date));
  });
  const chart = fullChart(c, b);
  const codes = chart.map((a) => a.code);
  const plans = new Map<Lease, LeaseRow[]>();
  const drafts: Array<EntryDraft | null> = cands.map((x, i) => {
    const l = x.lease;
    const rouCost = rou.get(l) as number;
    if (x.k === 0) {
      const label = `Признание аренды ${l.name}`;
      const lines = rouCost > 0 ? [bookLine(l.assetAccount, 'D', rouCost, label, b), vLine(l.liabilityAccount, 'C', l.initialLiability, rouCost, label, l, b, chart)] : [];
      return lines.length ? { date: x.date, journal: 'OD', label, pieceRef: `LS${pieceDate(x.date)}`, lines } : null;
    }
    if (!plans.has(l)) plans.set(l, planOf(l, rouCost).rows);
    const row = (plans.get(l) as LeaseRow[])[x.k - 1];
    const k = ks[i]!;
    const label = `Аренда ${l.name} ${x.k}`;
    const ib = convertAmount(row.interest, k);
    const pb = convertAmount(row.payment, k);
    const lines: EntryLine[] = [];
    if (ib !== 0) lines.push(bookLine('91.02', 'D', ib, label, b), vLine(l.liabilityAccount, 'C', row.interest, ib, label, l, b, chart));
    if (pb !== 0) lines.push(vLine(l.liabilityAccount, 'D', row.payment, pb, label, l, b, chart), vLine(l.cashAccount, 'C', row.payment, pb, label, l, b, chart));
    if (row.depreciation !== 0) lines.push(bookLine('91.02', 'D', row.depreciation, label, b), bookLine('02', 'C', row.depreciation, label, b));
    return lines.length ? { date: x.date, journal: 'OD', label, pieceRef: `LS${pieceDate(x.date)}`, lines } : null;
  });
  for (const d of drafts) if (d) checkLeaves(d.lines, codes);
  for (const d of drafts) {
    if (d && b.closedYears.includes(Number(d.date.slice(0, 4)))) throw new ApiError('YEAR_CLOSED', 'year is closed');
  }
  const existing = entriesOf(c, b.entityId);
  const befores = new Map<Lease, ReturnType<typeof leaseView>>();
  for (const x of cands) if (!befores.has(x.lease)) befores.set(x.lease, leaseView(x.lease));
  const out = [];
  for (let i = 0; i < cands.length; i++) {
    const d = drafts[i];
    const e = d ? makeEntry(c, b.entityId, d, existing, null) : null;
    if (e) out.push(e);
    const x = cands[i];
    if (x.k === 0) x.lease.recognitionEntryId = e ? e.id : null;
    else x.lease.posted[String(x.k)] = e ? e.id : null;
  }
  // CHANGE4 §1: one change per lease, in creation order, after all entries
  for (const l of leases) if (befores.has(l)) saveLeaseChange(c, l, befores.get(l)!);
  return out;
}

// ---------------------------------------------------------------- modification (§3)

function modifyLease(c: WriteCtx, b: Books, l: Lease, body: Record<string, any>): Lease {
  const { date, payment, annualRate, termMonths } = body;
  if (!isDate(date)) throw validation('date must be YYYY-MM-DD', { field: 'date' });
  if (!okPayment(payment)) throw validation('payment must be an integer > 0', { field: 'payment' });
  if (!okRate(annualRate)) throw validation('annualRate must match ^\\d{1,2}(\\.\\d{1,4})?$', { field: 'annualRate' });
  if (!okTerm(termMonths)) throw validation('termMonths must be an integer 1–600', { field: 'termMonths' });
  const n = l.modifications.length ? l.modifications[l.modifications.length - 1].termMonths : l.termMonths;
  const dates = paymentDates(l.startDate, n);
  const j = dates.indexOf(date) + 1;
  if (j < 1 || j >= n) throw validation('date must be a payment date d_j with j < n', { field: 'date' });
  if (termMonths <= j) throw validation('termMonths must exceed the number of elapsed payments', { field: 'termMonths' });
  const postedRows = Object.keys(l.posted).map(Number);
  if (l.recognitionEntryId === undefined || postedRows.length !== j || postedRows.some((k) => k < 1 || k > j)) {
    throw new ApiError('LEASE_PERIODS', 'exactly rows 1…j must be posted');
  }
  const rate = rateFn(c);
  const rouCost = rouCostOf(l, b, rate);
  const k = lib(() => crossRate(rate, l.currency, b.currency, date));
  const plan = planOf(l, rouCost);
  const closingJ = plan.rows[j - 1].closing;
  const liability = initialLiability(payment, annualRate, termMonths - j);
  const difference = liability - closingJ + 0;
  const bookDifference = convertAmount(Math.abs(difference), k);
  const before = leaseView(l);
  const mod: LeaseMod = { date, payment, annualRate, termMonths, liability, difference, bookDifference, j, entryId: null };
  if (bookDifference > 0) {
    const chart = fullChart(c, b);
    const label = `Модификация аренды ${l.name}`;
    const lines: EntryLine[] = [];
    if (difference > 0) {
      lines.push(bookLine(l.assetAccount, 'D', bookDifference, label, b), vLine(l.liabilityAccount, 'C', Math.abs(difference), bookDifference, label, l, b, chart));
    } else {
      const ca = plan.carryingAt(j);
      const toAsset = Math.max(0, Math.min(bookDifference, ca));
      lines.push(vLine(l.liabilityAccount, 'D', Math.abs(difference), bookDifference, label, l, b, chart));
      if (toAsset > 0) lines.push(bookLine(l.assetAccount, 'C', toAsset, label, b));
      if (bookDifference - toAsset > 0) lines.push(bookLine('91.01', 'C', bookDifference - toAsset, label, b));
    }
    checkLeaves(lines, chart.map((a) => a.code));
    if (b.closedYears.includes(Number(date.slice(0, 4)))) throw new ApiError('YEAR_CLOSED', 'year is closed');
    mod.entryId = makeEntry(c, b.entityId, { date, journal: 'OD', label, pieceRef: `LM${pieceDate(date)}`, lines }, entriesOf(c, b.entityId), null).id;
  }
  l.modifications.push(mod);
  saveLeaseChange(c, l, before);
  return l;
}

// ---------------------------------------------------------------- backup (§5)

function restoreLeases(c: WriteCtx, items: unknown[], idMap: Map<string, string>): void {
  const bad = (): never => {
    throw validation('bad lease in backup');
  };
  const entry = (v: unknown): string | null => {
    if (v === null || v === undefined) return null;
    const id = typeof v === 'string' ? idMap.get(v) : undefined;
    if (!id) throw validation('dangling entryId in leases');
    return id;
  };
  for (const it of items) {
    if (!isObj(it) || typeof it.id !== 'string' || typeof it.entityId !== 'string') bad();
    const o = it as Record<string, any>;
    const entityId = idMap.get(o.entityId);
    if (!entityId) throw validation('dangling entityId in leases');
    if (!okName(o.name) || !isDate(o.startDate) || !okTerm(o.termMonths) || !okPayment(o.payment) || !okRate(o.annualRate)) bad();
    for (const f of ['assetAccount', 'liabilityAccount', 'cashAccount', 'currency']) if (typeof o[f] !== 'string') bad();
    if (!Number.isSafeInteger(o.initialLiability) || !Array.isArray(o.modifications) || !Array.isArray(o.posted)) bad();
    const modifications: LeaseMod[] = (o.modifications as unknown[]).map((m) => {
      if (!isObj(m)) return bad();
      const x = m as Record<string, any>;
      if (!isDate(x.date) || !okPayment(x.payment) || !okRate(x.annualRate) || !okTerm(x.termMonths)) bad();
      for (const f of ['liability', 'difference', 'bookDifference', 'j']) if (!Number.isSafeInteger(x[f])) bad();
      return {
        date: x.date, payment: x.payment, annualRate: x.annualRate, termMonths: x.termMonths, liability: x.liability, difference: x.difference,
        bookDifference: x.bookDifference, j: x.j, entryId: entry(x.entryId),
      };
    });
    const posted: Record<string, string | null> = {};
    for (const p of o.posted as unknown[]) {
      if (!isObj(p) || !Number.isInteger((p as any).n)) bad();
      posted[String((p as any).n)] = entry((p as any).entryId);
    }
    const l: Lease = {
      id: crypto.randomUUID(), entityId, name: o.name, assetAccount: o.assetAccount, liabilityAccount: o.liabilityAccount, cashAccount: o.cashAccount,
      currency: o.currency, startDate: o.startDate, termMonths: o.termMonths, payment: o.payment, annualRate: o.annualRate,
      initialLiability: o.initialLiability, modifications, posted,
    };
    if (isObj(o.recognition)) l.recognitionEntryId = entry(o.recognition.entryId);
    createLease(c, l);
    idMap.set(o.id, l.id);
  }
}

// ---------------------------------------------------------------- module wiring

export function initLeases(): void {
  schemaHooks.push(
    `CREATE TABLE IF NOT EXISTS fo_leases(ord INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT NOT NULL, entity_id TEXT NOT NULL,
      id TEXT NOT NULL UNIQUE, data TEXT NOT NULL)`,
    'CREATE INDEX IF NOT EXISTS fo_leases_ent ON fo_leases(hid, entity_id, ord)',
  );
  schemaHooks.push(
    `CREATE TABLE IF NOT EXISTS fo_lease_changes(hid TEXT NOT NULL, seq INTEGER NOT NULL, id TEXT NOT NULL, before TEXT, after TEXT NOT NULL,
      PRIMARY KEY(hid, seq))`,
    'CREATE INDEX IF NOT EXISTS fo_lease_changes_id ON fo_lease_changes(hid, id, seq)',
  );
  hidTables.push('fo_leases', 'fo_lease_changes');
  // CHANGE4: `lease` in GET H/changes / audit; sync create only; never undoable
  registerEntity({
    type: 'lease',
    syncable: true,
    undoable: false,
    mergeFields: [],
    normalizeCreate() {
      throw validation('lease is created via its own routes');
    },
    normalizeUpdate() {
      throw validation('lease cannot be updated');
    },
    visible: (c, o) => entityAllowed(c, o.entityId),
  });
  syncHandlers.set('lease', { apply: syncApply, current: (c, id) => {
    const l = visibleLease(c, id);
    return l ? leaseView(l) : null;
  } });
  snapshotHooks.push((c, seq, snap) => {
    snap.leases = snapshotLeases(c, seq);
  });
  backupSections.push({
    name: 'leases',
    order: 560,
    dump: (c) =>
      (q(c.db, 'SELECT data FROM fo_leases WHERE hid = ? ORDER BY ord').all(c.hid) as Array<{ data: string }>).map((r) => {
        const l = JSON.parse(r.data) as Lease;
        return {
          ...leaseView(l),
          modifications: l.modifications.map((m) => ({ ...modView(m), bookDifference: m.bookDifference, j: m.j })),
          recognition: l.recognitionEntryId === undefined ? null : { entryId: l.recognitionEntryId },
          posted: Object.entries(l.posted).map(([n, entryId]) => ({ n: Number(n), entryId })),
        };
      }),
    restore: restoreLeases,
  });
}

// ---------------------------------------------------------------- sync (CHANGE4 §2), snapshot (§1)

const newLease = (b: Books, v: ReturnType<typeof validateLease>, id: string): Lease => ({
  id, entityId: b.entityId, ...v, initialLiability: initialLiability(v.payment, v.annualRate, v.termMonths), modifications: [], posted: {},
});

function idTaken(c: ReadCtx, id: string): boolean {
  return !!q(c.db, 'SELECT 1 AS x FROM ent WHERE hid = ? AND id = ? LIMIT 1').get(c.hid, id) || !!q(c.db, 'SELECT 1 AS x FROM fo_leases WHERE id = ?').get(id);
}

function visibleLease(c: ReadCtx, id: unknown): Lease | null {
  if (typeof id !== 'string') return null;
  const r = q(c.db, 'SELECT data FROM fo_leases WHERE hid = ? AND id = ?').get(c.hid, id) as { data: string } | undefined;
  const l = r ? (JSON.parse(r.data) as Lease) : null;
  return l && entityAllowed(c, l.entityId) ? l : null;
}

function syncApply(c: WriteCtx, op: { action: string; id?: string; data?: any }) {
  if (op.action !== 'create') throw validation('leases can only be created via sync');
  const d = op.data;
  if (!isObj(d)) throw validation('data must be an object');
  if (typeof d.entityId !== 'string') throw notFound('entity not found');
  const b = ruBooks(c, d.entityId);
  if (typeof op.id !== 'string' || !UUID_RE.test(op.id)) throw validation('id must be a UUID');
  const v = validateLease(d, b, fullChart(c, b));
  if (idTaken(c, op.id)) throw new ApiError('ID_TAKEN', 'id already taken');
  const l = newLease(b, v, op.id);
  createLease(c, l);
  return leaseView(l);
}

/** GET H/snapshot `leases`: state right after change `seq`; leases without recorded changes (pre-CHANGE4) — current state. */
function snapshotLeases(c: ReadCtx, seq: number): unknown[] {
  const leases = (q(c.db, 'SELECT id, data FROM fo_leases WHERE hid = ? ORDER BY ord').all(c.hid) as Array<{ id: string; data: string }>);
  const out: unknown[] = [];
  for (const r of leases) {
    const l = JSON.parse(r.data) as Lease;
    if (!entityAllowed(c, l.entityId)) continue;
    const last = q(c.db, 'SELECT after FROM fo_lease_changes WHERE hid = ? AND id = ? AND seq <= ? ORDER BY seq DESC LIMIT 1').get(c.hid, r.id, seq) as
      | { after: string }
      | undefined;
    if (last) {
      out.push(JSON.parse(last.after));
      continue;
    }
    const next = q(c.db, 'SELECT before FROM fo_lease_changes WHERE hid = ? AND id = ? AND seq > ? ORDER BY seq LIMIT 1').get(c.hid, r.id, seq) as
      | { before: string | null }
      | undefined;
    if (!next) out.push(leaseView(l));
    else if (next.before !== null) out.push(JSON.parse(next.before));
  }
  return out;
}

export function registerLeases(r: Router, E: string): void {
  r.post(
    `${E}/leases`,
    (ctx: Ctx) => {
      const body = requireObj(ctx.body);
      const l = ctx.write((c) => {
        const b = ruBooks(c, ctx.params.id);
        const v = validateLease(body, b, fullChart(c, b));
        const lease = newLease(b, v, crypto.randomUUID());
        createLease(c, lease);
        return lease;
      });
      return created(leaseView(l));
    },
    { minRole: 'editor' },
  );
  r.get(`${E}/leases`, (ctx: Ctx) => {
    const c = ctx.rc();
    const b = ruBooks(c, ctx.params.id);
    return leasesOf(c, b.entityId).map(leaseView);
  });
  r.post(
    `${E}/leases/post`,
    (ctx: Ctx) => {
      const body = isObj(ctx.body) ? ctx.body : {};
      return ctx.write((c) => {
        const b = ruBooks(c, ctx.params.id);
        if (!isDate(body.through)) throw validation('through must be YYYY-MM-DD', { field: 'through' });
        return { entries: postLeases(c, b, body.through) };
      });
    },
    { minRole: 'editor' },
  );
  r.get(`${E}/leases/:lid`, (ctx: Ctx) => {
    const c = ctx.rc();
    const b = ruBooks(c, ctx.params.id);
    return leaseView(findLease(c, b, ctx.params.lid));
  });
  r.get(`${E}/leases/:lid/schedule`, (ctx: Ctx) => {
    const c = ctx.rc();
    const b = ruBooks(c, ctx.params.id);
    return scheduleView(c, b, findLease(c, b, ctx.params.lid));
  });
  r.get(`${E}/leases/:lid/liability`, (ctx: Ctx) => {
    const c = ctx.rc();
    const b = ruBooks(c, ctx.params.id);
    const l = findLease(c, b, ctx.params.lid);
    const date = ctx.query.date;
    if (!isDate(date)) throw validation('date must be YYYY-MM-DD', { field: 'date' });
    const s = scheduleView(c, b, l);
    return { currency: l.currency, ...liabilitySplit(s.rows, l.initialLiability, l.startDate, date) };
  });
  r.post(
    `${E}/leases/:lid/modify`,
    (ctx: Ctx) => {
      const body = isObj(ctx.body) ? ctx.body : {};
      const l = ctx.write((c) => {
        const b = ruBooks(c, ctx.params.id);
        return modifyLease(c, b, findLease(c, b, ctx.params.lid), body);
      });
      return leaseView(l);
    },
    { minRole: 'editor' },
  );
}
