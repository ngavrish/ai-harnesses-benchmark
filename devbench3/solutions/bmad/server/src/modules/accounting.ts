/**
 * ACCOUNTING.md — entity books (ru / fr), chart of accounts, immutable entries, reversal, trial balance,
 * income statement, year closing, VAT, FEC export and consolidation.
 */
import { db, registerSchema } from '../db.js';
import { route, ok, type Req } from '../http.js';
import { ApiError, fail, forbidden, invalid, notFound } from '../lib/errors.js';
import { Frac, ONE } from '../lib/frac.js';
import { MissingRate, rateMissing, type RateTable } from '../lib/money.js';
import { rateTable } from '../reports.js';
import { cmpStr, isInt, isObj, isValidDate, reqCurrency, reqDate, reqInt, uuid, type Obj } from '../lib/validate.js';
import { entityVisible, requireOwner, requireWriter, today, type Ctx } from '../context.js';
import { listEnt, loadEnt } from '../store.js';
import { addBackupPart, addInUse } from '../hooks.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS acc_books (hid TEXT NOT NULL, entity_id TEXT NOT NULL, framework TEXT NOT NULL, currency TEXT NOT NULL,
  closed_years TEXT NOT NULL DEFAULT '[]', ord INTEGER NOT NULL, PRIMARY KEY (hid, entity_id));
CREATE TABLE IF NOT EXISTS acc_chart (hid TEXT NOT NULL, entity_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
  PRIMARY KEY (hid, entity_id, code));
CREATE TABLE IF NOT EXISTS acc_entries (hid TEXT NOT NULL, id TEXT NOT NULL, entity_id TEXT NOT NULL, year INTEGER NOT NULL,
  number INTEGER NOT NULL, date TEXT NOT NULL, journal TEXT NOT NULL, label TEXT NOT NULL, piece_ref TEXT NOT NULL, lines TEXT NOT NULL,
  valid_date TEXT NOT NULL, reversal_of TEXT, ord INTEGER NOT NULL, PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS acc_entries_ent ON acc_entries(hid, entity_id, date, number);
CREATE INDEX IF NOT EXISTS acc_entries_rev ON acc_entries(hid, reversal_of) WHERE reversal_of IS NOT NULL;
CREATE TABLE IF NOT EXISTS acc_chart_ccy (hid TEXT NOT NULL, entity_id TEXT NOT NULL, code TEXT NOT NULL, currency TEXT NOT NULL,
  PRIMARY KEY (hid, entity_id, code));
`);

export type Framework = 'ru' | 'fr';

export const BUILTIN: Record<Framework, Record<string, string>> = {
  ru: {
    '01': 'Основные средства',
    '02': 'Амортизация основных средств',
    '19': 'НДС по приобретённым ценностям',
    '41': 'Товары',
    '50': 'Касса',
    '51': 'Расчётные счета',
    '52': 'Валютные счета',
    '58': 'Финансовые вложения',
    '60': 'Расчёты с поставщиками и подрядчиками',
    '62': 'Расчёты с покупателями и заказчиками',
    '66': 'Расчёты по краткосрочным кредитам и займам',
    '67': 'Расчёты по долгосрочным кредитам и займам',
    '68.01': 'НДФЛ',
    '68.02': 'НДС',
    '68.04': 'Налог на прибыль',
    '70': 'Расчёты с персоналом по оплате труда',
    '75': 'Расчёты с учредителями',
    '76': 'Расчёты с разными дебиторами и кредиторами',
    '80': 'Уставный капитал',
    '84': 'Нераспределённая прибыль (непокрытый убыток)',
    '90.01': 'Выручка',
    '90.02': 'Себестоимость продаж',
    '90.03': 'НДС',
    '91.01': 'Прочие доходы',
    '91.02': 'Прочие расходы',
    '99': 'Прибыли и убытки',
  },
  fr: {
    '101': 'Capital',
    '106': 'Réserves',
    '120': "Résultat de l'exercice (bénéfice)",
    '129': "Résultat de l'exercice (perte)",
    '1515': 'Provisions pour pertes de change',
    '164': 'Emprunts auprès des établissements de crédit',
    '211': 'Terrains',
    '213': 'Constructions',
    '261': 'Titres de participation',
    '2813': 'Amortissements des constructions',
    '401': 'Fournisseurs',
    '411': 'Clients',
    '421': 'Personnel - rémunérations dues',
    '442': "Contributions, impôts et taxes recouvrés pour le compte de l'État",
    '44566': 'TVA sur autres biens et services',
    '44571': 'TVA collectée',
    '455': 'Associés - comptes courants',
    '457': 'Associés - dividendes à payer',
    '476': 'Différence de conversion - Actif',
    '477': 'Différence de conversion - Passif',
    '512': 'Banques',
    '530': 'Caisse',
    '606': 'Achats non stockés de matière et fournitures',
    '613': 'Locations',
    '622': "Rémunérations d'intermédiaires et honoraires",
    '641': 'Rémunérations du personnel',
    '661': "Charges d'intérêts",
    '666': 'Pertes de change financières',
    '6811': 'Dotations aux amortissements sur immobilisations incorporelles et corporelles',
    '6865': 'Dotations aux provisions financières',
    '706': 'Prestations de services',
    '761': 'Produits de participations',
    '766': 'Gains de change financiers',
  },
};

/** CHANGE2 §2: builtin parents allowed for currency sub-accounts */
const CCY_PARENTS: Record<Framework, string[]> = { ru: ['52', '58', '60', '62', '66', '67', '76'], fr: ['164', '401', '411', '455', '512'] };

const JOURNALS = ['AC', 'VE', 'BQ', 'OD'];
const JOURNAL_LIB: Record<string, string> = { AC: 'Achats', VE: 'Ventes', BQ: 'Banque', OD: 'Opérations diverses', CL: 'Clôture' };
const TEXT_RE = /^[^|\x00-\x1f\x7f]*$/;

export interface Books {
  entityId: string;
  framework: Framework;
  currency: string;
  closedYears: number[];
}

export interface Line {
  account: string;
  debit: number;
  credit: number;
  label: string;
  partnerId: string | null;
  /** CHANGE2 §3: line currency (books currency unless on a currency sub-account) */
  currency?: string;
  /** CHANGE2 §3: amount in `currency` (debit or credit for book-currency lines) */
  currencyAmount?: number;
}

export interface Entry {
  id: string;
  entityId: string;
  number: number;
  date: string;
  journal: string;
  label: string;
  pieceRef: string;
  lines: Line[];
  validDate: string;
  reversalOf: string | null;
}

// ---- storage helpers

export function loadBooks(hid: string, entityId: string): Books | null {
  const r = db().get<{ framework: Framework; currency: string; closed_years: string }>(
    'SELECT framework, currency, closed_years FROM acc_books WHERE hid = ? AND entity_id = ?', hid, entityId,
  );
  return r ? { entityId, framework: r.framework, currency: r.currency, closedYears: JSON.parse(r.closed_years) } : null;
}

interface EntryRow {
  id: string;
  entity_id: string;
  number: number;
  date: string;
  journal: string;
  label: string;
  piece_ref: string;
  lines: string;
  valid_date: string;
  reversal_of: string | null;
}

function rowToEntry(r: EntryRow): Entry {
  return {
    id: r.id, entityId: r.entity_id, number: r.number, date: r.date, journal: r.journal, label: r.label, pieceRef: r.piece_ref,
    lines: JSON.parse(r.lines), validDate: r.valid_date, reversalOf: r.reversal_of,
  };
}

export function entriesOf(hid: string, entityId: string): Entry[] {
  return db()
    .all<EntryRow>('SELECT * FROM acc_entries WHERE hid = ? AND entity_id = ? ORDER BY date, number', hid, entityId)
    .map(rowToEntry);
}

/** stored line shape; lines without `currency` default to the books currency and their own amount */
export function withCurrency(l: Line, bookCurrency: string): Line {
  const has = typeof l.currency === 'string';
  return {
    account: l.account, debit: l.debit, credit: l.credit, label: l.label, partnerId: l.partnerId,
    currency: has ? l.currency : bookCurrency,
    currencyAmount: has && isInt(l.currencyAmount) ? l.currencyAmount : l.debit + l.credit,
  };
}

export function insertEntry(ctx: Ctx, e: Omit<Entry, 'id' | 'number' | 'validDate'> & { id?: string; number?: number; validDate?: string }): Entry {
  const d = db();
  const year = +e.date.slice(0, 4);
  const number = e.number ?? (d.get<{ n: number | null }>('SELECT MAX(number) AS n FROM acc_entries WHERE hid = ? AND entity_id = ? AND year = ?', ctx.hid, e.entityId, year)!.n ?? 0) + 1;
  const ord = (d.get<{ o: number | null }>('SELECT MAX(ord) AS o FROM acc_entries WHERE hid = ?', ctx.hid)!.o ?? 0) + 1;
  const books = loadBooks(ctx.hid, e.entityId);
  const entry: Entry = {
    id: e.id ?? uuid(), entityId: e.entityId, number, date: e.date, journal: e.journal, label: e.label, pieceRef: e.pieceRef,
    lines: books ? e.lines.map((l) => withCurrency(l, books.currency)) : e.lines, validDate: e.validDate ?? today(ctx), reversalOf: e.reversalOf,
  };
  d.run(
    `INSERT INTO acc_entries (hid, id, entity_id, year, number, date, journal, label, piece_ref, lines, valid_date, reversal_of, ord)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ctx.hid, entry.id, entry.entityId, year, number, entry.date, entry.journal, entry.label, entry.pieceRef, JSON.stringify(entry.lines),
    entry.validDate, entry.reversalOf, ord,
  );
  return entry;
}

