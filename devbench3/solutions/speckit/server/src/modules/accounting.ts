// Books of legal entities (RU / FR), journal entries, statements, FEC, consolidation (docs/ACCOUNTING.md).
import { route, rawRes, res, type Req } from '../core/http.js';
import { all, get, registerMigration, registerSchema, run } from '../core/db.js';
import { ApiError, fail, notFound, validation } from '../core/errors.js';
import { requireOwner, requireWriter, type Ctx } from '../core/ctx.js';
import { isDate } from '../core/dates.js';
import { Rat } from '../core/money.js';
import { isCurrency, isObj, uuid } from '../core/util.js';
import { getLive, getRow, listLive } from '../store/store.js';
import { Missing, RateTable } from '../domain/rates.js';
import { hctx, todayOf } from './households.js';
import { backupParts, householdDeleters } from './hooks.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS acc_books (hid TEXT, entity_id TEXT, framework TEXT, currency TEXT, closed_years TEXT, PRIMARY KEY (hid, entity_id));
CREATE TABLE IF NOT EXISTS acc_chart (hid TEXT, entity_id TEXT, code TEXT, name TEXT, ord INTEGER, currency TEXT, PRIMARY KEY (hid, entity_id, code));
CREATE TABLE IF NOT EXISTS acc_entries (
  hid TEXT, id TEXT, entity_id TEXT, ord INTEGER, year INTEGER, number INTEGER, date TEXT, journal TEXT, label TEXT,
  piece_ref TEXT, valid_date TEXT, reversal_of TEXT, lines TEXT, PRIMARY KEY (hid, id)
);
CREATE INDEX IF NOT EXISTS acc_entries_ent ON acc_entries(hid, entity_id, date, number);
`);

export type Framework = 'ru' | 'fr';

export const BUILTIN: Record<Framework, Array<[string, string]>> = {
  ru: [
    ['01', 'Основные средства'],
    ['02', 'Амортизация основных средств'],
    ['19', 'НДС по приобретённым ценностям'],
    ['41', 'Товары'],
    ['50', 'Касса'],
    ['51', 'Расчётные счета'],
    ['52', 'Валютные счета'],
    ['58', 'Финансовые вложения'],
    ['60', 'Расчёты с поставщиками и подрядчиками'],
    ['62', 'Расчёты с покупателями и заказчиками'],
    ['66', 'Расчёты по краткосрочным кредитам и займам'],
    ['67', 'Расчёты по долгосрочным кредитам и займам'],
    ['68.01', 'НДФЛ'],
    ['68.02', 'НДС'],
    ['68.04', 'Налог на прибыль'],
    ['70', 'Расчёты с персоналом по оплате труда'],
    ['75', 'Расчёты с учредителями'],
    ['76', 'Расчёты с разными дебиторами и кредиторами'],
    ['80', 'Уставный капитал'],
    ['84', 'Нераспределённая прибыль (непокрытый убыток)'],
    ['90.01', 'Выручка'],
    ['90.02', 'Себестоимость продаж'],
    ['90.03', 'НДС'],
    ['91.01', 'Прочие доходы'],
    ['91.02', 'Прочие расходы'],
    ['99', 'Прибыли и убытки'],
  ],
  fr: [
    ['101', 'Capital'],
    ['106', 'Réserves'],
    ['120', "Résultat de l'exercice (bénéfice)"],
    ['129', "Résultat de l'exercice (perte)"],
    ['1515', 'Provisions pour pertes de change'],
    ['164', 'Emprunts auprès des établissements de crédit'],
    ['211', 'Terrains'],
    ['213', 'Constructions'],
    ['261', 'Titres de participation'],
    ['2813', 'Amortissements des constructions'],
    ['401', 'Fournisseurs'],
    ['411', 'Clients'],
    ['421', 'Personnel - rémunérations dues'],
    ['442', "Contributions, impôts et taxes recouvrés pour le compte de l'État"],
    ['44566', 'TVA sur autres biens et services'],
    ['44571', 'TVA collectée'],
    ['455', 'Associés - comptes courants'],
    ['457', 'Associés - dividendes à payer'],
    ['476', 'Différence de conversion - Actif'],
    ['477', 'Différence de conversion - Passif'],
    ['512', 'Banques'],
    ['530', 'Caisse'],
    ['606', 'Achats non stockés de matière et fournitures'],
    ['613', 'Locations'],
    ['622', "Rémunérations d'intermédiaires et honoraires"],
    ['641', 'Rémunérations du personnel'],
    ['661', "Charges d'intérêts"],
    ['666', 'Pertes de change financières'],
    ['6811', 'Dotations aux amortissements sur immobilisations incorporelles et corporelles'],
    ['6865', 'Dotations aux provisions financières'],
    ['706', 'Prestations de services'],
    ['761', 'Produits de participations'],
    ['766', 'Gains de change financiers'],
  ],
};

const JOURNALS = ['AC', 'VE', 'BQ', 'OD'];
const JOURNAL_LIB: Record<string, string> = { AC: 'Achats', VE: 'Ventes', BQ: 'Banque', OD: 'Opérations diverses', CL: 'Clôture' };

export interface Books { entityId: string; framework: Framework; currency: string; closedYears: number[] }
/** CHANGE2 §3: `debit`/`credit` are in the book currency; `currency`/`currencyAmount` — the line currency and amount
 * (filled with the book currency / line amount by `insertEntry` when omitted) */
export interface Line { account: string; debit: number; credit: number; label: string; partnerId: string | null; currency?: string; currencyAmount?: number }
export interface Entry {
  id: string; entityId: string; number: number; date: string; journal: string; label: string; pieceRef: string;
  lines: Line[]; validDate: string; reversalOf: string | null;
}

// ---------- helpers ----------
/** is `code` a proper descendant (sub-account) of `parent` */
export function isUnder(fw: Framework, parent: string, code: string): boolean {
  if (code === parent) return false;
  return fw === 'ru' ? code.startsWith(parent + '.') : code.startsWith(parent);
}
/** account itself or any of its sub-accounts */
export function inAccount(fw: Framework, parent: string, code: string): boolean {
  return code === parent || isUnder(fw, parent, code);
}

const BAD_TEXT = /[|\u0000-\u001f\u007f]/;
export function text(v: unknown, k: string, min: number, max: number): string {
  if (typeof v !== 'string') validation(`${k} must be a string`);
  if (v.length < min || v.length > max) validation(`${k} length must be ${min}..${max}`);
  if (BAD_TEXT.test(v)) validation(`${k} contains forbidden characters`);
  return v;
}

export function sirenValid(s: unknown): boolean {
  if (typeof s !== 'string' || !/^\d{9}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = s.charCodeAt(8 - i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

export function entityAccessible(ctx: Ctx, id: string): boolean {
  return ctx.entities === null || ctx.entities.has(id);
}

/** legal entity visible to the member, else 404 */
export function loadEntity(ctx: Ctx, id: string): any {
  const e = getLive(ctx.hid, 'entity', id);
  if (!e || !entityAccessible(ctx, id)) notFound('entity not found');
  return e;
}

export function readBooks(hid: string, entityId: string): Books | null {
  const r = get<any>('SELECT * FROM acc_books WHERE hid = ? AND entity_id = ?', hid, entityId);
  if (!r) return null;
  return { entityId, framework: r.framework, currency: r.currency, closedYears: JSON.parse(r.closed_years) };
}

export function loadBooks(ctx: Ctx, entityId: string): { entity: any; books: Books } {
  const entity = loadEntity(ctx, entityId);
  const books = readBooks(ctx.hid, entityId);
  if (!books) notFound('books not found');
  return { entity, books };
}

function booksJson(b: Books): any {
  return { entityId: b.entityId, framework: b.framework, currency: b.currency, closedYears: [...b.closedYears].sort((x, y) => x - y) };
}

export interface ChartAcc { code: string; name: string; custom: boolean; currency?: string }
export function chartOf(hid: string, entityId: string, fw: Framework): ChartAcc[] {
  const list: ChartAcc[] = BUILTIN[fw].map(([code, name]) => ({ code, name, custom: false }));
  for (const r of all<any>('SELECT code, name, currency FROM acc_chart WHERE hid = ? AND entity_id = ? ORDER BY ord', hid, entityId)) {
    const a: ChartAcc = { code: r.code, name: r.name, custom: true };
    if (r.currency) a.currency = r.currency;
    list.push(a);
  }
  return list.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
}
export function leavesOf(chart: ChartAcc[], fw: Framework): Map<string, ChartAcc> {
  const m = new Map<string, ChartAcc>();
  for (const a of chart) if (!chart.some((o) => isUnder(fw, a.code, o.code))) m.set(a.code, a);
  return m;
}

/** CHANGE2 §3: fill the line currency fields of lines stored before the change (book currency, line amount) */
function withLineCurrency(lines: Line[], bookCurrency: () => string): Line[] {
  return lines.map((l) =>
    typeof l.currency === 'string' && typeof l.currencyAmount === 'number' ? l : { ...l, currency: l.currency ?? bookCurrency(), currencyAmount: l.currencyAmount ?? (l.debit || l.credit) },
  );
}

export function rowToEntry(r: any): Entry {
  let lines: Line[] = JSON.parse(r.lines);
  if (lines.some((l) => typeof l.currency !== 'string' || typeof l.currencyAmount !== 'number')) {
    lines = withLineCurrency(lines, () => readBooks(r.hid, r.entity_id)?.currency ?? '');
  }
  return {
    id: r.id,
    entityId: r.entity_id,
    number: r.number,
    date: r.date,
    journal: r.journal,
    label: r.label,
    pieceRef: r.piece_ref,
    lines,
    validDate: r.valid_date,
    reversalOf: r.reversal_of ?? null,
  };
}

export function entriesOf(hid: string, entityId: string): Entry[] {
  return all<any>('SELECT * FROM acc_entries WHERE hid = ? AND entity_id = ? ORDER BY date, number', hid, entityId).map(rowToEntry);
}

export function entryJson(e: Entry): any {
  return {
    id: e.id,
    entityId: e.entityId,
    number: e.number,
    date: e.date,
    journal: e.journal,
    label: e.label,
    pieceRef: e.pieceRef,
    lines: e.lines.map((l) => ({
      account: l.account, debit: l.debit, credit: l.credit, label: l.label, partnerId: l.partnerId, currency: l.currency, currencyAmount: l.currencyAmount,
    })),
    validDate: e.validDate,
    reversalOf: e.reversalOf,
  };
}

export function insertEntry(ctx: Ctx, e: Omit<Entry, 'id' | 'number' | 'validDate'> & Partial<Entry>): Entry {
  const year = Number(e.date.slice(0, 4));
  const number = e.number ?? (get<{ m: number | null }>('SELECT MAX(number) m FROM acc_entries WHERE hid = ? AND entity_id = ? AND year = ?', ctx.hid, e.entityId, year)?.m ?? 0) + 1;
  const ord = (get<{ m: number | null }>('SELECT MAX(ord) m FROM acc_entries WHERE hid = ?', ctx.hid)?.m ?? 0) + 1;
  const full: Entry = {
    id: e.id ?? uuid(),
    entityId: e.entityId,
    number,
    date: e.date,
    journal: e.journal,
    label: e.label,
    pieceRef: e.pieceRef,
    lines: withLineCurrency(e.lines, () => readBooks(ctx.hid, e.entityId)?.currency ?? '').map((l) => ({
      account: l.account, debit: l.debit, credit: l.credit, label: l.label, partnerId: l.partnerId, currency: l.currency, currencyAmount: l.currencyAmount,
    })),
    validDate: e.validDate ?? todayOf(ctx),
    reversalOf: e.reversalOf ?? null,
  };
  run(
    'INSERT INTO acc_entries (hid, id, entity_id, ord, year, number, date, journal, label, piece_ref, valid_date, reversal_of, lines) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    ctx.hid, full.id, full.entityId, ord, year, full.number, full.date, full.journal, full.label, full.pieceRef, full.validDate, full.reversalOf,
    JSON.stringify(full.lines),
  );
  return full;
}

function hasEntries(hid: string, entityId: string): boolean {
  return !!get('SELECT 1 FROM acc_entries WHERE hid = ? AND entity_id = ? LIMIT 1', hid, entityId);
}

function accountHasLines(hid: string, entityId: string, fw: Framework, code: string): boolean {
  return entriesOf(hid, entityId).some((e) => e.lines.some((l) => inAccount(fw, code, l.account)));
}

function optDateQ(req: Req, k: string): string | undefined {
  const v = req.query.get(k);
  if (v === null || v === '') return undefined;
  if (!isDate(v)) validation(`${k} must be a date`);
  return v;
}
function reqDateQ(req: Req, k: string): string {
  const v = optDateQ(req, k);
  if (v === undefined) validation(`${k} required`);
  return v;
}
function yearOf(v: unknown, k = 'year'): number {
  let y: number;
  if (typeof v === 'string' && /^\d{4}$/.test(v)) y = Number(v);
  else if (typeof v === 'number' && Number.isInteger(v)) y = v;
  else validation(`${k} must be a year`);
  if (y < 1900 || y > 9999) validation(`${k} out of range`);
  return y;
}

const B = '/api/households/:hid/entities/:id';

// ---------- currencies (CHANGE2 §1) ----------
export function ratesOf(ctx: Ctx): RateTable {
  return RateTable.load(ctx.hid, ctx.h.base);
}
/** k(X→Y, D) = rate(X, D) ÷ rate(Y, D) as an exact fraction, or null with the missing rates added to `missing` */
export function tryRatio(rates: RateTable, x: string, y: string, date: string, missing?: Missing): Rat | null {
  if (x === y) return new Rat(1n);
  const rx = rates.get(x, date);
  const ry = rates.get(y, date);
  if (rx === null) missing?.add(x, date);
  if (ry === null) missing?.add(y, date);
  if (rx === null || ry === null) return null;
  return new Rat(BigInt(rx), BigInt(ry));
}
/** k(X→Y, D); missing rate → 422 RATE_MISSING (X checked first, then Y) */
export function ratio(rates: RateTable, x: string, y: string, date: string): Rat {
  if (x === y) return new Rat(1n);
  for (const c of [x, y]) if (rates.get(c, date) === null) throw new ApiError('RATE_MISSING', 'exchange rate missing', { currency: c, date });
  return tryRatio(rates, x, y, date)!;
}
export const R = (r: Rat): number => Number(r.roundHalfAway());

/** CHANGE2 §2: built-in roots allowed for foreign-currency sub-accounts */
export const CURRENCY_ROOTS: Record<Framework, string[]> = {
  ru: ['52', '58', '60', '62', '66', '67', '76'],
  fr: ['164', '401', '411', '455', '512'],
};
/** built-in account a code belongs to (ru: the part before `.NN`; fr: the longest built-in prefix) */
export function builtinRoot(fw: Framework, code: string): string | null {
  let best: string | null = null;
  for (const [c] of BUILTIN[fw]) if (inAccount(fw, c, code) && (!best || c.length > best.length)) best = c;
  return best;
}

// ---------- books ----------
route('PUT', `${B}/books`, (req) => {
  const ctx = hctx(req);
  const entity = loadEntity(ctx, req.params.id);
  requireOwner(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (entity.type === 'individual') validation('individuals have no books');
  if (b.framework !== 'ru' && b.framework !== 'fr') validation('framework must be ru or fr');
  if (!isCurrency(b.currency)) validation('currency invalid');
  const fw: Framework = b.framework;
  if (fw === 'fr') {
    if (b.currency !== 'EUR') validation('fr books must be kept in EUR');
    if (!sirenValid(entity.taxId)) fail('SIREN_INVALID', 'taxId must be a valid SIREN');
  }
  const prev = readBooks(ctx.hid, entity.id);
  if (prev) {
    if ((prev.framework !== fw || prev.currency !== b.currency) && hasEntries(ctx.hid, entity.id)) fail('IN_USE', 'books have entries');
    if (prev.framework !== fw) run('DELETE FROM acc_chart WHERE hid = ? AND entity_id = ?', ctx.hid, entity.id);
    run('UPDATE acc_books SET framework = ?, currency = ? WHERE hid = ? AND entity_id = ?', fw, b.currency, ctx.hid, entity.id);
  } else {
    run('INSERT INTO acc_books (hid, entity_id, framework, currency, closed_years) VALUES (?,?,?,?,?)', ctx.hid, entity.id, fw, b.currency, '[]');
  }
  return booksJson(readBooks(ctx.hid, entity.id)!);
});

route('GET', `${B}/books`, (req) => {
  const ctx = hctx(req);
  return booksJson(loadBooks(ctx, req.params.id).books);
});

// ---------- chart ----------
route('GET', `${B}/chart`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  return chartOf(ctx.hid, books.entityId, books.framework);
});

route('POST', `${B}/chart`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (typeof b.code !== 'string') validation('code must be a string');
  const name = text(b.name, 'name', 1, 100);
  const currency: string | null = b.currency ?? null;
  if (currency !== null && (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) || currency === books.currency)) {
    validation('currency must be three uppercase letters different from the book currency');
  }
  const code: string = b.code;
  const fw = books.framework;
  const chart = chartOf(ctx.hid, books.entityId, fw);
  if (chart.some((a) => a.code === code)) fail('DUPLICATE', 'account code taken');
  let parent: string | undefined;
  if (fw === 'ru') {
    const m = /^(.+)\.(\d{2})$/.exec(code);
    if (!m || !BUILTIN.ru.some(([c]) => c === m[1])) validation('code must be <built-in code>.<2 digits>');
    parent = m[1];
  } else {
    if (!/^\d+$/.test(code) || !BUILTIN.fr.some(([c]) => code.length > c.length && code.startsWith(c))) {
      validation('code must be digits extending a built-in code');
    }
    for (const a of chart) if (isUnder(fw, a.code, code) && (!parent || a.code.length > parent.length)) parent = a.code;
  }
  if (currency !== null) {
    const root = builtinRoot(fw, code);
    if (!root || !CURRENCY_ROOTS[fw].includes(root)) validation('currency sub-accounts are not allowed under this account');
  }
  if (parent && accountHasLines(ctx.hid, books.entityId, fw, parent)) fail('IN_USE', 'parent account has entries');
  const ord = (get<{ m: number | null }>('SELECT MAX(ord) m FROM acc_chart WHERE hid = ?', ctx.hid)?.m ?? 0) + 1;
  run('INSERT INTO acc_chart (hid, entity_id, code, name, ord, currency) VALUES (?,?,?,?,?,?)', ctx.hid, books.entityId, code, name, ord, currency);
  return res(201, currency === null ? { code, name, custom: true } : { code, name, custom: true, currency });
});

// ---------- entries ----------
export function closedYear(books: Books, date: string): boolean {
  return books.closedYears.includes(Number(date.slice(0, 4)));
}

function parseLines(ctx: Ctx, books: Books, v: unknown, entryLabel: string): Line[] {
  if (!Array.isArray(v) || v.length < 2) validation('at least two lines required');
  const leaves = leavesOf(chartOf(ctx.hid, books.entityId, books.framework), books.framework);
  return v.map((l: any): Line => {
    if (!isObj(l)) validation('line must be an object');
    if (typeof l.account !== 'string' || !leaves.has(l.account)) validation('unknown or non-leaf account');
    const debit = l.debit ?? 0;
    const credit = l.credit ?? 0;
    if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit) || debit < 0 || credit < 0) validation('debit/credit must be non-negative integers');
    if ((debit > 0) === (credit > 0)) validation('exactly one of debit/credit must be positive');
    const label = l.label === undefined || l.label === null ? entryLabel : text(l.label, 'line.label', 1, 200);
    let partnerId: string | null = null;
    if (l.partnerId !== undefined && l.partnerId !== null) {
      if (typeof l.partnerId !== 'string' || l.partnerId === books.entityId || !getLive(ctx.hid, 'entity', l.partnerId)) validation('partnerId must be another entity');
      partnerId = l.partnerId;
    }
    const currency = leaves.get(l.account)!.currency ?? books.currency;
    return { account: l.account, debit, credit, label, partnerId, currency, currencyAmount: debit || credit };
  });
}

/** CHANGE2 §3: lines on currency sub-accounts carry amounts in their currency; convert them to the book currency
 * at k(V→B, date). RATE_MISSING for the first line without a rate, then VALIDATION if a converted amount is 0. */
function convertLines(ctx: Ctx, books: Books, lines: Line[], date: string): Line[] {
  if (lines.every((l) => l.currency === books.currency)) return lines;
  const rates = ratesOf(ctx);
  const ks = lines.map((l) => (l.currency === books.currency ? null : ratio(rates, l.currency!, books.currency, date)));
  return lines.map((l, i) => {
    const k = ks[i];
    if (!k) return l;
    const amount = R(k.mul(l.currencyAmount!));
    if (amount === 0) validation('converted amount is zero');
    return { ...l, debit: l.debit > 0 ? amount : 0, credit: l.credit > 0 ? amount : 0 };
  });
}

route('POST', `${B}/entries`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (!isDate(b.date)) validation('date must be YYYY-MM-DD');
  if (typeof b.journal !== 'string' || !JOURNALS.includes(b.journal)) validation('journal must be AC, VE, BQ or OD');
  const label = text(b.label, 'label', 1, 200);
  const pieceRef = text(b.pieceRef, 'pieceRef', 1, 50);
  const lines = convertLines(ctx, books, parseLines(ctx, books, b.lines, label), b.date);
  const diff = lines.reduce((s, l) => s + l.debit - l.credit, 0);
  if (diff !== 0) fail('UNBALANCED', 'debits and credits differ', { difference: diff });
  if (closedYear(books, b.date)) fail('YEAR_CLOSED', 'year is closed');
  const e = insertEntry(ctx, { entityId: books.entityId, date: b.date, journal: b.journal, label, pieceRef, lines, reversalOf: null });
  return res(201, entryJson(e));
});

route('GET', `${B}/entries`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  const from = optDateQ(req, 'from');
  const to = optDateQ(req, 'to');
  const account = req.query.get('account');
  return entriesOf(ctx.hid, books.entityId)
    .filter((e) => (!from || e.date >= from) && (!to || e.date <= to))
    .filter((e) => !account || e.lines.some((l) => inAccount(books.framework, account, l.account)))
    .map(entryJson);
});

function loadEntry(ctx: Ctx, entityId: string, eid: string): Entry {
  const r = get<any>('SELECT * FROM acc_entries WHERE hid = ? AND entity_id = ? AND id = ?', ctx.hid, entityId, eid);
  if (!r) notFound('entry not found');
  return rowToEntry(r);
}

route('GET', `${B}/entries/:eid`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  return entryJson(loadEntry(ctx, books.entityId, req.params.eid));
});

for (const m of ['PATCH', 'PUT', 'DELETE']) {
  route(m, `${B}/entries/:eid`, (req) => {
    const ctx = hctx(req);
    const { books } = loadBooks(ctx, req.params.id);
    requireWriter(ctx);
    loadEntry(ctx, books.entityId, req.params.eid);
    fail('ENTRY_IMMUTABLE', 'entries are immutable');
  });
}

route('POST', `${B}/entries/:eid/reverse`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  requireWriter(ctx);
  const orig = loadEntry(ctx, books.entityId, req.params.eid);
  const b = req.body;
  if (!isObj(b) || !isDate(b.date)) validation('date must be YYYY-MM-DD');
  if (get('SELECT 1 FROM acc_entries WHERE hid = ? AND entity_id = ? AND reversal_of = ?', ctx.hid, books.entityId, orig.id)) {
    fail('ALREADY_REVERSED', 'entry already reversed');
  }
  if (closedYear(books, b.date)) fail('YEAR_CLOSED', 'year is closed');
  const e = insertEntry(ctx, {
    entityId: books.entityId,
    date: b.date,
    journal: orig.journal,
    label: `${books.framework === 'ru' ? 'Сторно' : 'Extourne'} ${orig.number}`,
    pieceRef: orig.pieceRef,
    lines: orig.lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })),
    reversalOf: orig.id,
  });
  return res(201, entryJson(e));
});

// ---------- currency balances (CHANGE2 §3) ----------
export interface CurrencyBalance { account: string; currency: string; currencyBalance: number; bookBalance: number }
/** currency sub-accounts having lines dated ≤ `date`, by code */
export function currencyBalances(hid: string, books: Books, date: string): CurrencyBalance[] {
  const cur = new Map<string, string>();
  for (const a of chartOf(hid, books.entityId, books.framework)) if (a.currency) cur.set(a.code, a.currency);
  const m = new Map<string, CurrencyBalance>();
  if (!cur.size) return [];
  for (const e of entriesOf(hid, books.entityId)) {
    if (e.date > date) continue;
    for (const l of e.lines) {
      const c = cur.get(l.account);
      if (!c) continue;
      let b = m.get(l.account);
      if (!b) m.set(l.account, (b = { account: l.account, currency: c, currencyBalance: 0, bookBalance: 0 }));
      b.currencyBalance += (l.debit > 0 ? 1 : -1) * (l.currencyAmount ?? 0);
      b.bookBalance += l.debit - l.credit;
    }
  }
  return [...m.values()].sort((a, b) => (a.account < b.account ? -1 : a.account > b.account ? 1 : 0));
}

route('GET', `${B}/currency-balances`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  return currencyBalances(ctx.hid, books, reqDateQ(req, 'date'));
});

// ---------- trial balance ----------
route('GET', `${B}/trial-balance`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  const from = reqDateQ(req, 'from');
  const to = reqDateQ(req, 'to');
  if (from > to) validation('from must not be after to');
  const chart = chartOf(ctx.hid, books.entityId, books.framework);
  const names = new Map(chart.map((a) => [a.code, a.name]));
  const acc = new Map<string, { open: number; d: number; c: number }>();
  for (const e of entriesOf(ctx.hid, books.entityId)) {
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
  const totals = { openingDebit: 0, openingCredit: 0, debit: 0, credit: 0, closingDebit: 0, closingCredit: 0 };
  const rows: any[] = [];
  for (const code of [...acc.keys()].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))) {
    const a = acc.get(code)!;
    const close = a.open + a.d - a.c;
    const row = {
      code,
      name: names.get(code) ?? code,
      openingDebit: Math.max(a.open, 0),
      openingCredit: Math.max(-a.open, 0),
      debit: a.d,
      credit: a.c,
      closingDebit: Math.max(close, 0),
      closingCredit: Math.max(-close, 0),
    };
    if (!row.openingDebit && !row.openingCredit && !row.debit && !row.credit && !row.closingDebit && !row.closingCredit) continue;
    rows.push(row);
    for (const k of Object.keys(totals) as Array<keyof typeof totals>) totals[k] += row[k];
  }
  return { rows, totals };
});

// ---------- income statement ----------
function incomeOf(fw: Framework, entries: Entry[], year: number): { revenue: number; expenses: number } {
  let revenue = 0;
  let expenses = 0;
  const y = String(year);
  for (const e of entries) {
    if (e.journal === 'CL' || e.date.slice(0, 4) !== y) continue;
    for (const l of e.lines) {
      const dc = l.debit - l.credit;
      if (fw === 'fr') {
        if (l.account.startsWith('7')) revenue -= dc;
        else if (l.account.startsWith('6')) expenses += dc;
      } else {
        if (inAccount(fw, '90.01', l.account) || inAccount(fw, '91.01', l.account)) revenue -= dc;
        else if (inAccount(fw, '90.03', l.account)) revenue -= dc;
        else if (inAccount(fw, '90.02', l.account) || inAccount(fw, '91.02', l.account)) expenses += dc;
      }
    }
  }
  return { revenue, expenses };
}

route('GET', `${B}/income-statement`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  const year = yearOf(req.query.get('year'));
  const r = incomeOf(books.framework, entriesOf(ctx.hid, books.entityId), year);
  return { year, revenue: r.revenue, expenses: r.expenses, result: r.revenue - r.expenses };
});

// ---------- close year ----------
function sortedByCode(lines: Line[]): Line[] {
  return lines.sort((a, b) => (a.account < b.account ? -1 : a.account > b.account ? 1 : 0));
}

/** lines zeroing the year balances of `accounts`, plus result line on profit/loss accounts */
function closingLines(balances: Map<string, number>, pick: (code: string) => boolean, label: string, profitAcc: string, lossAcc: string): Line[] {
  const lines: Line[] = [];
  let sum = 0;
  for (const [code, bal] of balances) {
    if (!pick(code) || bal === 0) continue;
    lines.push({ account: code, debit: bal < 0 ? -bal : 0, credit: bal > 0 ? bal : 0, label, partnerId: null });
    sum += bal;
  }
  sortedByCode(lines);
  // zeroing lines net (debit - credit) = -sum; the result line balances it
  if (sum < 0) lines.push({ account: profitAcc, debit: 0, credit: -sum, label, partnerId: null });
  else if (sum > 0) lines.push({ account: lossAcc, debit: sum, credit: 0, label, partnerId: null });
  return lines;
}

function yearBalances(entries: Entry[], year: number): Map<string, number> {
  const m = new Map<string, number>();
  const y = String(year);
  for (const e of entries) {
    if (e.date.slice(0, 4) !== y) continue;
    for (const l of e.lines) m.set(l.account, (m.get(l.account) ?? 0) + l.debit - l.credit);
  }
  return m;
}

route('POST', `${B}/close-year`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  requireOwner(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const year = yearOf(b.year);
  if (books.closedYears.includes(year)) fail('YEAR_CLOSED', 'year already closed');
  const prevOpen = all<{ year: number }>('SELECT DISTINCT year FROM acc_entries WHERE hid = ? AND entity_id = ? AND year < ?', ctx.hid, books.entityId, year)
    .some((r) => !books.closedYears.includes(r.year));
  if (prevOpen) fail('PREVIOUS_YEAR_OPEN', 'an earlier year is open');
  const fw = books.framework;
  const date = `${year}-12-31`;
  const base = { entityId: books.entityId, date, journal: 'CL', pieceRef: `CL${year}`, reversalOf: null };
  const created: Entry[] = [];
  if (fw === 'fr') {
    const label = `Clôture ${year}`;
    const lines = closingLines(yearBalances(entriesOf(ctx.hid, books.entityId), year), (c) => c.startsWith('6') || c.startsWith('7'), label, '120', '129');
    if (lines.length) created.push(insertEntry(ctx, { ...base, label, lines }));
  } else {
    const label = `Закрытие ${year}`;
    const l1 = closingLines(yearBalances(entriesOf(ctx.hid, books.entityId), year), (c) => c.startsWith('90.') || c.startsWith('91.'), label, '99', '99');
    if (l1.length) created.push(insertEntry(ctx, { ...base, label, lines: l1 }));
    const bal99 = yearBalances(entriesOf(ctx.hid, books.entityId), year);
    const l2 = closingLines(bal99, (c) => inAccount('ru', '99', c), label, '84', '84');
    if (l2.length) created.push(insertEntry(ctx, { ...base, label, lines: l2 }));
  }
  const closed = [...books.closedYears, year].sort((x, y) => x - y);
  run('UPDATE acc_books SET closed_years = ? WHERE hid = ? AND entity_id = ?', JSON.stringify(closed), ctx.hid, books.entityId);
  return { year, entries: created.map(entryJson) };
});

// ---------- VAT ----------
route('GET', `${B}/vat`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  const from = optDateQ(req, 'from');
  const to = optDateQ(req, 'to');
  const fw = books.framework;
  let collected = 0;
  let deductible = 0;
  for (const e of entriesOf(ctx.hid, books.entityId)) {
    if ((from && e.date < from) || (to && e.date > to)) continue;
    for (const l of e.lines) {
      if (fw === 'fr') {
        if (inAccount(fw, '44571', l.account)) collected += l.credit - l.debit;
        else if (inAccount(fw, '44566', l.account)) deductible += l.debit - l.credit;
      } else {
        if (inAccount(fw, '68.02', l.account)) collected += l.credit;
        else if (inAccount(fw, '19', l.account)) deductible += l.credit;
      }
    }
  }
  return { collected, deductible, net: collected - deductible };
});

// ---------- FEC ----------
const FEC_HEADER =
  'JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise';

function fecAmount(v: number): string {
  const s = String(v).padStart(3, '0');
  return `${s.slice(0, -2)},${s.slice(-2)}`;
}
const fecDate = (d: string): string => d.replace(/-/g, '');

route('GET', `${B}/fec`, (req) => {
  const ctx = hctx(req);
  const { entity, books } = loadBooks(ctx, req.params.id);
  const year = yearOf(req.query.get('year'));
  if (books.framework !== 'fr') fail('UNSUPPORTED', 'FEC is only available for fr books');
  if (!books.closedYears.includes(year)) fail('YEAR_OPEN', 'year is not closed');
  const names = new Map(chartOf(ctx.hid, books.entityId, 'fr').map((a) => [a.code, a.name]));
  const out = [FEC_HEADER];
  const y = String(year);
  for (const e of entriesOf(ctx.hid, books.entityId)) {
    if (e.date.slice(0, 4) !== y) continue;
    for (const l of e.lines) {
      const partner = l.partnerId ? getRow(ctx.hid, 'entity', l.partnerId)?.data : null;
      out.push(
        [
          e.journal, JOURNAL_LIB[e.journal] ?? e.journal, String(e.number), fecDate(e.date), l.account, names.get(l.account) ?? l.account,
          l.partnerId ?? '', partner?.name ?? '', e.pieceRef, fecDate(e.date), l.label, fecAmount(l.debit), fecAmount(l.credit),
          '', '', fecDate(e.validDate),
          l.currency && l.currency !== books.currency ? fecAmount(l.currencyAmount ?? 0) : '',
          l.currency && l.currency !== books.currency ? l.currency : '',
        ].join('|'),
      );
    }
  }
  const body = out.join('\r\n') + '\r\n';
  return rawRes(200, Buffer.from(body, 'utf8'), {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Disposition': `attachment; filename="${entity.taxId}FEC${year}1231.txt"`,
  });
});

// ---------- consolidation ----------
function activeOwnerships(hid: string, date: string): Array<{ ownerId: string; ownedId: string; p: Rat }> {
  return listLive(hid, 'ownership')
    .filter((o) => o.from <= date && (o.to === null || o.to === undefined || o.to >= date))
    .map((o) => ({ ownerId: o.ownerId, ownedId: o.ownedId, p: Rat.parse(String(o.percent)).div(100) }));
}

/** effective share of `root` in every entity (sum over all paths of share products) */
export function effectiveShares(owns: Array<{ ownerId: string; ownedId: string; p: Rat }>, root: string): Map<string, Rat> {
  const byOwned = new Map<string, Array<{ ownerId: string; p: Rat }>>();
  for (const o of owns) {
    let l = byOwned.get(o.ownedId);
    if (!l) byOwned.set(o.ownedId, (l = []));
    l.push(o);
  }
  const memo = new Map<string, Rat>();
  const visiting = new Set<string>();
  const eff = (x: string): Rat => {
    if (x === root) return new Rat(1n);
    const m = memo.get(x);
    if (m) return m;
    if (visiting.has(x)) return new Rat(0n);
    visiting.add(x);
    let s = new Rat(0n);
    for (const o of byOwned.get(x) ?? []) s = s.add(eff(o.ownerId).mul(o.p));
    visiting.delete(x);
    memo.set(x, s);
    return s;
  };
  const out = new Map<string, Rat>();
  const ids = new Set<string>([root, ...owns.map((o) => o.ownedId)]);
  for (const id of ids) out.set(id, eff(id));
  return out;
}

const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

route('GET', '/api/households/:hid/consolidation', (req) => {
  const ctx = hctx(req);
  if (ctx.entities !== null) fail('FORBIDDEN', 'restricted members cannot consolidate');
  const parentId = req.query.get('parentId');
  if (!parentId) validation('parentId required');
  const year = yearOf(req.query.get('year'));
  const cq = req.query.get('currency');
  let presentation: string | null = null;
  if (cq !== null) {
    if (!/^[A-Z]{3}$/.test(cq)) validation('currency must be three uppercase letters');
    presentation = cq;
  }
  if (!getLive(ctx.hid, 'entity', parentId)) notFound('entity not found');
  const date = `${year}-12-31`;
  const owns = activeOwnerships(ctx.hid, date);
  const controlled = new Set<string>([parentId]);
  for (let changed = true; changed; ) {
    changed = false;
    const sums = new Map<string, Rat>();
    for (const o of owns) {
      if (!controlled.has(o.ownerId) || controlled.has(o.ownedId)) continue;
      sums.set(o.ownedId, (sums.get(o.ownedId) ?? new Rat(0n)).add(o.p));
    }
    for (const [id, s] of sums) {
      if (s.cmp(new Rat(1n, 2n)) > 0 && getLive(ctx.hid, 'entity', id)) {
        controlled.add(id);
        changed = true;
      }
    }
  }
  const perimeter = [parentId, ...[...controlled].filter((id) => id !== parentId).sort(cmpStr)];
  const parentBooks = readBooks(ctx.hid, parentId);
  if (!parentBooks) fail('CONSOLIDATION_MISMATCH', 'parent has no books', { entityId: parentId });
  const booksOf = new Map<string, Books>();
  for (const id of perimeter) {
    const b = readBooks(ctx.hid, id);
    // CHANGE2 §5: book currencies may differ; framework must match
    if (!b || b.framework !== parentBooks.framework) fail('CONSOLIDATION_MISMATCH', 'books differ', { entityId: id });
    booksOf.set(id, b);
  }
  const P = presentation ?? parentBooks.currency;
  const fw = parentBooks.framework;
  const inPerimeter = new Set(perimeter);
  const equityOf = (f: Framework) => (code: string): boolean =>
    f === 'fr' ? ['10', '11', '12'].some((p) => code.startsWith(p)) : ['80', '84', '99'].some((p) => inAccount('ru', p, code));
  const equity = equityOf(fw);
  // result and equity accounts are translated line by line at the rate of the line date
  const perLine = (code: string): boolean =>
    fw === 'fr'
      ? ['10', '11', '12', '6', '7'].some((p) => code.startsWith(p))
      : ['80', '84', '90.01', '90.02', '90.03', '91.01', '91.02', '99'].some((p) => inAccount('ru', p, code));
  const rates = ratesOf(ctx);
  const missing = new Missing();
  const conv = (amount: number, B: string, d: string): number => {
    if (B === P) return amount;
    const k = tryRatio(rates, B, P, d, missing);
    return k ? R(k.mul(amount)) : 0;
  };
  const accounts = new Map<string, number>();
  const ic = new Map<string, number>();
  const capital = new Map<string, number>();
  const translation = new Map<string, number>();
  const pairKey = (x: string, y: string): string => (x < y ? `${x}|${y}` : `${y}|${x}`);
  for (const id of perimeter) {
    const B = booksOf.get(id)!.currency;
    const keptGroups = new Map<string, number>();
    const icGroups = new Map<string, { code: string; partner: string; sum: number }>();
    let S = 0;
    let cap = 0;
    for (const e of entriesOf(ctx.hid, id)) {
      if (e.date > date) continue;
      for (const l of e.lines) {
        const dc = l.debit - l.credit;
        const excluded = !!l.partnerId && inPerimeter.has(l.partnerId);
        if (perLine(l.account)) {
          const v = conv(dc, B, e.date);
          S += v;
          if (excluded) {
            const k = pairKey(id, l.partnerId!);
            ic.set(k, (ic.get(k) ?? 0) + v);
          } else {
            accounts.set(l.account, (accounts.get(l.account) ?? 0) + v);
            if (equity(l.account)) cap -= v;
          }
        } else if (excluded) {
          const k = `${l.account}|${l.partnerId}`;
          const g = icGroups.get(k);
          if (g) g.sum += dc;
          else icGroups.set(k, { code: l.account, partner: l.partnerId!, sum: dc });
        } else keptGroups.set(l.account, (keptGroups.get(l.account) ?? 0) + dc);
      }
    }
    for (const [code, sum] of keptGroups) {
      const v = conv(sum, B, date);
      S += v;
      accounts.set(code, (accounts.get(code) ?? 0) + v);
      if (equity(code)) cap -= v;
    }
    for (const g of icGroups.values()) {
      const v = conv(g.sum, B, date);
      S += v;
      const k = pairKey(id, g.partner);
      ic.set(k, (ic.get(k) ?? 0) + v);
    }
    capital.set(id, cap + S);
    translation.set(id, S);
  }
  const shares = effectiveShares(owns, parentId);
  // CHANGE2 §5: associates — outside the perimeter, effective interest ≥ 20 %, with books (equity method)
  const associates: Array<{ entityId: string; interest: string; equity: number; share: number }> = [];
  const pending: Array<{ id: string; interest: Rat; B: string; f: Framework; sum: number; has: boolean }> = [];
  for (const [id, interest] of [...shares.entries()].sort((x, y) => cmpStr(x[0], y[0]))) {
    if (inPerimeter.has(id) || interest.cmp(new Rat(1n, 5n)) < 0 || !getLive(ctx.hid, 'entity', id)) continue;
    const ab = readBooks(ctx.hid, id);
    if (!ab) continue;
    const eq = equityOf(ab.framework);
    let sum = 0;
    let has = false;
    for (const e of entriesOf(ctx.hid, id)) {
      if (e.date > date) continue;
      for (const l of e.lines) {
        if (!eq(l.account)) continue;
        has = true;
        sum += l.debit - l.credit;
      }
    }
    if (has && ab.currency !== P) tryRatio(rates, ab.currency, P, date, missing);
    pending.push({ id, interest, B: ab.currency, f: ab.framework, sum, has });
  }
  missing.throwIf();
  for (const a of pending) {
    const eqAmount = a.has ? 0 - conv(a.sum, a.B, date) : 0;
    const share = R(a.interest.mul(eqAmount));
    associates.push({ entityId: a.id, interest: a.interest.mul(100).toFixed(6), equity: eqAmount, share });
  }
  const minorityInterests: any[] = [];
  let totalMinority = 0;
  for (const id of perimeter.slice(1)) {
    const share = shares.get(id) ?? new Rat(0n);
    if (share.cmp(1) >= 0) continue;
    const amount = Number(new Rat(1n).sub(share).mul(capital.get(id) ?? 0).roundHalfAway());
    minorityInterests.push({ entityId: id, amount });
    totalMinority += amount;
  }
  const translationList = perimeter.filter((id) => (translation.get(id) ?? 0) !== 0).map((id) => ({ entityId: id, amount: translation.get(id)! }));
  return {
    parentId,
    year,
    currency: P,
    perimeter: perimeter.map((id) => ({ entityId: id, interest: (id === parentId ? new Rat(1n) : shares.get(id) ?? new Rat(0n)).mul(100).toFixed(6) })),
    accounts: [...accounts.entries()].filter(([, v]) => v !== 0).sort((a, b) => cmpStr(a[0], b[0])).map(([code, balance]) => ({ code, balance })),
    intercompany: [...ic.entries()]
      .filter(([, v]) => v !== 0)
      .sort((x, y) => cmpStr(x[0], y[0]))
      .map(([k, difference]) => {
        const [a, b] = k.split('|');
        return { a, b, difference };
      }),
    minorityInterests,
    totalMinority,
    translation: translationList,
    totalTranslation: translationList.reduce((t, x) => t + x.amount, 0),
    associates,
    totalAssociates: associates.reduce((t, x) => t + x.share, 0),
  };
});

// ---------- backup / cleanup ----------
backupParts.push({
  key: 'books',
  dump(ctx) {
    return all<any>('SELECT * FROM acc_books WHERE hid = ? ORDER BY rowid', ctx.hid).map((r) => ({
      ...booksJson(readBooks(ctx.hid, r.entity_id)!),
      chart: all<any>('SELECT code, name, currency FROM acc_chart WHERE hid = ? AND entity_id = ? ORDER BY ord', ctx.hid, r.entity_id).map((c) =>
        c.currency ? { code: c.code, name: c.name, currency: c.currency } : { code: c.code, name: c.name },
      ),
    }));
  },
  restore(ctx, data) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) validation('books must be an array');
    for (const b of data) {
      if (!isObj(b) || typeof b.entityId !== 'string' || (b.framework !== 'ru' && b.framework !== 'fr') || !isCurrency(b.currency)) validation('invalid books');
      if (!getLive(ctx.hid, 'entity', b.entityId)) validation('books reference an unknown entity');
      const years = Array.isArray(b.closedYears) ? b.closedYears.filter((y: unknown) => Number.isInteger(y)) : [];
      run('INSERT INTO acc_books (hid, entity_id, framework, currency, closed_years) VALUES (?,?,?,?,?)', ctx.hid, b.entityId, b.framework, b.currency, JSON.stringify(years));
      let ord = (get<{ m: number | null }>('SELECT MAX(ord) m FROM acc_chart WHERE hid = ?', ctx.hid)?.m ?? 0) + 1;
      for (const c of Array.isArray(b.chart) ? b.chart : []) {
        if (!isObj(c) || typeof c.code !== 'string' || typeof c.name !== 'string') validation('invalid chart');
        const cur = typeof c.currency === 'string' && /^[A-Z]{3}$/.test(c.currency) ? c.currency : null;
        run('INSERT INTO acc_chart (hid, entity_id, code, name, ord, currency) VALUES (?,?,?,?,?,?)', ctx.hid, b.entityId, c.code, c.name, ord++, cur);
      }
    }
  },
});

backupParts.push({
  key: 'entries',
  dump(ctx) {
    return all<any>('SELECT * FROM acc_entries WHERE hid = ? ORDER BY ord', ctx.hid).map((r) => entryJson(rowToEntry(r)));
  },
  restore(ctx, data) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) validation('entries must be an array');
    // entries get new ids in the new household (reversalOf follows)
    const ids = new Map<string, string>();
    for (const e of data) if (isObj(e) && typeof e.id === 'string') ids.set(e.id, uuid());
    // old → new entry ids for later backup parts (fixed assets, dividends; CHANGE.md §5)
    (ctx as any).entryIdMap = ids;
    for (const e of data) {
      if (!isObj(e) || typeof e.id !== 'string' || typeof e.entityId !== 'string' || !isDate(e.date) || !Number.isInteger(e.number) || !Array.isArray(e.lines)) {
        validation('invalid entry');
      }
      if (!readBooks(ctx.hid, e.entityId)) validation('entry references unknown books');
      if (e.reversalOf !== null && e.reversalOf !== undefined && !ids.has(e.reversalOf)) validation('entry references unknown entry');
      insertEntry(ctx, {
        id: ids.get(e.id)!,
        entityId: e.entityId,
        number: e.number,
        date: e.date,
        journal: String(e.journal),
        label: String(e.label),
        pieceRef: String(e.pieceRef),
        lines: e.lines.map((l: any): Line => ({
          account: String(l.account), debit: Number(l.debit), credit: Number(l.credit), label: String(l.label), partnerId: l.partnerId ?? null,
          ...(typeof l.currency === 'string' && Number.isSafeInteger(l.currencyAmount) ? { currency: l.currency, currencyAmount: l.currencyAmount } : {}),
        })),
        validDate: typeof e.validDate === 'string' ? e.validDate : todayOf(ctx),
        reversalOf: e.reversalOf ? ids.get(e.reversalOf)! : null,
      });
    }
  },
});

// CHANGE2 §7: DATA_DIR of the previous version — add the sub-account currency column and give every stored line
// `currency` = book currency and `currencyAmount` = line amount. In place: no version/seq/journal/audit changes.
registerMigration('acc-line-currency', () => {
  if (!all<{ name: string }>('PRAGMA table_info(acc_chart)').some((c) => c.name === 'currency')) {
    run('ALTER TABLE acc_chart ADD COLUMN currency TEXT');
  }
  const cur = new Map<string, string>();
  for (const b of all<{ hid: string; entity_id: string; currency: string }>('SELECT hid, entity_id, currency FROM acc_books')) cur.set(`${b.hid}|${b.entity_id}`, b.currency);
  for (const r of all<{ hid: string; id: string; entity_id: string; lines: string }>('SELECT hid, id, entity_id, lines FROM acc_entries')) {
    const lines: Line[] = JSON.parse(r.lines);
    if (lines.every((l) => typeof l.currency === 'string' && typeof l.currencyAmount === 'number')) continue;
    const next = withLineCurrency(lines, () => cur.get(`${r.hid}|${r.entity_id}`) ?? '');
    run('UPDATE acc_entries SET lines = ? WHERE hid = ? AND id = ?', JSON.stringify(next), r.hid, r.id);
  }
});

householdDeleters.push((hid) => {
  run('DELETE FROM acc_books WHERE hid = ?', hid);
  run('DELETE FROM acc_chart WHERE hid = ?', hid);
  run('DELETE FROM acc_entries WHERE hid = ?', hid);
});

