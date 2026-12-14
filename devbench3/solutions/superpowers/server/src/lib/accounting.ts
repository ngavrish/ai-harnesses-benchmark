/** ACCOUNTING.md (+ ENTITIES.md §3 effective percents): books, chart, entries, reports, closing, FEC, consolidation. Pure. */
import { LibError } from './errors.js';
import { type Frac, ZERO, ONE, add, mul, sub, cmp, frac, parseDecimal, roundHalfAway, toFixed } from './frac.js';
import { isValidDate } from './tz.js';
import { convertAmount, crossRate, type RateFn } from './fx.js';

export type Framework = 'ru' | 'fr';
export type Journal = 'AC' | 'VE' | 'BQ' | 'OD' | 'CL';

export interface ChartAccount {
  code: string;
  name: string;
  /** CHANGE2 §2: currency of a currency subaccount (null/absent = books currency). */
  currency?: string | null;
}
export interface ChartRow extends ChartAccount {
  custom: boolean;
}

export interface EntryLine {
  account: string;
  debit: number;
  credit: number;
  label: string;
  partnerId: string | null;
  /** CHANGE2 §3: line currency and amount in it (always set on stored entries; filled by the server). */
  currency?: string;
  currencyAmount?: number;
}

/** Entry draft (validated input, before the server adds id/number/validDate). */
export interface EntryDraft {
  date: string;
  journal: Journal;
  label: string;
  pieceRef: string;
  lines: EntryLine[];
}

export interface Entry extends EntryDraft {
  id: string;
  entityId: string;
  number: number;
  validDate: string;
  reversalOf: string | null;
}

/** Minimal entry shape for reports. */
export type EntryLike = Pick<Entry, 'date' | 'journal' | 'lines'> & Partial<Pick<Entry, 'number' | 'id'>>;

const a = (code: string, name: string): ChartAccount => ({ code, name });

/** Built-in ru chart (приказ Минфина № 94н), verbatim. */
export const RU_CHART: readonly ChartAccount[] = [
  a('01', 'Основные средства'), a('19', 'НДС по приобретённым ценностям'), a('41', 'Товары'), a('50', 'Касса'),
  a('51', 'Расчётные счета'), a('52', 'Валютные счета'), a('58', 'Финансовые вложения'),
  a('60', 'Расчёты с поставщиками и подрядчиками'), a('62', 'Расчёты с покупателями и заказчиками'),
  a('66', 'Расчёты по краткосрочным кредитам и займам'), a('67', 'Расчёты по долгосрочным кредитам и займам'),
  a('68.01', 'НДФЛ'), a('68.02', 'НДС'), a('68.04', 'Налог на прибыль'), a('70', 'Расчёты с персоналом по оплате труда'),
  a('75', 'Расчёты с учредителями'), a('76', 'Расчёты с разными дебиторами и кредиторами'), a('80', 'Уставный капитал'),
  a('84', 'Нераспределённая прибыль (непокрытый убыток)'), a('90.01', 'Выручка'), a('90.02', 'Себестоимость продаж'),
  a('90.03', 'НДС'), a('91.01', 'Прочие доходы'), a('91.02', 'Прочие расходы'), a('99', 'Прибыли и убытки'),
  // CHANGE.md §2
  a('02', 'Амортизация основных средств'),
];

/** Built-in fr chart (PCG), verbatim. */
export const FR_CHART: readonly ChartAccount[] = [
  a('101', 'Capital'), a('106', 'Réserves'), a('120', "Résultat de l'exercice (bénéfice)"),
  a('129', "Résultat de l'exercice (perte)"), a('164', 'Emprunts auprès des établissements de crédit'), a('211', 'Terrains'),
  a('213', 'Constructions'), a('261', 'Titres de participation'), a('401', 'Fournisseurs'), a('411', 'Clients'),
  a('421', 'Personnel - rémunérations dues'), a('44566', 'TVA sur autres biens et services'), a('44571', 'TVA collectée'),
  a('455', 'Associés - comptes courants'), a('512', 'Banques'), a('530', 'Caisse'),
  a('606', 'Achats non stockés de matière et fournitures'), a('613', 'Locations'),
  a('622', "Rémunérations d'intermédiaires et honoraires"), a('641', 'Rémunérations du personnel'),
  a('661', "Charges d'intérêts"), a('706', 'Prestations de services'), a('761', 'Produits de participations'),
  // CHANGE.md §2
  a('2813', 'Amortissements des constructions'), a('442', "Contributions, impôts et taxes recouvrés pour le compte de l'État"),
  a('457', 'Associés - dividendes à payer'), a('6811', 'Dotations aux amortissements sur immobilisations incorporelles et corporelles'),
  // CHANGE2.md §4
  a('1515', 'Provisions pour pertes de change'), a('476', 'Différence de conversion - Actif'),
  a('477', 'Différence de conversion - Passif'), a('666', 'Pertes de change financières'),
  a('6865', 'Dotations aux provisions financières'), a('766', 'Gains de change financiers'),
];