// ---- chart helpers

export interface ChartAccount {
  code: string;
  name: string;
  custom: boolean;
  /** CHANGE2 §2: present only on currency sub-accounts */
  currency?: string;
}

/** currency sub-accounts of an entity: code → currency */
export function ccyAccounts(hid: string, entityId: string): Map<string, string> {
  return new Map(
    db()
      .all<{ code: string; currency: string }>('SELECT code, currency FROM acc_chart_ccy WHERE hid = ? AND entity_id = ?', hid, entityId)
      .map((r) => [r.code, r.currency]),
  );
}

export function chartOf(hid: string, b: Books): ChartAccount[] {
  const out: ChartAccount[] = Object.entries(BUILTIN[b.framework]).map(([code, name]) => ({ code, name, custom: false }));
  const ccy = ccyAccounts(hid, b.entityId);
  for (const r of db().all<{ code: string; name: string }>('SELECT code, name FROM acc_chart WHERE hid = ? AND entity_id = ?', hid, b.entityId)) {
    const c = ccy.get(r.code);
    out.push(c === undefined ? { code: r.code, name: r.name, custom: true } : { code: r.code, name: r.name, custom: true, currency: c });
  }
  return out.sort((a, b2) => cmpStr(a.code, b2.code));
}

/** CHANGE2 §1: k(X→Y, D) = rate(X, D) / rate(Y, D), exact; X = Y → 1 without lookup. Missing → the currency checked first (X, then Y). */
export function crossRate(table: RateTable, x: string, y: string, date: string): Frac | { missing: string } {
  if (x === y) return ONE;
  const rx = table.get(x, date);
  if (rx === null) return { missing: x };
  const ry = table.get(y, date);
  if (ry === null) return { missing: y };
  return new Frac(rx, ry);
}

/** k(X→Y, D) or 422 RATE_MISSING */
export function reqCrossRate(table: RateTable, x: string, y: string, date: string): Frac {
  const k = crossRate(table, x, y, date);
  if (!(k instanceof Frac)) rateMissing(k.missing, date);
  return k;
}

/** R(x): integer, half away from zero */
export const roundAway = (x: Frac): number => Number(x.roundHalfAway());

