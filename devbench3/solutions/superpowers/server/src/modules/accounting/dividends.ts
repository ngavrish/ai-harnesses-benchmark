/** CHANGE.md §3, §5 — dividends: withholding at source, payer/recipient postings, backup section. Registered from office.ts. */
import crypto from 'node:crypto';
import { hidTables, q, schemaHooks } from '../../db.js';
import { ApiError, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import { created, type Router } from '../../http/router.js';
import type { ReadCtx, WriteCtx } from '../../core/registry.js';
import { listEntities } from '../../core/store.js';
import { isObj, requireObj } from '../../core/validate.js';
import { isDate } from '../../core/dates.js';
import { activeOwnerships, isLeaf, isUnder, type EntryDraft, type EntryLine, type Framework } from '../../lib/accounting.js';
import { frWithholding, grossOf, heldAtLeast50, ruWithholding, sumPercents, type RecipientTax, type Withholding } from '../../lib/dividends.js';
import { backupSections } from '../lifecycle/backup.js';
import { CONTROL_RE, cpLen, lib } from './common.js';
import { entriesOf, fullChart, makeEntry, readBooks, requireBooks, type Books } from './index.js';

interface Recipient {
  entityId: string;
  percent: string;
  gross: number;
  withholding: Withholding[];
  net: number;
  basis: string[];
}

/** Stored object = API object. */
export interface Dividend {
  id: string;
  entityId: string;
  date: string;
  amount: number;
  pieceRef: string;
  recipients: Recipient[];
  totalGross: number;
  totalWithholding: number;
  totalNet: number;
  entryIds: string[];
}

interface Ownership {
  ownerId: string;
  ownedId: string;
  percent: string;
  from: string;
  to: string | null;
}

const CURRENCY: Record<Framework, string> = { ru: 'RUB', fr: 'EUR' };

const ACC = {
  ru: { partner: '75', bank: '51', income: '91.01', tax: { ndfl: '68.01', profit_tax: '68.04' } as Record<string, string> },
  fr: { partner: '457', bank: '512', income: '761', tax: {} as Record<string, string> },
} as const;
const taxAccount = (fw: Framework, kind: Withholding['kind']): string => (fw === 'ru' ? ACC.ru.tax[kind] : '442');

const LABELS: Record<Framework, { accrue: string; pay: string; received: string }> = {
  ru: { accrue: 'Начисление дивидендов', pay: 'Выплата дивидендов', received: 'Дивиденды получены' },
  fr: { accrue: 'Distribution de dividendes', pay: 'Paiement de dividendes', received: 'Dividendes reçus' },
};

const okPieceRef = (v: unknown): v is string => typeof v === 'string' && cpLen(v) >= 1 && cpLen(v) <= 50 && !CONTROL_RE.test(v) && !v.includes('|');

// ---------------------------------------------------------------- storage

function dividendsOf(c: ReadCtx, entityId: string): Dividend[] {
  return (q(c.db, 'SELECT data FROM fo_dividends WHERE hid = ? AND entity_id = ? ORDER BY date, ord').all(c.hid, entityId) as Array<{ data: string }>).map(
    (r) => JSON.parse(r.data) as Dividend,
  );
}

/** All dividends of the household in creation order. */
function allDividends(c: ReadCtx): Dividend[] {
  return (q(c.db, 'SELECT data FROM fo_dividends WHERE hid = ? ORDER BY ord').all(c.hid) as Array<{ data: string }>).map((r) => JSON.parse(r.data) as Dividend);
}

function insertDividend(c: WriteCtx, d: Dividend): void {
  q(c.db, 'INSERT INTO fo_dividends(hid, entity_id, id, date, data) VALUES (?,?,?,?,?)').run(c.hid, d.entityId, d.id, d.date, JSON.stringify(d));
}

// ---------------------------------------------------------------- computation

/** Credit balance (C − D) of lines dated ≤ date on accounts under any of `bases`. */
function creditBalance(c: ReadCtx, b: Books, date: string, bases: string[]): number {
  let s = 0;
  for (const e of entriesOf(c, b.entityId)) {
    if (e.date > date) continue;
    for (const l of e.lines) if (bases.some((base) => isUnder(b.framework, l.account, base))) s += l.credit - l.debit;
  }
  return s;
}

/** Σ gross received by `recipientId` from earlier dividends of `ru` payers of this household dated in `year`. */
function priorGross(c: ReadCtx, recipientId: string, year: string): number {
  const ruPayer = new Map<string, boolean>();
  let s = 0;
  for (const d of allDividends(c)) {
    if (d.date.slice(0, 4) !== year) continue;
    if (!ruPayer.has(d.entityId)) ruPayer.set(d.entityId, readBooks(c, d.entityId)?.framework === 'ru');
    if (!ruPayer.get(d.entityId)) continue;
    for (const r of d.recipients) if (r.entityId === recipientId) s += r.gross;
  }
  return s;
}

function parseBody(body: Record<string, any>): { date: string; amount: number; pieceRef: string } {
  const { date, amount, pieceRef } = body;
  if (!isDate(date)) throw validation('date must be YYYY-MM-DD', { field: 'date' });
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) throw validation('amount must be an integer > 0', { field: 'amount' });
  if (!okPieceRef(pieceRef)) throw validation('pieceRef must be 1–50 characters without "|" or control characters', { field: 'pieceRef' });
  return { date, amount, pieceRef };
}