/** CHANGE2 §2: built-in parents that may carry currency subaccounts. */
export const CURRENCY_PARENTS: Record<Framework, readonly string[]> = {
  ru: ['52', '58', '60', '62', '66', '67', '76'],
  fr: ['164', '401', '411', '455', '512'],
};

/** Built-in root of a (custom) code: ru — the part before the last `.NN` chain that is built-in; fr — longest built-in prefix. */
export function builtinRoot(fw: Framework, code: string): string | null {
  const builtins = (fw === 'ru' ? RU_CHART : FR_CHART).map((x) => x.code);
  let best: string | null = null;
  for (const b of builtins) if (isUnder(fw, code, b) && (best === null || b.length > best.length)) best = b;
  return best;
}

/** Fills the CHANGE2 §3 line fields (`currency` = books currency, `currencyAmount` = line amount) where missing. */
export function normalizeLine(l: EntryLine, bookCurrency: string): EntryLine {
  if (typeof l.currency === 'string' && typeof l.currencyAmount === 'number') return l;
  return { ...l, currency: bookCurrency, currencyAmount: l.debit || l.credit };
}

export function builtinChart(fw: Framework): ChartAccount[] {
  return (fw === 'ru' ? RU_CHART : FR_CHART).map((x) => ({ ...x }));
}

const strCmp = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);

/** `GET …/chart` rows: built-in + custom, by code (string comparison). */
export function chartRows(fw: Framework, custom: ChartAccount[]): ChartRow[] {
  return [
    ...builtinChart(fw).map((x) => ({ ...x, custom: false })),
    ...custom.map((x) => (x.currency ? { code: x.code, name: x.name, custom: true, currency: x.currency } : { code: x.code, name: x.name, custom: true })),
  ].sort((p, q) => strCmp(p.code, q.code));
}

/** True if `code` is a (direct or indirect) subaccount of `parent`: ru `parent.` prefix, fr longer digit prefix. */
export function isSubaccountOf(fw: Framework, code: string, parent: string): boolean {
  return fw === 'ru' ? code.startsWith(parent + '.') : code.length > parent.length && code.startsWith(parent);
}

/** True if `code` falls under `base` (itself or any subaccount). */
export function isUnder(fw: Framework, code: string, base: string): boolean {
  return code === base || isSubaccountOf(fw, code, base);
}

/** Leaf = account with no subaccounts among `allCodes`. */
export function isLeaf(fw: Framework, code: string, allCodes: Iterable<string>): boolean {
  for (const c of allCodes) if (isSubaccountOf(fw, c, code)) return false;
  return true;
}

// eslint-disable-next-line no-control-regex
const BAD_TEXT = /[|\u0000-\u001f\u007f-\u009f]/;
const cpLen = (s: string): number => [...s].length;
const okText = (v: unknown, min: number, max: number): v is string =>
  typeof v === 'string' && cpLen(v) >= min && cpLen(v) <= max && !BAD_TEXT.test(v);
const vfail = (message: string, field?: string): never => {
  throw new LibError('VALIDATION', message, field ? { field } : undefined);
};

/**
 * Validate `POST …/chart {"code","name"}`. `existingCodes` = all codes in the chart (built-in + custom);
 * `codesWithEntries` = accounts having at least one entry line.
 * VALIDATION (format/name) → DUPLICATE (code taken) → IN_USE (parent already has entries). Returns {code,name,parent}.
 */
export function validateCustomAccount(
  fw: Framework, input: unknown, existingCodes: Iterable<string>, codesWithEntries: Iterable<string>, bookCurrency?: string,
): ChartAccount & { parent: string; currency: string | null } {
  const o = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const { code, name } = o;
  if (typeof code !== 'string') return vfail('code required', 'code');
  if (!okText(name, 1, 100)) return vfail('name must be 1..100 chars without | or control characters', 'name');
  const currency = o.currency === undefined || o.currency === null ? null : o.currency;
  if (currency !== null) {
    if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return vfail('currency must be 3 uppercase letters', 'currency');
    if (currency === bookCurrency) return vfail('currency must differ from the books currency', 'currency');
    const root = builtinRoot(fw, code);
    if (root === null || root === code || !CURRENCY_PARENTS[fw].includes(root)) {
      return vfail(`currency subaccounts are allowed only under ${CURRENCY_PARENTS[fw].join(', ')}`, 'currency');
    }
  }
  const builtins = (fw === 'ru' ? RU_CHART : FR_CHART).map((x) => x.code);
  const existing = [...existingCodes];
  let parent: string | undefined;
  if (fw === 'ru') {
    const m = /^(.+)\.(\d{2})$/.exec(code);
    if (!m || !builtins.includes(m[1])) return vfail('ru subaccount code must be <built-in code>.<2 digits>', 'code');
    parent = m[1];
  } else {
    if (!/^\d+$/.test(code) || !builtins.some((b) => code.length > b.length && code.startsWith(b))) {
      return vfail('fr subaccount code must be digits starting with a built-in code', 'code');
    }
    parent = existing.filter((c) => code.length > c.length && code.startsWith(c)).sort((p, q) => q.length - p.length)[0];
  }
  if (existing.includes(code) || builtins.includes(code)) throw new LibError('DUPLICATE', 'account code already exists');
  const used = new Set(codesWithEntries);
  if (parent !== undefined && used.has(parent)) throw new LibError('IN_USE', 'parent account already has entries');
  return { code, name: name as string, parent: parent as string, currency: currency as string | null };
}