/** builtin parent/root of a code (null if none) */
export function rootOf(fw: Framework, code: string): string | null {
  const builtin = BUILTIN[fw];
  if (fw === 'ru') {
    let c = code;
    while (c) {
      if (c in builtin) return c;
      const i = c.lastIndexOf('.');
      if (i < 0) return null;
      c = c.slice(0, i);
    }
    return null;
  }
  let best: string | null = null;
  for (const k of Object.keys(builtin)) if (code.startsWith(k) && (best === null || k.length > best.length)) best = k;
  return best;
}

function parentOf(fw: Framework, code: string): string | null {
  if (fw === 'ru') {
    const i = code.lastIndexOf('.');
    return i < 0 ? null : code.slice(0, i);
  }
  if (code in BUILTIN.fr) return null;
  return rootOf('fr', code);
}

export function leafSet(chart: ChartAccount[], fw: Framework): Map<string, ChartAccount> {
  const parents = new Set<string>();
  for (const a of chart) if (a.custom) {
    const p = parentOf(fw, a.code);
    if (p) parents.add(p);
  }
  const m = new Map<string, ChartAccount>();
  for (const a of chart) if (!parents.has(a.code)) m.set(a.code, a);
  return m;
}

// ---- access helpers

export function reqEntity(ctx: Ctx, id: string): Obj {
  const e = loadEnt(ctx.hid, 'entity', id);
  if (!e || !entityVisible(ctx, id)) notFound('entity not found');
  return e;
}

export function reqBooks(ctx: Ctx, id: string): { entity: Obj; books: Books } {
  const entity = reqEntity(ctx, id);
  const books = loadBooks(ctx.hid, id);
  if (!books) notFound('no books for this entity');
  return { entity, books };
}

export function reqText(v: unknown, name: string, min: number, max: number): string {
  if (typeof v !== 'string' || v.length < min || v.length > max || !TEXT_RE.test(v)) invalid(`${name} must be ${min}..${max} chars without | or control characters`);
  return v;
}

function optDateQ(r: Req, name: string): string | null {
  const v = r.query.get(name);
  if (v === null || v === '') return null;
  if (!isValidDate(v)) invalid(`${name} must be YYYY-MM-DD`);
  return v;
}

function reqDateQ(r: Req, name: string): string {
  const v = optDateQ(r, name);
  if (v === null) invalid(`${name} is required`);
  return v;
}

function reqYearQ(v: string | null): number {
  if (v === null || !/^\d{4}$/.test(v)) invalid('year must be YYYY');
  return Number(v);
}