interface Posting {
  books: Books;
  draft: EntryDraft;
}

function createDividend(c: WriteCtx, payerId: string, rawBody: unknown): Dividend {
  const b = requireBooks(c, payerId);
  const { date, amount, pieceRef } = parseBody(requireObj(rawBody));
  const fw = b.framework;
  if (b.currency !== CURRENCY[fw]) throw new ApiError('UNSUPPORTED', `${fw} books must be in ${CURRENCY[fw]}`);
  const year = Number(date.slice(0, 4));
  if (fw === 'fr' && year < 2025) throw new ApiError('UNSUPPORTED_YEAR', 'dividends for fr books are supported from 2025');

  // recipients: direct owners on date, grouped by ownerId (string order)
  const edges = (listEntities(c.db, c.hid, 'ownership') as Ownership[]).filter((o) => o.ownedId === payerId);
  const byOwner = new Map<string, string[]>();
  for (const o of activeOwnerships(edges, date)) byOwner.set(o.ownerId, [...(byOwner.get(o.ownerId) ?? []), o.percent]);
  if (byOwner.size === 0) throw new ApiError('NO_OWNERS', 'the entity has no owners on this date');
  const owners = [...byOwner.keys()].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)).map((ownerId) => {
    const percent = sumPercents(byOwner.get(ownerId)!);
    return { ownerId, percent, gross: lib(() => grossOf(amount, percent)) };
  });
  const totalGross = owners.reduce((s, o) => s + o.gross, 0);

  const available = creditBalance(c, b, date, fw === 'ru' ? ['84'] : ['120', '106']);
  if (totalGross > available) throw new ApiError('INSUFFICIENT_PROFIT', 'not enough distributable profit', { available });

  const entities = new Map((listEntities(c.db, c.hid, 'entity') as any[]).map((e) => [e.id as string, e]));
  for (const o of owners) {
    if ((entities.get(o.ownerId)?.residence ?? null) === null) {
      throw new ApiError('RESIDENCE_REQUIRED', 'recipient has no tax residence', { entityId: o.ownerId });
    }
  }

  const recipients: Recipient[] = owners.map((o) => {
    const ent = entities.get(o.ownerId);
    const individual = ent.type === 'individual';
    const residence = ent.residence as string;
    const tax: RecipientTax =
      fw === 'ru'
        ? ruWithholding({
            individual,
            residence,
            gross: o.gross,
            priorGross: individual && residence === 'RU' ? priorGross(c, o.ownerId, date.slice(0, 4)) : 0,
            heldHalf365: heldAtLeast50(edges.filter((e) => e.ownerId === o.ownerId), date),
          })
        : frWithholding({ individual, residence, gross: o.gross, year });
    const wh = tax.withholding.reduce((s, w) => s + w.amount, 0);
    return { entityId: o.ownerId, percent: o.percent, gross: o.gross, withholding: tax.withholding, net: o.gross - wh, basis: tax.basis };
  });
  const totalWithholding = recipients.reduce((s, r) => s + r.withholding.reduce((t, w) => t + w.amount, 0), 0);
  const totalNet = totalGross - totalWithholding;

  // drafts
  const acc = ACC[fw];
  const L = LABELS[fw];
  const ln = (account: string, debit: number, credit: number, label: string, partnerId: string | null = null): EntryLine => ({
    account, debit, credit, label, partnerId,
  });
  const nonZero = (lines: EntryLine[]) => lines.filter((l) => l.debit !== 0 || l.credit !== 0);
  const postings: Posting[] = [];
  const add = (books: Books, journal: 'OD' | 'BQ', label: string, lines: EntryLine[]) => {
    const ls = nonZero(lines);
    if (ls.length > 0) postings.push({ books, draft: { date, journal, label, pieceRef, lines: ls } });
  };

  const l1: EntryLine[] = [];
  if (fw === 'ru') {
    l1.push(ln('84', totalGross, 0, L.accrue));
  } else {
    const on120 = Math.min(totalGross, Math.max(0, creditBalance(c, b, date, ['120'])));
    l1.push(ln('120', on120, 0, L.accrue), ln('106', totalGross - on120, 0, L.accrue));
  }
  for (const r of recipients) l1.push(ln(acc.partner, 0, r.gross, L.accrue, r.entityId));
  for (const r of recipients) {
    for (const w of r.withholding) {
      if (w.amount <= 0) continue;
      l1.push(ln(acc.partner, w.amount, 0, L.accrue, r.entityId), ln(taxAccount(fw, w.kind), 0, w.amount, L.accrue));
    }
  }
  add(b, 'OD', L.accrue, l1);
  add(b, 'BQ', L.pay, [...recipients.map((r) => ln(acc.partner, r.net, 0, L.pay, r.entityId)), ln(acc.bank, 0, totalNet, L.pay)]);

  for (const r of recipients) {
    if (entities.get(r.entityId).type === 'individual' || r.net <= 0) continue;
    const rb = readBooks(c, r.entityId);
    if (!rb || rb.currency !== b.currency) continue;
    const ra = ACC[rb.framework];
    const lab = LABELS[rb.framework].received;
    add(rb, 'BQ', lab, [ln(ra.bank, r.net, 0, lab), ln(ra.income, 0, r.net, lab, payerId)]);
  }

  // YEAR_CLOSED: payer always; recipients that get an entry
  const closed = (bk: Books) => bk.closedYears.includes(year);
  if (closed(b) || postings.some((p) => closed(p.books))) throw new ApiError('YEAR_CLOSED', 'year is closed');

  // leaves, in line order across all entries
  const charts = new Map<string, string[]>();
  for (const p of postings) {
    if (!charts.has(p.books.entityId)) charts.set(p.books.entityId, fullChart(c, p.books).map((x) => x.code));
    const codes = charts.get(p.books.entityId)!;
    for (const l of p.draft.lines) {
      if (!isLeaf(p.books.framework, l.account, codes)) throw new ApiError('ACCOUNT_NOT_LEAF', `account ${l.account} is not a leaf`, { account: l.account });
    }
  }

  const existing = new Map<string, ReturnType<typeof entriesOf>>();
  const entryIds: string[] = [];
  for (const p of postings) {
    const id = p.books.entityId;
    if (!existing.has(id)) existing.set(id, entriesOf(c, id));
    entryIds.push(makeEntry(c, id, p.draft, existing.get(id)!, null).id);
  }

  const d: Dividend = {
    id: crypto.randomUUID(),
    entityId: payerId,
    date,
    amount,
    pieceRef,
    recipients,
    totalGross,
    totalWithholding,
    totalNet,
    entryIds,
  };
  insertDividend(c, d);
  return d;
}

