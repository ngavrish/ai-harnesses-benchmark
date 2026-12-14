/**
 * CHANGE.md №1 — dividends through the ownership chain (withholding at source, automatic entries),
 * fixed assets with depreciation schedules / runs, their backup parts, and the entity residence migration.
 */
import { db, registerSchema } from '../db.js';
import { route, ok } from '../http.js';
import { ApiError, fail, invalid, notFound } from '../lib/errors.js';
import { Frac, ZERO } from '../lib/frac.js';
import { addDays, addMonth, isInt, isObj, isValidDate, lastDayOfMonth, reqDate, uuid, type Obj } from '../lib/validate.js';
import { requireOwner, requireWriter, type Ctx } from '../context.js';
import { listEnt, loadEnt } from '../store.js';
import { addBackupPart, addInUse } from '../hooks.js';
import {
  addBooksInUse, chartOf, entriesOf, insertEntry, leafSet, loadBooks, reqBooks, reqText, rootOf, yearClosed,
  type Books, type Framework, type Line,
} from './accounting.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS fo_assets (hid TEXT NOT NULL, id TEXT NOT NULL, entity_id TEXT NOT NULL, data TEXT NOT NULL, ord INTEGER NOT NULL,
  PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS fo_assets_ent ON fo_assets(hid, entity_id, ord);
CREATE TABLE IF NOT EXISTS fo_depr_posted (hid TEXT NOT NULL, asset_id TEXT NOT NULL, period TEXT NOT NULL, entry_id TEXT,
  PRIMARY KEY (hid, asset_id, period));