export function sirenValid(s: unknown): boolean {
  if (typeof s !== 'string' || !/^\d{9}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(s[8 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

// ---- books & chart

/** extra IN_USE checks blocking a framework/currency change of books (fixed assets, dividends) */
const booksInUse: ((hid: string, entityId: string) => boolean)[] = [];
export function addBooksInUse(fn: (hid: string, entityId: string) => boolean): void {
  booksInUse.push(fn);
}

function putBooks(ctx: Ctx, id: string, body: unknown): Books {
  requireOwner(ctx);
  const entity = reqEntity(ctx, id);
  if (!isObj(body)) invalid('body must be an object');
  const fw = body.framework;
  if (fw !== 'ru' && fw !== 'fr') invalid('framework must be ru or fr');
  const currency = reqCurrency(body.currency);
  if (entity.type === 'individual') invalid('books are not kept for individuals');
  if (fw === 'fr') {
    if (currency !== 'EUR') invalid('fr books must be in EUR');
    if (!sirenValid(entity.taxId)) fail('SIREN_INVALID', 'entity taxId must be a valid SIREN');
  }
  const prev = loadBooks(ctx.hid, id);
  const d = db();
  if (prev) {
    if (prev.framework !== fw || prev.currency !== currency) {
      if (d.get('SELECT 1 FROM acc_entries WHERE hid = ? AND entity_id = ? LIMIT 1', ctx.hid, id)) fail('IN_USE', 'books have entries');
      if (booksInUse.some((f) => f(ctx.hid, id))) fail('IN_USE', 'books have fixed assets, dividends or leases');
      if (prev.currency !== currency && prev.framework === fw && d.get('SELECT 1 FROM acc_chart_ccy WHERE hid = ? AND entity_id = ? AND currency = ? LIMIT 1', ctx.hid, id, currency)) {
        fail('IN_USE', 'a currency sub-account uses the new books currency');
      }
      if (prev.framework !== fw) {
        d.run('DELETE FROM acc_chart WHERE hid = ? AND entity_id = ?', ctx.hid, id);
        d.run('DELETE FROM acc_chart_ccy WHERE hid = ? AND entity_id = ?', ctx.hid, id);
      }
      d.run('UPDATE acc_books SET framework = ?, currency = ? WHERE hid = ? AND entity_id = ?', fw, currency, ctx.hid, id);
    }
    return { ...prev, framework: fw, currency };
  }
  const ord = (d.get<{ o: number | null }>('SELECT MAX(ord) AS o FROM acc_books WHERE hid = ?', ctx.hid)!.o ?? 0) + 1;
  d.run('INSERT INTO acc_books (hid, entity_id, framework, currency, closed_years, ord) VALUES (?, ?, ?, ?, ?, ?)', ctx.hid, id, fw, currency, '[]', ord);
  return { entityId: id, framework: fw, currency, closedYears: [] };
}

function accountHasEntries(hid: string, entityId: string, code: string): boolean {
  return !!db().get(
    "SELECT 1 FROM acc_entries e, json_each(e.lines) l WHERE e.hid = ? AND e.entity_id = ? AND json_extract(l.value, '$.account') = ? LIMIT 1",
    hid, entityId, code,
  );
}

function addChartAccount(ctx: Ctx, id: string, body: unknown): ChartAccount {
  requireWriter(ctx);
  const { books } = reqBooks(ctx, id);
  if (!isObj(body)) invalid('body must be an object');
  const code = body.code;
  const fw = books.framework;
  if (typeof code !== 'string' || !(fw === 'ru' ? /^\d{2}(\.\d{2})+$/ : /^\d+$/).test(code)) invalid('invalid account code');
  const name = reqText(body.name, 'name', 1, 100);
  let currency: string | null = null;
  if (body.currency !== undefined && body.currency !== null) {
    if (typeof body.currency !== 'string' || !/^[A-Z]{3}$/.test(body.currency)) invalid('currency must be three uppercase letters');
    if (body.currency === books.currency) invalid('currency must differ from the books currency');
    currency = body.currency;
  }
  const chart = chartOf(ctx.hid, books);
  if (chart.some((a) => a.code === code)) fail('DUPLICATE', 'account code taken');
  const parent = parentOf(fw, code);
  if (!parent || !(parent in BUILTIN[fw]) || (fw === 'fr' && code.length <= parent.length)) invalid('code must extend a builtin account');
  if (currency !== null && !CCY_PARENTS[fw].includes(parent)) invalid('currency sub-accounts are not allowed under this account');
  if (accountHasEntries(ctx.hid, id, parent)) fail('IN_USE', 'parent account has entries');
  db().run('INSERT INTO acc_chart (hid, entity_id, code, name) VALUES (?, ?, ?, ?)', ctx.hid, id, code, name);
  if (currency === null) return { code, name, custom: true };
  db().run('INSERT INTO acc_chart_ccy (hid, entity_id, code, currency) VALUES (?, ?, ?, ?)', ctx.hid, id, code, currency);
  return { code, name, custom: true, currency };
}

// ---- entries

export function yearClosed(b: Books, date: string): boolean {
  return b.closedYears.includes(+date.slice(0, 4));
}

function createEntry(ctx: Ctx, id: string, body: unknown): Entry {
  requireWriter(ctx);
  const { books } = reqBooks(ctx, id);
  if (!isObj(body)) invalid('body must be an object');
  const date = reqDate(body.date, 'date');
  if (typeof body.journal !== 'string' || !JOURNALS.includes(body.journal)) invalid('journal must be AC, VE, BQ or OD');
  const label = reqText(body.label, 'label', 1, 200);
  const pieceRef = reqText(body.pieceRef, 'pieceRef', 1, 50);
  if (!Array.isArray(body.lines) || body.lines.length < 2) invalid('at least two lines required');
  const leaves = leafSet(chartOf(ctx.hid, books), books.framework);
  const lines: Line[] = body.lines.map((l: unknown) => {
    if (!isObj(l)) invalid('line must be an object');
    if (typeof l.account !== 'string' || !leaves.has(l.account)) invalid('unknown or non-leaf account');
    const debit = l.debit === undefined ? 0 : l.debit;
    const credit = l.credit === undefined ? 0 : l.credit;
    if (!isInt(debit) || !isInt(credit) || debit < 0 || credit < 0) invalid('debit and credit must be integers >= 0');
    if ((debit > 0) === (credit > 0)) invalid('exactly one of debit/credit must be > 0');
    const ll = l.label === undefined || l.label === null ? label : reqText(l.label, 'line.label', 1, 200);
    let partnerId: string | null = null;
    if (l.partnerId !== undefined && l.partnerId !== null) {
      if (typeof l.partnerId !== 'string' || !l.partnerId) invalid('partnerId must be a string or null');
      if (l.partnerId === id) invalid('partnerId must be another entity');
      partnerId = l.partnerId;
    }
    return { account: l.account, debit, credit, label: ll, partnerId };
  });
  // CHANGE2 §3: lines on currency sub-accounts are given in the account currency V → book amounts R(amount × k(V→B, D))
  const ccy = ccyAccounts(ctx.hid, id);
  if (lines.some((l) => ccy.has(l.account))) {
    const table = rateTable(ctx);
    const ks = lines.map((l) => {
      const v = ccy.get(l.account);
      return v === undefined ? null : reqCrossRate(table, v, books.currency, date);
    });
    lines.forEach((l, i) => {
      const k = ks[i];
      if (k === null) return;
      const amount = l.debit + l.credit;
      const book = roundAway(k.mul(amount));
      lines[i] = { ...l, debit: l.debit > 0 ? book : 0, credit: l.credit > 0 ? book : 0, currency: ccy.get(l.account)!, currencyAmount: amount };
    });
    if (lines.some((l) => l.debit === 0 && l.credit === 0)) invalid('converted amount is zero');
  }
  for (const l of lines) if (l.partnerId !== null) reqEntity(ctx, l.partnerId);
  const diff = lines.reduce((s, l) => s + l.debit - l.credit, 0);
  if (diff !== 0) throw new ApiError('UNBALANCED', 'debits and credits differ', { difference: diff });
  if (yearClosed(books, date)) fail('YEAR_CLOSED', 'year is closed');
  return insertEntry(ctx, { entityId: id, date, journal: body.journal, label, pieceRef, lines, reversalOf: null });
}

function getEntry(ctx: Ctx, id: string, eid: string): Entry {
  reqBooks(ctx, id);
  const r = db().get<EntryRow>('SELECT * FROM acc_entries WHERE hid = ? AND entity_id = ? AND id = ?', ctx.hid, id, eid);
  if (!r) notFound('entry not found');
  return rowToEntry(r);
}

function reverseEntry(ctx: Ctx, id: string, eid: string, body: unknown): Entry {
  requireWriter(ctx);
  const { books } = reqBooks(ctx, id);
  const orig = getEntry(ctx, id, eid);
  if (!isObj(body)) invalid('body must be an object');
  const date = reqDate(body.date, 'date');
  if (db().get('SELECT 1 FROM acc_entries WHERE hid = ? AND reversal_of = ? LIMIT 1', ctx.hid, eid)) fail('ALREADY_REVERSED', 'entry already reversed');
  if (yearClosed(books, date)) fail('YEAR_CLOSED', 'year is closed');
  return insertEntry(ctx, {
    entityId: id,
    date,
    journal: orig.journal,
    label: `${books.framework === 'ru' ? 'Сторно' : 'Extourne'} ${orig.number}`,
    pieceRef: orig.pieceRef,
    lines: orig.lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })),
    reversalOf: orig.id,
  });
}

function listEntries(ctx: Ctx, id: string, r: Req): Entry[] {
  reqBooks(ctx, id);
  const from = optDateQ(r, 'from'), to = optDateQ(r, 'to');
  const account = r.query.get('account');
  return entriesOf(ctx.hid, id).filter(
    (e) => (from === null || e.date >= from) && (to === null || e.date <= to) && (!account || e.lines.some((l) => l.account === account)),
  );
}

// ---- reports

function trialBalance(ctx: Ctx, id: string, r: Req): Obj {
  const { books } = reqBooks(ctx, id);
  const from = reqDateQ(r, 'from'), to = reqDateQ(r, 'to');
  if (from > to) invalid('from must be <= to');
  const acc = new Map<string, { open: number; d: number; c: number }>();
  for (const e of entriesOf(ctx.hid, id)) {
    if (e.date > to) continue;
    for (const l of e.lines) {
      let a = acc.get(l.account);
      if (!a) acc.set(l.account, (a = { open: 0, d: 0, c: 0 }));
      if (e.date < from) a.open += l.debit - l.credit;
      else {
        a.d += l.debit;
        a.c += l.credit;
      }
    }
  }
  const leaves = leafSet(chartOf(ctx.hid, books), books.framework);
  const rows: Obj[] = [];
  const totals = { openingDebit: 0, openingCredit: 0, debit: 0, credit: 0, closingDebit: 0, closingCredit: 0 };
  for (const [code, a] of [...acc.entries()].sort((x, y) => cmpStr(x[0], y[0]))) {
    const close = a.open + a.d - a.c;
    const row = {
      code,
      name: leaves.get(code)?.name ?? code,
      openingDebit: a.open > 0 ? a.open : 0,
      openingCredit: a.open < 0 ? -a.open : 0,
      debit: a.d,
      credit: a.c,
      closingDebit: close > 0 ? close : 0,
      closingCredit: close < 0 ? -close : 0,
    };
    if (!row.openingDebit && !row.openingCredit && !row.debit && !row.credit && !row.closingDebit && !row.closingCredit) continue;
    for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += row[k];
    rows.push(row);
  }
  return { rows, totals };
}

function incomeStatement(ctx: Ctx, id: string, r: Req): Obj {
  const { books } = reqBooks(ctx, id);
  const year = reqYearQ(r.query.get('year'));
  const fw = books.framework;
  let revenue = 0, expenses = 0;
  for (const e of entriesOf(ctx.hid, id)) {
    if (+e.date.slice(0, 4) !== year || e.journal === 'CL') continue;
    for (const l of e.lines) {
      const dk = l.debit - l.credit;
      if (fw === 'fr') {
        if (l.account.startsWith('7')) revenue -= dk;
        else if (l.account.startsWith('6')) expenses += dk;
      } else {
        const root = rootOf('ru', l.account);
        if (root === '90.01' || root === '91.01') revenue -= dk;
        else if (root === '90.03') revenue -= dk;
        else if (root === '90.02' || root === '91.02') expenses += dk;
      }
    }
  }
  return { year, revenue, expenses, result: revenue - expenses };
}

function vat(ctx: Ctx, id: string, r: Req): Obj {
  const { books } = reqBooks(ctx, id);
  const from = reqDateQ(r, 'from'), to = reqDateQ(r, 'to');
  if (from > to) invalid('from must be <= to');
  let collected = 0, deductible = 0;
  for (const e of entriesOf(ctx.hid, id)) {
    if (e.date < from || e.date > to) continue;
    for (const l of e.lines) {
      const root = rootOf(books.framework, l.account);
      if (books.framework === 'fr') {
        if (root === '44571') collected += l.credit - l.debit;
        else if (root === '44566') deductible += l.debit - l.credit;
      } else {
        if (root === '68.02') collected += l.credit;
        else if (root === '19') deductible += l.credit;
      }
    }
  }
  return { collected, deductible, net: collected - deductible };
}

function closeYear(ctx: Ctx, id: string, body: unknown): Obj {
  requireOwner(ctx);
  const { books } = reqBooks(ctx, id);
  if (!isObj(body)) invalid('body must be an object');
  const year = reqInt(body.year, 'year', 1000, 9999);
  if (books.closedYears.includes(year)) fail('YEAR_CLOSED', 'year already closed');
  const all = entriesOf(ctx.hid, id);
  for (const e of all) {
    const y = +e.date.slice(0, 4);
    if (y < year && !books.closedYears.includes(y)) fail('PREVIOUS_YEAR_OPEN', `year ${y} is not closed`);
  }
  const fw = books.framework;
  const bal = new Map<string, number>();
  for (const e of all) {
    if (+e.date.slice(0, 4) !== year) continue;
    for (const l of e.lines) bal.set(l.account, (bal.get(l.account) ?? 0) + l.debit - l.credit);
  }
  const label = fw === 'ru' ? `Закрытие ${year}` : `Clôture ${year}`;
  const date = `${year}-12-31`;
  const created: Entry[] = [];
  const mk = (lines: Line[]) => {
    if (lines.length > 0) created.push(insertEntry(ctx, { entityId: id, date, journal: 'CL', label, pieceRef: `CL${year}`, lines, reversalOf: null }));
  };
  const zeroLines = (pred: (code: string) => boolean): { lines: Line[]; sum: number } => {
    const lines: Line[] = [];
    let sum = 0;
    for (const [code, b] of [...bal.entries()].sort((x, y) => cmpStr(x[0], y[0]))) {
      if (!pred(code) || b === 0) continue;
      sum += b;
      lines.push({ account: code, debit: b < 0 ? -b : 0, credit: b > 0 ? b : 0, label, partnerId: null });
    }
    return { lines, sum };
  };
  const resultLine = (sum: number, debitAcc: string, creditAcc: string): Line[] =>
    sum === 0 ? [] : [sum > 0 ? { account: debitAcc, debit: sum, credit: 0, label, partnerId: null } : { account: creditAcc, debit: 0, credit: -sum, label, partnerId: null }];
  if (fw === 'fr') {
    const z = zeroLines((c) => c.startsWith('6') || c.startsWith('7'));
    // sum = Σ(D−K) of classes 6/7 > 0 → loss (debit 129); < 0 → profit (credit 120)
    if (z.lines.length > 0) mk([...z.lines, ...resultLine(z.sum, '129', '120')]);
  } else {
    const z = zeroLines((c) => c.startsWith('90.') || c.startsWith('91.'));
    if (z.lines.length > 0) {
      mk([...z.lines, ...resultLine(z.sum, '99', '99')]);
      bal.set('99', (bal.get('99') ?? 0) + z.sum);
    }
    const b99 = bal.get('99') ?? 0;
    if (b99 !== 0) {
      mk([
        { account: '99', debit: b99 < 0 ? -b99 : 0, credit: b99 > 0 ? b99 : 0, label, partnerId: null },
        { account: '84', debit: b99 > 0 ? b99 : 0, credit: b99 < 0 ? -b99 : 0, label, partnerId: null },
      ]);
    }
  }
  const closed = [...books.closedYears, year].sort((a, b) => a - b);
  db().run('UPDATE acc_books SET closed_years = ? WHERE hid = ? AND entity_id = ?', JSON.stringify(closed), ctx.hid, id);
  return { year, entries: created };
}

function ymdCompact(d: string): string {
  return d.replace(/-/g, '');
}

function euro(v: number): string {
  return `${Math.floor(v / 100)},${String(v % 100).padStart(2, '0')}`;
}

function fec(ctx: Ctx, id: string, r: Req): { text: string; filename: string } {
  const { entity, books } = reqBooks(ctx, id);
  if (books.framework !== 'fr') fail('UNSUPPORTED', 'FEC is only available for fr books');
  const year = reqYearQ(r.query.get('year'));
  if (!books.closedYears.includes(year)) fail('YEAR_OPEN', 'year must be closed');
  const names = new Map(chartOf(ctx.hid, books).map((a) => [a.code, a.name]));
  const header = 'JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise';
  const out = [header];
  for (const e of entriesOf(ctx.hid, id)) {
    if (+e.date.slice(0, 4) !== year) continue;
    for (const l of e.lines) {
      const partner = l.partnerId ? loadEnt(ctx.hid, 'entity', l.partnerId) : null;
      const foreign = typeof l.currency === 'string' && l.currency !== books.currency;
      out.push([
        e.journal, JOURNAL_LIB[e.journal] ?? e.journal, String(e.number), ymdCompact(e.date), l.account, names.get(l.account) ?? '',
        l.partnerId ?? '', partner ? String(partner.name) : '', e.pieceRef, ymdCompact(e.date), l.label, euro(l.debit), euro(l.credit),
        '', '', ymdCompact(e.validDate), foreign ? euro(l.currencyAmount ?? 0) : '', foreign ? l.currency! : '',
      ].join('|'));
    }
  }
  return { text: out.join('\r\n') + '\r\n', filename: `${entity.taxId}FEC${year}1231.txt` };
}

// ---- consolidation

function activeOwnerships(hid: string, date: string): { ownerId: string; ownedId: string; pct: Frac }[] {
  return listEnt(hid, 'ownership')
    .filter((o) => o.from <= date && (o.to === null || o.to === undefined || o.to >= date))
    .map((o) => ({ ownerId: o.ownerId, ownedId: o.ownedId, pct: Frac.parse(String(o.percent)) }));
}

/** effective percent (0..100) of `parent` in every entity reachable through ownerships */
export function effectivePercents(own: { ownerId: string; ownedId: string; pct: Frac }[], parent: string): Map<string, Frac> {
  const out = new Map<string, Frac>();
  const walk = (node: string, factor: Frac, path: Set<string>) => {
    for (const o of own) {
      if (o.ownerId !== node || path.has(o.ownedId)) continue;
      const f = factor.mul(o.pct).div(100);
      out.set(o.ownedId, (out.get(o.ownedId) ?? new Frac(0n)).add(f));
      path.add(o.ownedId);
      walk(o.ownedId, f, path);
      path.delete(o.ownedId);
    }
  };
  walk(parent, new Frac(100n), new Set([parent]));
  return out;
}

function equityAccount(fw: Framework, code: string): boolean {
  if (fw === 'fr') return code.startsWith('10') || code.startsWith('11') || code.startsWith('12');
  const root = rootOf('ru', code);
  return root === '80' || root === '84' || root === '99';
}

/** CHANGE2 §5: income-statement and equity accounts, translated line by line at the line date */
const HISTORICAL_RU = new Set(['80', '84', '90.01', '90.02', '90.03', '91.01', '91.02', '99']);
function historicalAccount(fw: Framework, code: string): boolean {
  if (fw === 'fr') return ['10', '11', '12', '6', '7'].some((p) => code.startsWith(p));
  const root = rootOf('ru', code);
  return root !== null && HISTORICAL_RU.has(root);
}

function consolidation(ctx: Ctx, r: Req): Obj {
  if (ctx.entAccess !== null) forbidden('restricted entity access');
  const parentId = r.query.get('parentId');
  if (!parentId) invalid('parentId is required');
  const year = reqYearQ(r.query.get('year'));
  const qCurrency = r.query.get('currency');
  if (qCurrency !== null && !/^[A-Z]{3}$/.test(qCurrency)) invalid('currency must be three uppercase letters');
  reqEntity(ctx, parentId);
  const date = `${year}-12-31`;
  const own = activeOwnerships(ctx.hid, date);
  const perim = new Set<string>([parentId]);
  for (let changed = true; changed; ) {
    changed = false;
    const sums = new Map<string, Frac>();
    for (const o of own) {
      if (!perim.has(o.ownerId) || perim.has(o.ownedId)) continue;
      sums.set(o.ownedId, (sums.get(o.ownedId) ?? new Frac(0n)).add(o.pct));
    }
    for (const [e, s] of sums) {
      if (s.cmp(50) > 0 && loadEnt(ctx.hid, 'entity', e)) {
        perim.add(e);
        changed = true;
      }
    }
  }
  const order = [parentId, ...[...perim].filter((x) => x !== parentId).sort(cmpStr)];
  const parentBooks = loadBooks(ctx.hid, parentId);
  const booksOf = new Map<string, Books>();
  for (const e of order) {
    const b = loadBooks(ctx.hid, e);
    if (!b || !parentBooks || b.framework !== parentBooks.framework) {
      throw new ApiError('CONSOLIDATION_MISMATCH', 'perimeter books differ', { entityId: e });
    }
    booksOf.set(e, b);
  }
  const fw = parentBooks!.framework;
  const P = qCurrency ?? parentBooks!.currency;
  // translation R(amount × k(B→P, d)); missing rates are collected and reported after the full pass
  let table: RateTable | null = null;
  const miss = new MissingRate();
  const tr = (B: string, amount: number, d: string): number => {
    if (B === P) return amount;
    table ??= rateTable(ctx);
    const rb = table.get(B, d), rp = table.get(P, d);
    if (rb === null) miss.note(B, d);
    if (rp === null) miss.note(P, d);
    if (rb === null || rp === null) return 0;
    return roundAway(new Frac(rb, rp).mul(amount));
  };
  const accounts = new Map<string, number>();
  const pair = new Map<string, number>();
  const equity = new Map<string, number>();
  const translation = new Map<string, number>();
  const addPair = (e: string, partner: string, v: number) => {
    const [a, b] = e < partner ? [e, partner] : [partner, e];
    const k = `${a}\n${b}`;
    pair.set(k, (pair.get(k) ?? 0) + v);
  };
  for (const e of order) {
    const B = booksOf.get(e)!.currency;
    let S = 0;
    let eq = 0;
    const groups = new Map<string, { code: string; partner: string | null; sum: number }>();
    for (const en of entriesOf(ctx.hid, e)) {
      if (en.date > date) continue;
      for (const l of en.lines) {
        const dk = l.debit - l.credit;
        const elim = l.partnerId !== null && perim.has(l.partnerId);
        if (historicalAccount(fw, l.account)) {
          const t = tr(B, dk, en.date);
          S += t;
          if (elim) addPair(e, l.partnerId!, t);
          else {
            accounts.set(l.account, (accounts.get(l.account) ?? 0) + t);
            if (equityAccount(fw, l.account)) eq -= t;
          }
          continue;
        }
        const partner = elim ? l.partnerId : null;
        const key = `${l.account}\n${partner ?? ''}`;
        let g = groups.get(key);
        if (!g) groups.set(key, (g = { code: l.account, partner, sum: 0 }));
        g.sum += dk;
      }
    }
    for (const g of groups.values()) {
      const t = tr(B, g.sum, date);
      S += t;
      if (g.partner !== null) addPair(e, g.partner, t);
      else {
        accounts.set(g.code, (accounts.get(g.code) ?? 0) + t);
        if (equityAccount(fw, g.code)) eq -= t;
      }
    }
    equity.set(e, eq);
    translation.set(e, S);
  }
  const eff = effectivePercents(own, parentId);
  const interest = (e: string): Frac => (e === parentId ? new Frac(100n) : eff.get(e) ?? new Frac(0n));
  // equity-method associates: outside the perimeter, effective interest ≥ 20 %, with books
  const associates: Obj[] = [];
  let totalAssociates = 0;
  for (const e of [...eff.keys()].sort(cmpStr)) {
    const p = eff.get(e)!;
    if (perim.has(e) || p.cmp(20) < 0 || !loadEnt(ctx.hid, 'entity', e)) continue;
    const b = loadBooks(ctx.hid, e);
    if (!b) continue;
    let sum = 0;
    let has = false;
    for (const en of entriesOf(ctx.hid, e)) {
      if (en.date > date) continue;
      for (const l of en.lines) {
        if (!equityAccount(b.framework, l.account)) continue;
        sum += l.debit - l.credit;
        has = true;
      }
    }
    const t = has ? tr(b.currency, sum, date) : 0;
    const eqv = t === 0 ? 0 : -t;
    const share = Number(p.mul(eqv).div(100).roundHalfAway());
    associates.push({ entityId: e, interest: p.toFixed(6), equity: eqv, share });
    totalAssociates += share;
  }
  miss.throwIf();
  const minorityInterests: Obj[] = [];
  let totalMinority = 0;
  for (const e of order.slice(1).sort(cmpStr)) {
    const p = interest(e);
    if (p.cmp(100) >= 0) continue;
    const capital = (equity.get(e) ?? 0) + (translation.get(e) ?? 0);
    const amount = Number(new Frac(100n).sub(p).div(100).mul(capital).roundHalfAway());
    minorityInterests.push({ entityId: e, amount });
    totalMinority += amount;
  }
  const translationOut = order.filter((e) => (translation.get(e) ?? 0) !== 0).map((e) => ({ entityId: e, amount: translation.get(e)! }));
  return {
    parentId,
    year,
    perimeter: order.map((e) => ({ entityId: e, interest: interest(e).toFixed(6) })),
    accounts: [...accounts.entries()].filter(([, v]) => v !== 0).sort((a, b) => cmpStr(a[0], b[0])).map(([code, balance]) => ({ code, balance })),
    intercompany: [...pair.entries()]
      .filter(([, v]) => v !== 0)
      .sort((a, b) => cmpStr(a[0], b[0]))
      .map(([k, difference]) => {
        const [a, b] = k.split('\n');
        return { a, b, difference };
      }),
    minorityInterests,
    totalMinority,
    currency: P,
    translation: translationOut,
    totalTranslation: translationOut.reduce((s, x) => s + x.amount, 0),
    associates,
    totalAssociates,
  };
}

// ---- hooks: IN_USE + backup

addInUse('entity', (ctx, id) => {
  const d = db();
  return (
    !!d.get('SELECT 1 FROM acc_books WHERE hid = ? AND entity_id = ?', ctx.hid, id) ||
    !!d.get('SELECT 1 FROM acc_entries WHERE hid = ? AND entity_id = ? LIMIT 1', ctx.hid, id) ||
    !!d.get("SELECT 1 FROM acc_entries e, json_each(e.lines) l WHERE e.hid = ? AND json_extract(l.value, '$.partnerId') = ? LIMIT 1", ctx.hid, id)
  );
});

addBackupPart({
  key: 'books',
  export(ctx) {
    return db()
      .all<{ entity_id: string }>('SELECT entity_id FROM acc_books WHERE hid = ? ORDER BY ord', ctx.hid)
      .map((r) => {
        const b = loadBooks(ctx.hid, r.entity_id)!;
        const ccy = ccyAccounts(ctx.hid, b.entityId);
        const accounts = db()
          .all<{ code: string; name: string }>('SELECT code, name FROM acc_chart WHERE hid = ? AND entity_id = ? ORDER BY code', ctx.hid, b.entityId)
          .map((a) => (ccy.has(a.code) ? { ...a, currency: ccy.get(a.code)! } : a));
        return { ...b, accounts };
      });
  },
  import(ctx, data, map) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) invalid('books must be an array');
    const d = db();
    let ord = 0;
    for (const b of data) {
      if (!isObj(b) || (b.framework !== 'ru' && b.framework !== 'fr')) invalid('invalid books');
      const entityId = map(b.entityId);
      if (!entityId) invalid('books entity not found');
      const currency = reqCurrency(b.currency);
      const closed = Array.isArray(b.closedYears) ? b.closedYears.filter((y: unknown) => isInt(y)) : [];
      d.run(
        'INSERT INTO acc_books (hid, entity_id, framework, currency, closed_years, ord) VALUES (?, ?, ?, ?, ?, ?)',
        ctx.hid, entityId, b.framework, currency, JSON.stringify(closed), ++ord,
      );
      for (const a of Array.isArray(b.accounts) ? b.accounts : []) {
        if (!isObj(a) || typeof a.code !== 'string' || typeof a.name !== 'string') invalid('invalid chart account');
        d.run('INSERT INTO acc_chart (hid, entity_id, code, name) VALUES (?, ?, ?, ?)', ctx.hid, entityId, a.code, a.name);
        if (a.currency !== undefined && a.currency !== null) {
          if (typeof a.currency !== 'string' || !/^[A-Z]{3}$/.test(a.currency)) invalid('invalid chart account currency');
          d.run('INSERT INTO acc_chart_ccy (hid, entity_id, code, currency) VALUES (?, ?, ?, ?)', ctx.hid, entityId, a.code, a.currency);
        }
      }
    }
  },
});