/**
 * Validate `POST …/entries` input. Check order: VALIDATION (format, journal, texts, lines, unknown/non-leaf account,
 * partner) → UNBALANCED {difference = Σdebit − Σcredit} → YEAR_CLOSED.
 * `chartCodes` = all chart codes; `entityId` = own entity (partnerId must differ); `partnerIds` (optional) = known entity ids.
 * Journal `CL` only when `allowClosingJournal`.
 */
export function validateEntry(input: unknown, ctx: {
  framework: Framework;
  chartCodes: Iterable<string>;
  entityId?: string;
  partnerIds?: Iterable<string>;
  closedYears?: number[];
  allowClosingJournal?: boolean;
  /** CHANGE2 §3: books currency, currency subaccounts (code → currency) and rates for converting their lines. */
  bookCurrency?: string;
  currencyOf?: Map<string, string>;
  rate?: RateFn;
}): EntryDraft {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return vfail('body must be an object');
  const o = input as Record<string, unknown>;
  if (!isValidDate(o.date)) return vfail('date must be YYYY-MM-DD', 'date');
  const journals = ctx.allowClosingJournal ? ['AC', 'VE', 'BQ', 'OD', 'CL'] : ['AC', 'VE', 'BQ', 'OD'];
  if (typeof o.journal !== 'string' || !journals.includes(o.journal)) return vfail('journal invalid', 'journal');
  if (!okText(o.label, 1, 200)) return vfail('label must be 1..200 chars', 'label');
  if (!okText(o.pieceRef, 1, 50)) return vfail('pieceRef must be 1..50 chars', 'pieceRef');
  if (!Array.isArray(o.lines) || o.lines.length < 2) return vfail('at least two lines required', 'lines');
  const codes = [...ctx.chartCodes];
  const codeSet = new Set(codes);
  const partners = ctx.partnerIds ? new Set(ctx.partnerIds) : null;
  const lines: EntryLine[] = [];
  let dr = 0;
  let cr = 0;
  for (const raw of o.lines) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return vfail('line must be an object', 'lines');
    const l = raw as Record<string, unknown>;
    const debit = l.debit === undefined ? 0 : l.debit;
    const credit = l.credit === undefined ? 0 : l.credit;
    const isAmt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
    if (!isAmt(debit) || !isAmt(credit) || (debit > 0) === (credit > 0)) {
      return vfail('exactly one of debit/credit must be a positive integer, the other 0', 'lines');
    }
    if (typeof l.account !== 'string' || !codeSet.has(l.account) || !isLeaf(ctx.framework, l.account, codes)) {
      return vfail('unknown or non-leaf account', 'lines');
    }
    let label = o.label as string;
    if (l.label !== undefined && l.label !== null) {
      if (!okText(l.label, 1, 200)) return vfail('line label must be 1..200 chars', 'lines');
      label = l.label;
    }
    const partnerId = l.partnerId === undefined ? null : l.partnerId;
    if (partnerId !== null) {
      if (typeof partnerId !== 'string' || partnerId === ctx.entityId || (partners && !partners.has(partnerId))) {
        return vfail('partnerId must be another entity or null', 'lines');
      }
    }
    dr += debit;
    cr += credit;
    lines.push({ account: l.account, debit, credit, label, partnerId: partnerId as string | null });
  }
  if (ctx.bookCurrency !== undefined) {
    // CHANGE2 §3: lines on currency subaccounts are given in that currency → convert at k(V→B, date); RATE_MISSING first.
    const bc = ctx.bookCurrency;
    const date = o.date as string;
    const ks = lines.map((l) => {
      const v = ctx.currencyOf?.get(l.account);
      return v === undefined || v === bc ? null : { v, k: crossRate(ctx.rate ?? (() => null), v, bc, date) };
    });
    dr = 0;
    cr = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const x = ks[i];
      if (x === null) {
        lines[i] = { ...l, currency: bc, currencyAmount: l.debit || l.credit };
      } else {
        const amt = l.debit || l.credit;
        const conv = convertAmount(amt, x.k);
        if (conv === 0) return vfail('line amount converts to 0 in the books currency', 'lines');
        lines[i] = { ...l, debit: l.debit > 0 ? conv : 0, credit: l.credit > 0 ? conv : 0, currency: x.v, currencyAmount: amt };
      }
      dr += lines[i].debit;
      cr += lines[i].credit;
    }
  }
  if (dr !== cr) throw new LibError('UNBALANCED', 'debits and credits differ', { difference: dr - cr });
  if (ctx.closedYears?.includes(+(o.date as string).slice(0, 4))) throw new LibError('YEAR_CLOSED', 'year is closed');
  return { date: o.date as string, journal: o.journal as Journal, label: o.label as string, pieceRef: o.pieceRef as string, lines };
}