// ---------------------------------------------------------------- backup

function restoreDividends(c: WriteCtx, items: unknown[], idMap: Map<string, string>): void {
  const bad = (): never => {
    throw validation('bad dividend in backup');
  };
  const map = (id: unknown, what: string): string => {
    const v = typeof id === 'string' ? idMap.get(id) : undefined;
    if (!v) throw validation(`dangling ${what} in dividends`);
    return v;
  };
  const int = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
  for (const it of items) {
    if (!isObj(it) || typeof it.id !== 'string' || !isDate(it.date) || !int(it.amount) || !okPieceRef(it.pieceRef)) bad();
    const o = it as Record<string, any>;
    if (!Array.isArray(o.recipients) || !Array.isArray(o.entryIds)) bad();
    if (!int(o.totalGross) || !int(o.totalWithholding) || !int(o.totalNet)) bad();
    const recipients: Recipient[] = o.recipients.map((r: unknown) => {
      if (!isObj(r) || typeof r.percent !== 'string' || !int(r.gross) || !int(r.net) || !Array.isArray(r.withholding) || !Array.isArray(r.basis)) bad();
      const x = r as Record<string, any>;
      const withholding = x.withholding.map((w: unknown) => {
        if (!isObj(w) || typeof w.kind !== 'string' || typeof w.rate !== 'string' || !int(w.amount)) bad();
        const y = w as Record<string, any>;
        return { kind: y.kind, rate: y.rate, amount: y.amount } as Withholding;
      });
      if (!x.basis.every((s: unknown) => typeof s === 'string')) bad();
      return { entityId: map(x.entityId, 'recipient entityId'), percent: x.percent, gross: x.gross, withholding, net: x.net, basis: [...x.basis] };
    });
    const d: Dividend = {
      id: crypto.randomUUID(),
      entityId: map(o.entityId, 'entityId'),
      date: o.date,
      amount: o.amount,
      pieceRef: o.pieceRef,
      recipients,
      totalGross: o.totalGross,
      totalWithholding: o.totalWithholding,
      totalNet: o.totalNet,
      entryIds: o.entryIds.map((e: unknown) => map(e, 'entryId')),
    };
    insertDividend(c, d);
    idMap.set(o.id, d.id);
  }
}

// ---------------------------------------------------------------- module parts (called from office.ts)

export function initDividends(): void {
  schemaHooks.push(
    `CREATE TABLE IF NOT EXISTS fo_dividends(ord INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT NOT NULL, entity_id TEXT NOT NULL,
      id TEXT NOT NULL UNIQUE, date TEXT NOT NULL, data TEXT NOT NULL)`,
    'CREATE INDEX IF NOT EXISTS fo_dividends_ent ON fo_dividends(hid, entity_id, date, ord)',
  );
  hidTables.push('fo_dividends');
  backupSections.push({
    name: 'dividends',
    order: 560,
    dump: (c) => allDividends(c),
    restore: restoreDividends,
  });
}

export function registerDividends(r: Router, E: string): void {
  r.post(
    `${E}/dividends`,
    (ctx: Ctx) => {
      const body = ctx.body;
      return created(ctx.write((c) => createDividend(c, ctx.params.id, body)));
    },
    { minRole: 'owner' },
  );
  r.get(`${E}/dividends`, (ctx: Ctx) => {
    const c = ctx.rc();
    const b = requireBooks(c, ctx.params.id);
    return dividendsOf(c, b.entityId);
  });
}