addBackupPart({
  key: 'entries',
  export(ctx) {
    return db().all<EntryRow>('SELECT * FROM acc_entries WHERE hid = ? ORDER BY ord', ctx.hid).map(rowToEntry);
  },
  import(ctx, data, map) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) invalid('entries must be an array');
    const local = new Map<string, string>();
    // published for later backup parts (fixed assets, dividends) to remap entry ids
    ctx.scratch.set('entryIdMap', local);
    for (const e of data) {
      if (!isObj(e) || typeof e.id !== 'string' || !isValidDate(e.date) || !isInt(e.number) || !Array.isArray(e.lines)) invalid('invalid entry');
      const entityId = map(e.entityId);
      if (!entityId) invalid('entry entity not found');
      const id = uuid();
      local.set(e.id, id);
      insertEntry(ctx, {
        id,
        entityId,
        number: e.number,
        date: e.date,
        journal: String(e.journal),
        label: String(e.label),
        pieceRef: String(e.pieceRef),
        lines: e.lines.map((l: Obj): Line => {
          const line: Line = {
            account: String(l.account), debit: Number(l.debit), credit: Number(l.credit), label: String(l.label),
            partnerId: l.partnerId ? map(l.partnerId) : null,
          };
          // CHANGE2 §6: keep stored currency fields; older backups get the books-currency default in insertEntry
          if (typeof l.currency === 'string' && /^[A-Z]{3}$/.test(l.currency) && isInt(l.currencyAmount) && l.currencyAmount >= 0) {
            line.currency = l.currency;
            line.currencyAmount = l.currencyAmount;
          }
          return line;
        }),
        validDate: isValidDate(e.validDate) ? e.validDate : today(ctx),
        reversalOf: e.reversalOf ? local.get(e.reversalOf) ?? null : null,
      });
    }
  },
});