/** Next `number` for an entry dated `date`: 1 + max number of existing entries of the same year (entity-scoped list). */
export function nextEntryNumber(existing: { date: string; number: number }[], date: string): number {
  const y = date.slice(0, 4);
  let max = 0;
  for (const e of existing) if (e.date.slice(0, 4) === y && e.number > max) max = e.number;
  return max + 1;
}

/**
 * Reversal draft: swapped debit/credit, same journal/pieceRef/line labels/partners, label "Сторно <n>" / "Extourne <n>".
 * Errors: bad date → VALIDATION; `alreadyReversed` → ALREADY_REVERSED; date in `closedYears` → YEAR_CLOSED.
 */
export function buildReversal(
  original: Pick<Entry, 'id' | 'number' | 'journal' | 'pieceRef' | 'lines'>, date: unknown, fw: Framework,
  opts: { alreadyReversed?: boolean; closedYears?: number[] } = {},
): EntryDraft & { reversalOf: string } {
  if (!isValidDate(date)) return vfail('date must be YYYY-MM-DD', 'date');
  if (opts.alreadyReversed) throw new LibError('ALREADY_REVERSED', 'entry already reversed');
  if (opts.closedYears?.includes(+date.slice(0, 4))) throw new LibError('YEAR_CLOSED', 'year is closed');
  return {
    date, journal: original.journal, label: `${fw === 'ru' ? 'Сторно' : 'Extourne'} ${original.number}`,
    pieceRef: original.pieceRef, reversalOf: original.id,
    lines: original.lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })),
  };
}

/** Entries sorted by date, then number (stable). */
export function sortEntries<T extends { date: string; number?: number }>(entries: T[]): T[] {
  return [...entries].sort((p, q) => strCmp(p.date, q.date) || (p.number ?? 0) - (q.number ?? 0));
}

/** `GET …/entries?from&to&account` filter (inclusive dates) + sort. */
export function filterEntries<T extends EntryLike & { number: number }>(
  entries: T[], q: { from?: string; to?: string; account?: string },
): T[] {
  return sortEntries(entries.filter((e) =>
    (!q.from || e.date >= q.from) && (!q.to || e.date <= q.to) && (!q.account || e.lines.some((l) => l.account === q.account))));
}

export interface TrialRow {
  code: string;
  name: string;
  openingDebit: number;
  openingCredit: number;
  debit: number;
  credit: number;
  closingDebit: number;
  closingCredit: number;
}

/**
 * Trial balance: opening = lines dated < from; turnover = [from, to]; balances collapsed to one side.
 * Rows: leaves (of `chart`) with any non-zero column, by code. `chart` supplies names (all codes).
 */
export function trialBalance(fw: Framework, chart: ChartAccount[], entries: EntryLike[], from: string, to: string): {
  rows: TrialRow[]; totals: Omit<TrialRow, 'code' | 'name'>;
} {
  const acc = new Map<string, { o: number; d: number; c: number }>();
  for (const e of entries) {
    if (e.date > to) continue;
    for (const l of e.lines) {
      const x = acc.get(l.account) ?? { o: 0, d: 0, c: 0 };
      if (e.date < from) x.o += l.debit - l.credit;
      else {
        x.d += l.debit;
        x.c += l.credit;
      }
      acc.set(l.account, x);
    }
  }
  const codes = chart.map((c) => c.code);
  const names = new Map(chart.map((c) => [c.code, c.name]));
  const rows: TrialRow[] = [];
  const totals = { openingDebit: 0, openingCredit: 0, debit: 0, credit: 0, closingDebit: 0, closingCredit: 0 };
  for (const [code, x] of [...acc].sort((p, q) => strCmp(p[0], q[0]))) {
    if (!isLeaf(fw, code, codes)) continue;
    const close = x.o + x.d - x.c;
    const r: TrialRow = {
      code, name: names.get(code) ?? '', openingDebit: Math.max(x.o, 0), openingCredit: Math.max(-x.o, 0),
      debit: x.d, credit: x.c, closingDebit: Math.max(close, 0), closingCredit: Math.max(-close, 0),
    };
    if (!(r.openingDebit || r.openingCredit || r.debit || r.credit || r.closingDebit || r.closingCredit)) continue;
    rows.push(r);
    for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += r[k];
  }
  return { rows, totals };
}

/** Σ(debit − credit) of lines matching `pred` over entries matching `epred`. */
function net(entries: EntryLike[], epred: (e: EntryLike) => boolean, pred: (code: string) => boolean): number {
  let s = 0;
  for (const e of entries) if (epred(e)) for (const l of e.lines) if (pred(l.account)) s += l.debit - l.credit;
  return s;
}

/** Income statement for `year` (excluding journal CL). */
export function incomeStatement(fw: Framework, entries: EntryLike[], year: number): {
  year: number; revenue: number; expenses: number; result: number;
} {
  const y = String(year).padStart(4, '0');
  const inYear = (e: EntryLike): boolean => e.date.slice(0, 4) === y && e.journal !== 'CL';
  let revenue: number;
  let expenses: number;
  if (fw === 'fr') {
    revenue = -net(entries, inYear, (c) => c.startsWith('7'));
    expenses = net(entries, inYear, (c) => c.startsWith('6'));
  } else {
    const u = (...bases: string[]) => (c: string): boolean => bases.some((b) => isUnder('ru', c, b));
    revenue = -net(entries, inYear, u('90.01', '91.01')) - net(entries, inYear, u('90.03'));
    expenses = net(entries, inYear, u('90.02', '91.02'));
  }
  return { year, revenue: revenue + 0, expenses: expenses + 0, result: revenue - expenses + 0 };
}