CREATE TABLE IF NOT EXISTS fo_dividends (hid TEXT NOT NULL, id TEXT NOT NULL, entity_id TEXT NOT NULL, framework TEXT NOT NULL,
  date TEXT NOT NULL, data TEXT NOT NULL, ord INTEGER NOT NULL, PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS fo_dividends_ent ON fo_dividends(hid, entity_id, date, ord);
`);

const MIGRATION_KEY = 'migration.residence.v1';

/** R(x): integer, half up */
const R = (x: Frac): number => Number(x.roundHalfUp());
/** Rr(x): whole roubles (multiples of 100 kopecks), half up */
const Rr = (x: Frac): number => Number(x.div(100).roundHalfUp()) * 100;

/** "25.5000" -> "25.5", "100.0000" -> "100" */
function pctString(f: Frac): string {
  const s = f.toFixed(4, 'up');
  return s.replace(/0+$/, '').replace(/\.$/, '');
}

const nextOrd = (table: string, hid: string): number =>
  (db().get<{ o: number | null }>(`SELECT MAX(ord) AS o FROM ${table} WHERE hid = ?`, hid)!.o ?? 0) + 1;

// ------------------------------------------------------------------ fixed assets

interface Asset {
  id: string;
  entityId: string;
  name: string;
  account: string;
  cost: number;
  inServiceDate: string;
  usefulLifeMonths: number;
}

interface Period {
  period: string;
  date: string;
  amount: number;
  cumulative: number;
  netBookValue: number;
}

/** pure depreciation schedule of an asset under the books' framework */
export function schedule(a: Pick<Asset, 'cost' | 'inServiceDate' | 'usefulLifeMonths'>, fw: Framework): Period[] {
  const n = a.usefulLifeMonths;
  const y = +a.inServiceDate.slice(0, 4), m = +a.inServiceDate.slice(5, 7), d = +a.inServiceDate.slice(8, 10);
  const marks: { period: string; date: string; c: number }[] = [];
  let N: number;
  if (fw === 'ru') {
    N = n;
    const first = addMonth(a.inServiceDate.slice(0, 7), 1);
    for (let k = 1; k <= n; k++) {
      const month = addMonth(first, k - 1);
      marks.push({ period: month, date: lastDayOfMonth(month), c: k });
    }
  } else {
    N = 30 * n;
    const s = 30 * (m - 1) + Math.min(d, 30) - 1;
    let c = Math.min(360 - s, N);
    let year = y;
    for (;;) {
      const yy = String(year).padStart(4, '0');
      marks.push({ period: yy, date: `${yy}-12-31`, c });
      if (c >= N) break;
      c = Math.min(c + 360, N);
      year++;
    }
  }
  const cost = BigInt(a.cost);
  const at = (c: number): number => R(new Frac(cost * BigInt(c), BigInt(N)));
  let prev = 0;
  return marks.map((x) => {
    const cum = at(x.c);
    const amount = cum - prev;
    prev = cum;
    return { period: x.period, date: x.date, amount, cumulative: cum, netBookValue: a.cost - cum };
  });
}

function assetsOf(hid: string, entityId: string): Asset[] {
  return db()
    .all<{ data: string }>('SELECT data FROM fo_assets WHERE hid = ? AND entity_id = ? ORDER BY ord', hid, entityId)
    .map((r) => JSON.parse(r.data));
}

function postedOf(hid: string, assetId: string): Map<string, string | null> {
  return new Map(
    db()
      .all<{ period: string; entry_id: string | null }>('SELECT period, entry_id FROM fo_depr_posted WHERE hid = ? AND asset_id = ?', hid, assetId)
      .map((r) => [r.period, r.entry_id]),
  );
}

function insertAsset(hid: string, a: Asset): void {
  db().run('INSERT INTO fo_assets (hid, id, entity_id, data, ord) VALUES (?, ?, ?, ?, ?)', hid, a.id, a.entityId, JSON.stringify(a), nextOrd('fo_assets', hid));
}

function createAsset(ctx: Ctx, id: string, body: unknown): Asset {
  requireWriter(ctx);
  const { books } = reqBooks(ctx, id);
  if (!isObj(body)) invalid('body must be an object');
  const name = reqText(body.name, 'name', 1, 100);
  const leaves = leafSet(chartOf(ctx.hid, books), books.framework);
  const root = books.framework === 'ru' ? '01' : '213';
  if (typeof body.account !== 'string' || !leaves.has(body.account) || rootOf(books.framework, body.account) !== root) {
    invalid(`account must be a leaf account under ${root}`);
  }
  if (!isInt(body.cost) || body.cost <= 0) invalid('cost must be an integer > 0');
  const inServiceDate = reqDate(body.inServiceDate, 'inServiceDate');
  if (!isInt(body.usefulLifeMonths) || body.usefulLifeMonths < 1 || body.usefulLifeMonths > 1200) invalid('usefulLifeMonths must be an integer 1..1200');
  const a: Asset = { id: uuid(), entityId: id, name, account: body.account, cost: body.cost, inServiceDate, usefulLifeMonths: body.usefulLifeMonths };
  insertAsset(ctx.hid, a);
  return a;
}

function assetSchedule(ctx: Ctx, id: string, aid: string): Obj[] {
  const { books } = reqBooks(ctx, id);
  const r = db().get<{ data: string }>('SELECT data FROM fo_assets WHERE hid = ? AND entity_id = ? AND id = ?', ctx.hid, id, aid);
  if (!r) notFound('fixed asset not found');
  const a: Asset = JSON.parse(r.data);
  const posted = postedOf(ctx.hid, a.id);
  return schedule(a, books.framework).map((p) => ({ ...p, entryId: posted.get(p.period) ?? null }));
}

function depreciate(ctx: Ctx, id: string, body: unknown): { entries: Obj[] } {
  requireWriter(ctx);
  const { books } = reqBooks(ctx, id);
  if (!isObj(body)) invalid('body must be an object');
  const through = reqDate(body.through, 'through');
  const fw = books.framework;
  const todo: { asset: Asset; p: Period }[] = [];
  for (const asset of assetsOf(ctx.hid, id)) {
    const posted = postedOf(ctx.hid, asset.id);
    for (const p of schedule(asset, fw)) if (p.date <= through && !posted.has(p.period)) todo.push({ asset, p });
  }
  // stable sort: by date, ties keep asset creation order
  todo.sort((x, y) => (x.p.date < y.p.date ? -1 : x.p.date > y.p.date ? 1 : 0));
  for (const t of todo) if (yearClosed(books, t.p.date)) fail('YEAR_CLOSED', 'year is closed');
  const [dr, cr] = fw === 'ru' ? ['91.02', '02'] : ['6811', '2813'];
  if (todo.some((t) => t.p.amount !== 0)) {
    const leaves = leafSet(chartOf(ctx.hid, books), fw);
    for (const acc of [dr, cr]) if (!leaves.has(acc)) throw new ApiError('ACCOUNT_NOT_LEAF', 'account is not a leaf', { account: acc });
  }
  const created: Obj[] = [];
  for (const { asset, p } of todo) {
    let entryId: string | null = null;
    if (p.amount !== 0) {
      const label = `${fw === 'ru' ? 'Амортизация' : 'Dotation'} ${asset.name} ${p.period}`;
      const e = insertEntry(ctx, {
        entityId: id, date: p.date, journal: 'OD', label, pieceRef: `AM${p.period.replace('-', '')}`, reversalOf: null,
        lines: [
          { account: dr, debit: p.amount, credit: 0, label, partnerId: null },
          { account: cr, debit: 0, credit: p.amount, label, partnerId: null },
        ],
      });
      created.push(e);
      entryId = e.id;
    }
    db().run('INSERT INTO fo_depr_posted (hid, asset_id, period, entry_id) VALUES (?, ?, ?, ?)', ctx.hid, asset.id, p.period, entryId);
  }
  return { entries: created };
}

// ------------------------------------------------------------------ dividends

interface Withholding {
  kind: string;
  rate: string;
  amount: number;
}

interface Recipient {
  entityId: string;
  percent: string;
  gross: number;
  withholding: Withholding[];
  net: number;
  basis: string[];
}

const NDFL_LIMIT = 240000000n;

/** T(x): 13 % up to the threshold, 15 % above it */
function ndflT(x: bigint): Frac {
  const low = x < NDFL_LIMIT ? x : NDFL_LIMIT;
  const high = x > NDFL_LIMIT ? x - NDFL_LIMIT : 0n;
  return new Frac(low * 13n, 100n).add(new Frac(high * 15n, 100n));
}

const pctOf = (gross: number, rate: string): number => R(Frac.parse(rate).mul(gross).div(100));
const simple = (kind: string, rate: string, gross: number): Withholding => ({ kind, rate, amount: pctOf(gross, rate) });

/** NDFL base B: gross of this recipient in earlier dividends of ru payers, same calendar year */
function ndflBase(hid: string, recipientId: string, year: string): bigint {
  let b = 0n;
  for (const r of db().all<{ data: string }>("SELECT data FROM fo_dividends WHERE hid = ? AND framework = 'ru' AND substr(date, 1, 4) = ? ORDER BY ord", hid, year)) {
    const d = JSON.parse(r.data);
    for (const x of d.recipients ?? []) if (x.entityId === recipientId) b += BigInt(x.gross);
  }
  return b;
}

const activeOn = (o: Obj, d: string): boolean => o.from <= d && (o.to === null || o.to === undefined || o.to >= d);

/** direct share of `ownerId` in `ownedId` ≥ 50 % on every day of [date − 365, date] */
function heldHalfAllYear(owns: Obj[], ownerId: string, ownedId: string, date: string): boolean {
  const mine = owns.filter((o) => o.ownerId === ownerId && o.ownedId === ownedId);
  for (let i = 365; i >= 0; i--) {
    const d = addDays(date, -i);
    let s = ZERO;
    for (const o of mine) if (activeOn(o, d)) s = s.add(Frac.parse(String(o.percent)));
    if (s.cmp(50) < 0) return false;
  }
  return true;
}

function withholdingFor(ctx: Ctx, fw: Framework, rec: Obj, gross: number, date: string, owns: Obj[], payerId: string): { withholding: Withholding[]; basis: string[] } {
  const individual = rec.type === 'individual';
  const res = rec.residence;
  if (fw === 'ru') {
    if (individual && res === 'RU') {
      const B = ndflBase(ctx.hid, rec.id, date.slice(0, 4));
      const total = B + BigInt(gross);
      const amount = Rr(ndflT(total)) - Rr(ndflT(B));
      const rate = total <= NDFL_LIMIT ? '13' : B >= NDFL_LIMIT ? '15' : '13/15';
      return { withholding: [{ kind: 'ndfl', rate, amount }], basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] };
    }
    if (individual) {
      return { withholding: [{ kind: 'ndfl', rate: '15', amount: Rr(new Frac(BigInt(gross) * 15n, 100n)) }], basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] };
    }
    if (res === 'RU') {
      if (heldHalfAllYear(owns, rec.id, payerId, date)) return { withholding: [{ kind: 'profit_tax', rate: '0', amount: 0 }], basis: ['НК РФ ст. 284 п. 3 пп. 1'] };
      return { withholding: [simple('profit_tax', '13', gross)], basis: ['НК РФ ст. 284 п. 3 пп. 2'] };
    }
    return { withholding: [simple('profit_tax', '15', gross)], basis: ['НК РФ ст. 284 п. 3 пп. 3'] };
  }
  if (individual && res === 'FR') {
    const social = +date.slice(0, 4) >= 2026 ? '18.6' : '17.2';
    return { withholding: [simple('pfnl', '12.8', gross), simple('social', social, gross)], basis: ['CGI art. 117 quater', 'CSS art. L136-8'] };
  }
  if (individual) return { withholding: [simple('wht', '12.8', gross)], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
  if (res === 'FR') return { withholding: [], basis: ['CGI art. 119 bis 2'] };
  return { withholding: [simple('wht', '25', gross)], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
}

/** credit balance (K − D) of the given builtin roots incl. sub-accounts on entries dated ≤ date */
function creditBalance(hid: string, b: Books, roots: string[], date: string): number {
  let s = 0;
  for (const e of entriesOf(hid, b.entityId)) {
    if (e.date > date) continue;
    for (const l of e.lines) {
      const r = rootOf(b.framework, l.account);
      if (r !== null && roots.includes(r)) s += l.credit - l.debit;
    }
  }
  return s;
}

interface Draft {
  books: Books;
  entityId: string;
  journal: string;
  label: string;
  lines: Line[];
}

function createDividend(ctx: Ctx, id: string, body: unknown): Obj {
  requireOwner(ctx);
  const { books } = reqBooks(ctx, id);
  // 1. body
  if (!isObj(body)) invalid('body must be an object');
  const date = reqDate(body.date, 'date');
  if (!isInt(body.amount) || body.amount <= 0) invalid('amount must be an integer > 0');
  const amount: number = body.amount;
  const pieceRef = reqText(body.pieceRef, 'pieceRef', 1, 50);
  const fw = books.framework;
  // 2. currency
  if (books.currency !== (fw === 'ru' ? 'RUB' : 'EUR')) fail('UNSUPPORTED', `${fw} dividends require ${fw === 'ru' ? 'RUB' : 'EUR'} books`);
  // 3. year (fr)
  if (fw === 'fr' && +date.slice(0, 4) < 2025) fail('UNSUPPORTED_YEAR', 'year is not supported');
  // 4. recipients
  const owns = listEnt(ctx.hid, 'ownership').filter((o) => o.ownedId === id);
  const shares = new Map<string, Frac>();
  for (const o of owns) if (activeOn(o, date)) shares.set(o.ownerId, (shares.get(o.ownerId) ?? ZERO).add(Frac.parse(String(o.percent))));
  if (shares.size === 0) fail('NO_OWNERS', 'entity has no owners on date');
  const ownerIds = [...shares.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const grossOf = new Map(ownerIds.map((oid) => [oid, R(shares.get(oid)!.mul(amount).div(100))]));
  const totalGross = ownerIds.reduce((s, oid) => s + grossOf.get(oid)!, 0);
  // 5. distributable profit
  const available = creditBalance(ctx.hid, books, fw === 'ru' ? ['84'] : ['120', '106'], date);
  if (totalGross > available) throw new ApiError('INSUFFICIENT_PROFIT', 'insufficient distributable profit', { available });
  // 6. residence
  const ents = new Map<string, Obj>();
  for (const oid of ownerIds) {
    const e = loadEnt(ctx.hid, 'entity', oid);
    if (!e) notFound('owner entity not found');
    ents.set(oid, e);
  }
  for (const oid of ownerIds) {
    const r = ents.get(oid)!.residence;
    if (r === undefined || r === null) throw new ApiError('RESIDENCE_REQUIRED', 'recipient residence required', { entityId: oid });
  }
  const recipients: Recipient[] = ownerIds.map((oid) => {
    const gross = grossOf.get(oid)!;
    const w = withholdingFor(ctx, fw, ents.get(oid)!, gross, date, owns, id);
    const net = gross - w.withholding.reduce((s, x) => s + x.amount, 0);
    return { entityId: oid, percent: pctString(shares.get(oid)!), gross, withholding: w.withholding, net, basis: w.basis };
  });
  // 7. closed years (payer, then recipients that get an entry)
  if (yearClosed(books, date)) fail('YEAR_CLOSED', 'year is closed');
  const recBooks: { rec: Recipient; books: Books }[] = [];
  for (const rec of recipients) {
    if (ents.get(rec.entityId)!.type === 'individual' || rec.net <= 0) continue;
    const rb = loadBooks(ctx.hid, rec.entityId);
    if (!rb || rb.currency !== books.currency) continue;
    if (yearClosed(rb, date)) fail('YEAR_CLOSED', 'recipient year is closed');
    recBooks.push({ rec, books: rb });
  }
  // entry drafts
  const L = (account: string, debit: number, credit: number, label: string, partnerId: string | null): Line => ({ account, debit, credit, label, partnerId });
  const settle = fw === 'ru' ? '75' : '457';
  const taxAcc = (kind: string): string => (fw === 'fr' ? '442' : kind === 'ndfl' ? '68.01' : '68.04');
  const drafts: Draft[] = [];
  {
    const label = fw === 'ru' ? 'Начисление дивидендов' : 'Distribution de dividendes';
    const lines: Line[] = [];
    if (fw === 'ru') lines.push(L('84', totalGross, 0, label, null));
    else {
      const d120 = Math.min(totalGross, Math.max(0, creditBalance(ctx.hid, books, ['120'], date)));
      lines.push(L('120', d120, 0, label, null), L('106', totalGross - d120, 0, label, null));
    }
    for (const rec of recipients) lines.push(L(settle, 0, rec.gross, label, rec.entityId));
    for (const rec of recipients) {
      for (const w of rec.withholding) {
        if (w.amount <= 0) continue;
        lines.push(L(settle, w.amount, 0, label, rec.entityId), L(taxAcc(w.kind), 0, w.amount, label, null));
      }
    }
    drafts.push({ books, entityId: id, journal: 'OD', label, lines });
  }
  {
    const label = fw === 'ru' ? 'Выплата дивидендов' : 'Paiement de dividendes';
    const lines: Line[] = [];
    let totalNet = 0;
    for (const rec of recipients) {
      if (rec.net <= 0) continue;
      lines.push(L(settle, rec.net, 0, label, rec.entityId));
      totalNet += rec.net;
    }
    lines.push(L(fw === 'ru' ? '51' : '512', 0, totalNet, label, null));
    drafts.push({ books, entityId: id, journal: 'BQ', label, lines });
  }
  for (const { rec, books: rb } of recBooks) {
    const label = rb.framework === 'ru' ? 'Дивиденды получены' : 'Dividendes reçus';
    drafts.push({
      books: rb, entityId: rec.entityId, journal: 'BQ', label,
      lines: [L(rb.framework === 'ru' ? '51' : '512', rec.net, 0, label, null), L(rb.framework === 'ru' ? '91.01' : '761', 0, rec.net, label, id)],
    });
  }
  for (const dr of drafts) dr.lines = dr.lines.filter((l) => l.debit !== 0 || l.credit !== 0);
  // 8. leaves, in line order
  const leafCache = new Map<string, Set<string>>();
  for (const dr of drafts) {
    let leaves = leafCache.get(dr.entityId);
    if (!leaves) leafCache.set(dr.entityId, (leaves = new Set(leafSet(chartOf(ctx.hid, dr.books), dr.books.framework).keys())));
    for (const l of dr.lines) if (!leaves.has(l.account)) throw new ApiError('ACCOUNT_NOT_LEAF', 'account is not a leaf', { account: l.account });
  }
  // write
  const entryIds: string[] = [];
  for (const dr of drafts) {
    if (dr.lines.length === 0) continue;
    entryIds.push(insertEntry(ctx, { entityId: dr.entityId, date, journal: dr.journal, label: dr.label, pieceRef, lines: dr.lines, reversalOf: null }).id);
  }
  const totalWithholding = recipients.reduce((s, r) => s + r.withholding.reduce((t, w) => t + w.amount, 0), 0);
  const out = {
    id: uuid(), entityId: id, date, amount, pieceRef, recipients,
    totalGross, totalWithholding, totalNet: recipients.reduce((s, r) => s + r.net, 0), entryIds,
  };
  insertDividend(ctx.hid, out, fw);
  return out;
}

function insertDividend(hid: string, d: Obj, fw: Framework): void {
  db().run(
    'INSERT INTO fo_dividends (hid, id, entity_id, framework, date, data, ord) VALUES (?, ?, ?, ?, ?, ?, ?)',
    hid, d.id, d.entityId, fw, d.date, JSON.stringify(d), nextOrd('fo_dividends', hid),
  );
}

function listDividends(ctx: Ctx, id: string): Obj[] {
  reqBooks(ctx, id);
  return db()
    .all<{ data: string }>('SELECT data FROM fo_dividends WHERE hid = ? AND entity_id = ? ORDER BY date, ord', ctx.hid, id)
    .map((r) => JSON.parse(r.data));
}

// ------------------------------------------------------------------ hooks: IN_USE + backup

addInUse('entity', (ctx, id) => {
  const d = db();
  return (
    !!d.get('SELECT 1 FROM fo_assets WHERE hid = ? AND entity_id = ? LIMIT 1', ctx.hid, id) ||
    !!d.get('SELECT 1 FROM fo_dividends WHERE hid = ? AND entity_id = ? LIMIT 1', ctx.hid, id) ||
    !!d.get("SELECT 1 FROM fo_dividends v, json_each(v.data, '$.recipients') r WHERE v.hid = ? AND json_extract(r.value, '$.entityId') = ? LIMIT 1", ctx.hid, id)
  );
});

addBooksInUse(
  (hid, entityId) =>
    !!db().get('SELECT 1 FROM fo_assets WHERE hid = ? AND entity_id = ? LIMIT 1', hid, entityId) ||
    !!db().get('SELECT 1 FROM fo_dividends WHERE hid = ? AND entity_id = ? LIMIT 1', hid, entityId),
);

function entryMapper(ctx: Ctx): (id: unknown) => string | null {
  const m = ctx.scratch.get('entryIdMap') as Map<string, string> | undefined;
  return (id) => (typeof id === 'string' ? m?.get(id) ?? null : null);
}

addBackupPart({
  key: 'fixedAssets',
  export(ctx) {
    return db()
      .all<{ data: string }>('SELECT data FROM fo_assets WHERE hid = ? ORDER BY ord', ctx.hid)
      .map((r) => {
        const a: Asset = JSON.parse(r.data);
        const posted = db().all<{ period: string; entry_id: string | null }>(
          'SELECT period, entry_id FROM fo_depr_posted WHERE hid = ? AND asset_id = ? ORDER BY period', ctx.hid, a.id,
        );
        return { ...a, posted: posted.map((p) => ({ period: p.period, entryId: p.entry_id })) };
      });
  },
  import(ctx, data, map) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) invalid('fixedAssets must be an array');
    const entry = entryMapper(ctx);
    for (const x of data) {
      if (!isObj(x) || typeof x.account !== 'string' || !isInt(x.cost) || x.cost <= 0 ||
        !isValidDate(x.inServiceDate) || !isInt(x.usefulLifeMonths) || x.usefulLifeMonths < 1 || x.usefulLifeMonths > 1200) {
        invalid('invalid fixed asset');
      }
      const name = reqText(x.name, 'name', 1, 100);
      const entityId = map(x.entityId);
      if (!entityId) invalid('fixed asset entity not found');
      if (!loadBooks(ctx.hid, entityId)) invalid('fixed asset entity has no books');
      const a: Asset = {
        id: uuid(), entityId, name, account: x.account, cost: x.cost, inServiceDate: x.inServiceDate, usefulLifeMonths: x.usefulLifeMonths,
      };
      insertAsset(ctx.hid, a);
      for (const p of Array.isArray(x.posted) ? x.posted : []) {
        if (!isObj(p) || typeof p.period !== 'string') invalid('invalid posted period');
        db().run('INSERT OR IGNORE INTO fo_depr_posted (hid, asset_id, period, entry_id) VALUES (?, ?, ?, ?)', ctx.hid, a.id, p.period, entry(p.entryId));
      }
    }
  },
});

addBackupPart({
  key: 'dividends',
  export(ctx) {
    return db().all<{ data: string }>('SELECT data FROM fo_dividends WHERE hid = ? ORDER BY ord', ctx.hid).map((r) => JSON.parse(r.data));
  },
  import(ctx, data, map) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) invalid('dividends must be an array');
    const entry = entryMapper(ctx);
    for (const x of data) {
      if (!isObj(x) || !isValidDate(x.date) || !isInt(x.amount) || !Array.isArray(x.recipients) || !Array.isArray(x.entryIds)) invalid('invalid dividend');
      const entityId = map(x.entityId);
      if (!entityId) invalid('dividend entity not found');
      const b = loadBooks(ctx.hid, entityId);
      if (!b) invalid('dividend payer has no books');
      const d = {
        ...x,
        id: uuid(),
        entityId,
        recipients: x.recipients.map((r: unknown) => {
          if (!isObj(r) || typeof r.entityId !== 'string' || !isInt(r.gross) || !isInt(r.net)) invalid('invalid dividend recipient');
          return { ...r, entityId: map(r.entityId) };
        }),
        entryIds: x.entryIds.map((e: unknown) => entry(e)),
      };
      insertDividend(ctx.hid, d, b.framework);
    }
  },
});

// ------------------------------------------------------------------ migration

/** previous-version DATA_DIR: set `residence` from books framework, touching only ent.data (no version/seq/hist/audit) */
export function migrate(): void {
  const d = db();
  d.immediate(() => {
    if (d.get('SELECT 1 FROM meta WHERE k = ?', MIGRATION_KEY)) return;
    const rows = d.all<{ hid: string; id: string; data: string }>("SELECT hid, id, data FROM ent WHERE type = 'entity' AND deleted = 0 AND data IS NOT NULL");
    for (const r of rows) {
      const o: Obj = JSON.parse(r.data);
      if ('residence' in o) continue;
      const b = d.get<{ framework: string }>('SELECT framework FROM acc_books WHERE hid = ? AND entity_id = ?', r.hid, r.id);
      const residence = b?.framework === 'ru' ? 'RU' : b?.framework === 'fr' ? 'FR' : null;
      const { version, ...rest } = o;
      d.run("UPDATE ent SET data = ? WHERE hid = ? AND type = 'entity' AND id = ?", JSON.stringify({ ...rest, residence, version }), r.hid, r.id);
    }
    d.run('INSERT INTO meta (k, v) VALUES (?, ?)', MIGRATION_KEY, '1');
  });
}

// ------------------------------------------------------------------ routes

export function register(): void {
  const E = '/api/households/:hid/entities/:id';
  route('POST', `${E}/fixed-assets`, (r) => ok(createAsset(r.ctx, r.params.id, r.body), 201));
  route('GET', `${E}/fixed-assets`, (r) => {
    reqBooks(r.ctx, r.params.id);
    return ok(assetsOf(r.ctx.hid, r.params.id));
  });
  route('GET', `${E}/fixed-assets/:aid/schedule`, (r) => ok(assetSchedule(r.ctx, r.params.id, r.params.aid)));
  route('POST', `${E}/depreciation`, (r) => ok(depreciate(r.ctx, r.params.id, r.body)));
  route('POST', `${E}/dividends`, (r) => ok(createDividend(r.ctx, r.params.id, r.body), 201));
  route('GET', `${E}/dividends`, (r) => ok(listDividends(r.ctx, r.params.id)));
}