// ---- routes

export function register(): void {
  const E = '/api/households/:hid/entities/:id';
  route('PUT', `${E}/books`, (r) => ok(putBooks(r.ctx, r.params.id, r.body)));
  route('GET', `${E}/books`, (r) => ok(reqBooks(r.ctx, r.params.id).books));
  route('GET', `${E}/chart`, (r) => ok(chartOf(r.ctx.hid, reqBooks(r.ctx, r.params.id).books)));
  route('POST', `${E}/chart`, (r) => ok(addChartAccount(r.ctx, r.params.id, r.body), 201));
  route('POST', `${E}/entries`, (r) => ok(createEntry(r.ctx, r.params.id, r.body), 201));
  route('GET', `${E}/entries`, (r) => ok(listEntries(r.ctx, r.params.id, r)));
  route('GET', `${E}/entries/:eid`, (r) => ok(getEntry(r.ctx, r.params.id, r.params.eid)));
  const immutable = (r: Req) => {
    getEntry(r.ctx, r.params.id, r.params.eid);
    fail('ENTRY_IMMUTABLE', 'entries are immutable');
  };
  route('PATCH', `${E}/entries/:eid`, immutable);
  route('DELETE', `${E}/entries/:eid`, immutable);
  route('POST', `${E}/entries/:eid/reverse`, (r) => ok(reverseEntry(r.ctx, r.params.id, r.params.eid, r.body), 201));
  route('GET', `${E}/trial-balance`, (r) => ok(trialBalance(r.ctx, r.params.id, r)));
  route('GET', `${E}/income-statement`, (r) => ok(incomeStatement(r.ctx, r.params.id, r)));
  route('POST', `${E}/close-year`, (r) => ok(closeYear(r.ctx, r.params.id, r.body)));
  route('GET', `${E}/vat`, (r) => ok(vat(r.ctx, r.params.id, r)));
  route('GET', `${E}/fec`, (r) => {
    const f = fec(r.ctx, r.params.id, r);
    return {
      status: 200,
      raw: f.text,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${f.filename}"` },
    };
  });
  route('GET', '/api/households/:hid/consolidation', (r) => ok(consolidation(r.ctx, r)));
}