/**
 * `close-year` preconditions: year in `closedYears` → YEAR_CLOSED; an earlier year that has entries and is not closed →
 * PREVIOUS_YEAR_OPEN (`entryYears` = years having entries).
 */
export function checkCloseYear(year: number, closedYears: number[], entryYears: Iterable<number>): void {
  if (closedYears.includes(year)) throw new LibError('YEAR_CLOSED', 'year already closed');
  for (const y of entryYears) {
    if (y < year && !closedYears.includes(y)) throw new LibError('PREVIOUS_YEAR_OPEN', 'an earlier year is open', { year: y });
  }
}

function zeroingLines(balances: Map<string, number>, label: string): { lines: EntryLine[]; net: number } {
  const lines: EntryLine[] = [];
  let n = 0;
  for (const [code, b] of [...balances].sort((p, q) => strCmp(p[0], q[0]))) {
    if (b === 0) continue;
    lines.push({ account: code, debit: b < 0 ? -b : 0, credit: b > 0 ? b : 0, label, partnerId: null });
    n -= b; // debit − credit of the zeroing line = −b
  }
  return { lines, net: n };
}

function yearBalances(entries: EntryLike[], year: string, pred: (code: string) => boolean): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of entries) {
    if (e.date.slice(0, 4) !== year) continue;
    for (const l of e.lines) if (pred(l.account)) m.set(l.account, (m.get(l.account) ?? 0) + l.debit - l.credit);
  }
  return m;
}

/**
 * Closing entries for `year` (journal CL, date YYYY-12-31, label "Clôture <y>"/"Закрытие <y>", pieceRef "CL<y>").
 * fr: one entry zeroing class 6/7 leaves, result on 120 (credit, profit) / 129 (debit, loss), result line last.
 * ru: entry 1 zeroes 90.*, 91.* leaves against 99 (99 line last); entry 2 moves the 99 balance (year lines + entry 1) to 84.
 * Zero result → no result line; nothing to close → no entry. Lines by code. Caller numbers them in array order.
 */
export function closeYearEntries(fw: Framework, entries: EntryLike[], year: number): EntryDraft[] {
  const y = String(year).padStart(4, '0');
  const label = fw === 'fr' ? `Clôture ${y}` : `Закрытие ${y}`;
  const base = { date: `${y}-12-31`, journal: 'CL' as const, label, pieceRef: `CL${y}` };
  const out: EntryDraft[] = [];
  const resultLine = (account: string, n: number): EntryLine =>
    ({ account, debit: n < 0 ? -n : 0, credit: n > 0 ? n : 0, label, partnerId: null });
  if (fw === 'fr') {
    const z = zeroingLines(yearBalances(entries, y, (c) => c.startsWith('6') || c.startsWith('7')), label);
    if (z.lines.length === 0) return [];
    // z.net = Σ(debit − credit) of zeroing lines; result line must offset it: credit z.net on 120 if > 0.
    if (z.net !== 0) z.lines.push(resultLine(z.net > 0 ? '120' : '129', z.net));
    return [{ ...base, lines: z.lines }];
  }
  const z = zeroingLines(yearBalances(entries, y, (c) => isUnder('ru', c, '90') || isUnder('ru', c, '91')), label);
  if (z.lines.length > 0) {
    if (z.net !== 0) z.lines.push(resultLine('99', z.net));
    out.push({ ...base, lines: z.lines });
  }
  const b99 = (yearBalances(entries, y, (c) => c === '99').get('99') ?? 0) - z.net;
  if (b99 !== 0) {
    // zero 99 (line −b99 in debit−credit terms), counterpart on 84
    out.push({ ...base, lines: [resultLine('99', b99), resultLine('84', -b99)] });
  }
  return out;
}

/** VAT for [from, to] (inclusive). */
export function vatReport(fw: Framework, entries: EntryLike[], from: string, to: string): {
  collected: number; deductible: number; net: number;
} {
  let collected = 0;
  let deductible = 0;
  for (const e of entries) {
    if (e.date < from || e.date > to) continue;
    for (const l of e.lines) {
      if (fw === 'fr') {
        if (isUnder('fr', l.account, '44571')) collected += l.credit - l.debit;
        if (isUnder('fr', l.account, '44566')) deductible += l.debit - l.credit;
      } else {
        if (isUnder('ru', l.account, '68.02')) collected += l.credit;
        if (isUnder('ru', l.account, '19')) deductible += l.credit;
      }
    }
  }
  return { collected, deductible, net: collected - deductible };
}

// ---------------------------------------------------------------- books / SIREN

/** SIREN: exactly 9 digits with a valid Luhn checksum. */
export function isValidSiren(s: unknown): boolean {
  if (typeof s !== 'string' || !/^\d{9}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = +s[8 - i];
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * Validate `PUT …/books`: framework ru|fr, currency /^[A-Z]{3}$/ (fr: only EUR) → VALIDATION;
 * entity type individual → VALIDATION; fr with taxId not a valid SIREN → SIREN_INVALID;
 * framework/currency change while `hasEntries` → IN_USE.
 */
export function validateBooks(
  input: unknown, entity: { type: string; taxId: string | null },
  current: { framework: Framework; currency: string } | null, hasEntries: boolean,
): { framework: Framework; currency: string } {
  const o = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  if (o.framework !== 'ru' && o.framework !== 'fr') return vfail('framework must be ru or fr', 'framework');
  if (typeof o.currency !== 'string' || !/^[A-Z]{3}$/.test(o.currency)) return vfail('currency invalid', 'currency');
  if (o.framework === 'fr' && o.currency !== 'EUR') return vfail('fr books must be in EUR', 'currency');
  if (entity.type === 'individual') return vfail('individual entities have no books', 'entityId');
  if (o.framework === 'fr' && !isValidSiren(entity.taxId)) throw new LibError('SIREN_INVALID', 'entity taxId is not a valid SIREN');
  if (current && hasEntries && (current.framework !== o.framework || current.currency !== o.currency)) {
    throw new LibError('IN_USE', 'books already have entries');
  }
  return { framework: o.framework, currency: o.currency };
}

// ---------------------------------------------------------------- FEC

export const FEC_HEADER =
  'JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise';

export const FEC_JOURNAL_LIB: Record<Journal, string> = {
  AC: 'Achats', VE: 'Ventes', BQ: 'Banque', OD: 'Opérations diverses', CL: 'Clôture',
};

/** "YYYY-MM-DD" → "AAAAMMJJ". */
export const fecDate = (d: string): string => d.replace(/-/g, '');

/** Minor units → "1234,50". */
export function fecAmount(cents: number): string {
  const neg = cents < 0;
  const v = Math.abs(cents);
  return `${neg ? '-' : ''}${Math.floor(v / 100)},${String(v % 100).padStart(2, '0')}`;
}

export const fecFilename = (siren: string, year: number): string => `${siren}FEC${String(year).padStart(4, '0')}1231.txt`;

/**
 * FEC text for `year` (fr only; caller checks UNSUPPORTED / YEAR_OPEN): header + one line per entry line,
 * entries of the year by date then number, lines in original order; CRLF after every line incl. the last.
 */
export function generateFec(args: {
  entries: Entry[];
  year: number;
  accountNames: Map<string, string> | Record<string, string>;
  partnerNames: Map<string, string> | Record<string, string>;
  /** CHANGE2 §3: lines whose currency differs get Montantdevise/Idevise. */
  bookCurrency?: string;
}): string {
  const get = (m: Map<string, string> | Record<string, string>, k: string): string =>
    (m instanceof Map ? m.get(k) : m[k]) ?? '';
  const y = String(args.year).padStart(4, '0');
  const out = [FEC_HEADER];
  for (const e of sortEntries(args.entries.filter((x) => x.date.slice(0, 4) === y))) {
    for (const l of e.lines) {
      out.push([
        e.journal, FEC_JOURNAL_LIB[e.journal], String(e.number), fecDate(e.date), l.account, get(args.accountNames, l.account),
        l.partnerId ?? '', l.partnerId ? get(args.partnerNames, l.partnerId) : '', e.pieceRef, fecDate(e.date),
        l.label ?? e.label, fecAmount(l.debit), fecAmount(l.credit), '', '', fecDate(e.validDate),
        ...(args.bookCurrency !== undefined && l.currency !== undefined && l.currency !== args.bookCurrency
          ? [fecAmount(l.currencyAmount ?? 0), l.currency]
          : ['', '']),
      ].join('|'));
    }
  }
  return out.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- ownership / consolidation

export interface OwnershipEdge {
  ownerId: string;
  ownedId: string;
  percent: string;
  from?: string;
  to?: string | null;
}

/** Ownerships in force on `date` (from ≤ date ≤ to, to null = open). */
export function activeOwnerships<T extends OwnershipEdge>(edges: T[], date: string): T[] {
  return edges.filter((e) => (!e.from || e.from <= date) && (e.to === null || e.to === undefined || date <= e.to));
}

/**
 * Effective percent (0..100 scale, exact) of `rootId` in every entity it owns directly or indirectly:
 * sum over all paths of the product of shares. Root itself is excluded. Pass edges already filtered by date.
 * A cycle reachable from root → LibError('OWNERSHIP_CYCLE').
 */
export function effectivePercents(rootId: string, edges: OwnershipEdge[]): Map<string, Frac> {
  const out = new Map<string, Frac>();
  const byOwner = new Map<string, OwnershipEdge[]>();
  for (const e of edges) byOwner.set(e.ownerId, [...(byOwner.get(e.ownerId) ?? []), e]);
  const memo = new Map<string, Map<string, Frac>>(); // node → fraction (0..1) of each descendant
  const visiting = new Set<string>();
  const hundred = frac(100);
  const walk = (node: string): Map<string, Frac> => {
    const cached = memo.get(node);
    if (cached) return cached;
    if (visiting.has(node)) throw new LibError('OWNERSHIP_CYCLE', 'ownership graph has a cycle');
    visiting.add(node);
    const res = new Map<string, Frac>();
    for (const e of byOwner.get(node) ?? []) {
      const p = mul(parseDecimal(e.percent), frac(1, 100));
      res.set(e.ownedId, add(res.get(e.ownedId) ?? ZERO, p));
      for (const [d, f] of walk(e.ownedId)) res.set(d, add(res.get(d) ?? ZERO, mul(p, f)));
    }
    visiting.delete(node);
    memo.set(node, res);
    return res;
  };
  for (const [d, f] of walk(rootId)) if (d !== rootId) out.set(d, mul(f, hundred));
  return out;
}

/** Percent fraction → string with exactly 6 decimals, half away from zero ("43.000000"). */
export const formatPercent6 = (p: Frac): string => toFixed(p, 6);

/**
 * Control perimeter: parent + entities where the sum of shares held by parent and already-controlled entities > 50 %
 * (fixed point). Order: parent, then by id. Edges must already be filtered to the date.
 */
export function controlPerimeter(parentId: string, edges: OwnershipEdge[]): string[] {
  const controlled = new Set([parentId]);
  const fifty = frac(50);
  for (let changed = true; changed;) {
    changed = false;
    const sums = new Map<string, Frac>();
    for (const e of edges) {
      if (!controlled.has(e.ownerId) || controlled.has(e.ownedId)) continue;
      sums.set(e.ownedId, add(sums.get(e.ownedId) ?? ZERO, parseDecimal(e.percent)));
    }
    for (const [id, s] of sums) {
      if (cmp(s, fifty) > 0) {
        controlled.add(id);
        changed = true;
      }
    }
  }
  return [parentId, ...[...controlled].filter((x) => x !== parentId).sort(strCmp)];
}

export interface ConsolidationResult {
  parentId: string;
  year: number;
  currency: string;
  perimeter: { entityId: string; interest: string }[];
  accounts: { code: string; balance: number }[];
  intercompany: { a: string; b: string; difference: number }[];
  minorityInterests: { entityId: string; amount: number }[];
  totalMinority: number;
  translation: { entityId: string; amount: number }[];
  totalTranslation: number;
  associates: { entityId: string; interest: string; equity: number; share: number }[];
  totalAssociates: number;
}

/** ACCOUNTING.md §9 equity accounts (minority capital, associates' equity). */
const isEquityAccount = (fw: Framework, c: string): boolean =>
  fw === 'fr' ? ['10', '11', '12'].some((p) => c.startsWith(p)) : ['80', '84', '99'].some((p) => isUnder('ru', c, p));

/** CHANGE2 §5 result and equity accounts: translated line by line at the line date. */
const isResultOrEquity = (fw: Framework, c: string): boolean =>
  fw === 'fr'
    ? ['10', '11', '12', '6', '7'].some((p) => c.startsWith(p))
    : ['80', '84', '90.01', '90.02', '90.03', '91.01', '91.02', '99'].some((p) => isUnder('ru', c, p));

/**
 * `GET H/consolidation?parentId&year&currency`. `ownerships` = all ownership rows (filtered here to YYYY-12-31);
 * `books[id]` = books of entity or undefined; `entries[id]` = that entity's entries.
 * Books missing / framework ≠ parent's → CONSOLIDATION_MISMATCH {entityId}. CHANGE2 §5: amounts translated into
 * `currency` (default: parent books currency) by the current-rate method; missing rates → RATE_MISSING (earliest date,
 * then smaller currency).
 */
export function consolidate(args: {
  parentId: string;
  year: number;
  ownerships: OwnershipEdge[];
  books: Record<string, { framework: Framework; currency: string } | undefined | null>;
  entries: Record<string, EntryLike[] | undefined>;
  currency?: string;
  rate?: RateFn;
}): ConsolidationResult {
  const date = `${String(args.year).padStart(4, '0')}-12-31`;
  const edges = activeOwnerships(args.ownerships, date);
  const perimeter = controlPerimeter(args.parentId, edges);
  const pb = args.books[args.parentId];
  for (const id of perimeter) {
    const b = args.books[id];
    if (!b || !pb || b.framework !== pb.framework) {
      throw new LibError('CONSOLIDATION_MISMATCH', 'perimeter books differ', { entityId: id });
    }
  }
  const fw = pb!.framework;
  const P = args.currency ?? pb!.currency;
  const rate = args.rate ?? (() => null);
  let missing: { currency: string; date: string } | null = null;
  const note = (k: { currency: string; date: string }): void => {
    if (!missing || k.date < missing.date || (k.date === missing.date && k.currency < missing.currency)) missing = k;
  };
  const conv = (v: number, B: string, d: string): number => {
    if (B === P) return v;
    // every missing rate counts (B and P separately) so the earliest / smallest one is reported
    const rb = rate(B, d);
    const rp = rate(P, d);
    if (rb === null) note({ currency: B, date: d });
    if (rp === null) note({ currency: P, date: d });
    if (rb === null || rp === null) return 0;
    return convertAmount(v, crossRate(rate, B, P, d));
  };
  const inPerim = new Set(perimeter);
  const eff = effectivePercents(args.parentId, edges);
  const interest = (id: string): Frac => (id === args.parentId ? frac(100) : eff.get(id) ?? ZERO);

  const balances = new Map<string, number>();
  const ic = new Map<string, number>(); // "a\u0000b" with a<b
  const capital = new Map<string, number>();
  const translation = new Map<string, number>();
  const addIc = (id: string, partner: string, t: number): void => {
    if (partner === id) return;
    const [x, y] = id < partner ? [id, partner] : [partner, id];
    const k = `${x}\u0000${y}`;
    ic.set(k, (ic.get(k) ?? 0) + t);
  };
  for (const id of perimeter) {
    const B = args.books[id]!.currency;
    const remain = new Map<string, number>();
    const excl = new Map<string, number>(); // code \u0000 partner
    let se = 0;
    for (const e of args.entries[id] ?? []) {
      if (e.date > date) continue;
      for (const l of e.lines) {
        const v = l.debit - l.credit;
        const partner = l.partnerId !== null && l.partnerId !== undefined && inPerim.has(l.partnerId) ? l.partnerId : null;
        if (isResultOrEquity(fw, l.account)) {
          const t = conv(v, B, e.date);
          se += t;
          if (partner !== null) addIc(id, partner, t);
          else {
            balances.set(l.account, (balances.get(l.account) ?? 0) + t);
            if (isEquityAccount(fw, l.account)) capital.set(id, (capital.get(id) ?? 0) - t);
          }
        } else if (partner !== null) {
          const k = `${l.account}\u0000${partner}`;
          excl.set(k, (excl.get(k) ?? 0) + v);
        } else {
          remain.set(l.account, (remain.get(l.account) ?? 0) + v);
        }
      }
    }
    for (const [code, v] of remain) {
      const t = conv(v, B, date);
      se += t;
      balances.set(code, (balances.get(code) ?? 0) + t);
    }
    for (const [k, v] of excl) {
      const t = conv(v, B, date);
      se += t;
      addIc(id, k.split('\u0000')[1], t);
    }
    translation.set(id, se);
  }

  const associates: ConsolidationResult['associates'] = [];
  const twenty = frac(20);
  for (const id of Object.keys(args.books).sort(strCmp)) {
    const b = args.books[id];
    if (!b || inPerim.has(id)) continue;
    const p = eff.get(id);
    if (!p || cmp(p, twenty) < 0) continue;
    let sum = 0;
    let has = false;
    for (const e of args.entries[id] ?? []) {
      if (e.date > date) continue;
      for (const l of e.lines) {
        if (!isEquityAccount(b.framework, l.account)) continue;
        has = true;
        sum += l.debit - l.credit;
      }
    }
    const equity = has ? -conv(sum, b.currency, date) + 0 : 0;
    const share = Number(roundHalfAway(mul(frac(equity), mul(p, frac(1, 100))))) + 0;
    associates.push({ entityId: id, interest: formatPercent6(p), equity, share });
  }
  if (missing !== null) {
    const m = missing as { currency: string; date: string };
    throw new LibError('RATE_MISSING', `no rate for ${m.currency} on ${m.date}`, { currency: m.currency, date: m.date });
  }

  const accounts = [...balances].filter(([, v]) => v !== 0).sort((p, q) => strCmp(p[0], q[0]))
    .map(([code, balance]) => ({ code, balance }));
  const intercompany = [...ic].filter(([, v]) => v !== 0).map(([k, difference]) => {
    const [x, y] = k.split('\u0000');
    return { a: x, b: y, difference };
  }).sort((p, q) => strCmp(p.a, q.a) || strCmp(p.b, q.b));
  const minorityInterests: { entityId: string; amount: number }[] = [];
  for (const id of perimeter.slice(1).sort(strCmp)) {
    const p = interest(id);
    if (cmp(p, frac(100)) >= 0) continue;
    const share = sub(ONE, mul(p, frac(1, 100)));
    const cap = (capital.get(id) ?? 0) + (translation.get(id) ?? 0);
    const amount = Number(roundHalfAway(mul(share, frac(cap)))) + 0;
    minorityInterests.push({ entityId: id, amount });
  }
  const tr = perimeter.filter((id) => (translation.get(id) ?? 0) !== 0).map((id) => ({ entityId: id, amount: translation.get(id)! }));
  return {
    parentId: args.parentId, year: args.year, currency: P,
    perimeter: perimeter.map((id) => ({ entityId: id, interest: formatPercent6(interest(id)) })),
    accounts, intercompany, minorityInterests,
    totalMinority: minorityInterests.reduce((s, m) => s + m.amount, 0),
    translation: tr,
    totalTranslation: tr.reduce((s, x) => s + x.amount, 0),
    associates,
    totalAssociates: associates.reduce((s, x) => s + x.share, 0),
  };
}
