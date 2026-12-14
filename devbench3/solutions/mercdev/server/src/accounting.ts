import { Ctx, mustEnt, requireOwner, requireWrite, today, listEnt, getEnt } from './core.js';
import { route, H, hctx, reply } from './http.js';
import { ApiError, fail, v, isObj, isStr, isInt, isDate, uuid, Q } from './util.js';
import { activeOwnerships, pctQ } from './office.js';
import { backupHooks } from './lifecycle.js';
import { RateBook } from './ledger.js';
import { withLineCurrency } from './db.js';

export const CHART: Record<string, [string, string][]> = {
  ru: [
    ['01', 'Основные средства'], ['02', 'Амортизация основных средств'], ['19', 'НДС по приобретённым ценностям'], ['41', 'Товары'], ['50', 'Касса'], ['51', 'Расчётные счета'], ['52', 'Валютные счета'],
    ['58', 'Финансовые вложения'], ['60', 'Расчёты с поставщиками и подрядчиками'], ['62', 'Расчёты с покупателями и заказчиками'],
    ['66', 'Расчёты по краткосрочным кредитам и займам'], ['67', 'Расчёты по долгосрочным кредитам и займам'], ['68.01', 'НДФЛ'], ['68.02', 'НДС'],
    ['68.04', 'Налог на прибыль'], ['70', 'Расчёты с персоналом по оплате труда'], ['75', 'Расчёты с учредителями'], ['76', 'Расчёты с разными дебиторами и кредиторами'],
    ['80', 'Уставный капитал'], ['84', 'Нераспределённая прибыль (непокрытый убыток)'], ['90.01', 'Выручка'], ['90.02', 'Себестоимость продаж'], ['90.03', 'НДС'],
    ['91.01', 'Прочие доходы'], ['91.02', 'Прочие расходы'], ['99', 'Прибыли и убытки'],
  ],
  fr: [
    ['101', 'Capital'], ['106', 'Réserves'], ['1515', 'Provisions pour pertes de change'], ['120', "Résultat de l'exercice (bénéfice)"], ['129', "Résultat de l'exercice (perte)"],
    ['164', 'Emprunts auprès des établissements de crédit'], ['211', 'Terrains'], ['213', 'Constructions'], ['261', 'Titres de participation'], ['2813', 'Amortissements des constructions'], ['401', 'Fournisseurs'],
    ['411', 'Clients'], ['421', 'Personnel - rémunérations dues'], ['442', "Contributions, impôts et taxes recouvrés pour le compte de l'État"], ['44566', 'TVA sur autres biens et services'], ['44571', 'TVA collectée'],
    ['455', 'Associés - comptes courants'], ['457', 'Associés - dividendes à payer'], ['476', 'Différence de conversion - Actif'], ['477', 'Différence de conversion - Passif'], ['512', 'Banques'], ['530', 'Caisse'], ['606', 'Achats non stockés de matière et fournitures'], ['613', 'Locations'],
    ['622', "Rémunérations d'intermédiaires et honoraires"], ['641', 'Rémunérations du personnel'], ['661', "Charges d'intérêts"], ['666', 'Pertes de change financières'], ['6811', 'Dotations aux amortissements sur immobilisations incorporelles et corporelles'], ['6865', 'Dotations aux provisions financières'], ['706', 'Prestations de services'],
    ['761', 'Produits de participations'], ['766', 'Gains de change financiers'],
  ],
};
const JOURNALS: Record<string, string> = { AC: 'Achats', VE: 'Ventes', BQ: 'Banque', OD: 'Opérations diverses', CL: 'Clôture' };
export const TEXT_RE = /^[^|\u0000-\u001f\u007f]*$/;

export function entityAllowed(ctx: Ctx, id: string): boolean {
  return ctx.entities === null || ctx.entities.has(id);
}
export function entityFor(ctx: Ctx, id: string): any {
  if (!entityAllowed(ctx, id)) fail('NOT_FOUND', 'entity not found');
  return mustEnt(ctx, 'entity', id);
}
export function books(ctx: Ctx, eid: string): any {
  const b = ctx.db.get<any>('SELECT * FROM books WHERE hid=? AND entity_id=?', ctx.hh.id, eid);
  if (!b) fail('NOT_FOUND', 'no books');
  return { ...b, closed: JSON.parse(b.closed) as number[] };
}
const booksOut = (b: any) => ({ entityId: b.entity_id, framework: b.framework, currency: b.currency, closedYears: [...b.closed].sort() });
export type ChartRow = { code: string; name: string; custom: boolean; currency?: string };
const chartRow = (c: { code: string; name: string; currency: string | null }): ChartRow => ({ code: c.code, name: c.name, custom: true, ...(c.currency ? { currency: c.currency } : {}) });
export function chartOf(ctx: Ctx, b: any): ChartRow[] {
  const res: ChartRow[] = CHART[b.framework].map(([code, name]) => ({ code, name, custom: false }));
  for (const c of ctx.db.all<any>('SELECT code, name, currency FROM chart WHERE hid=? AND entity_id=?', ctx.hh.id, b.entity_id)) res.push(chartRow(c));
  return res.sort((a, b2) => (a.code < b2.code ? -1 : a.code > b2.code ? 1 : 0));
}
/** Currency of each currency sub-account (CHANGE2.md §2). */
const currencyAccounts = (chart: ChartRow[]) => new Map(chart.filter((c) => c.currency).map((c) => [c.code, c.currency!]));
const FX_PARENTS: Record<string, string[]> = { ru: ['52', '58', '60', '62', '66', '67', '76'], fr: ['164', '401', '411', '455', '512'] };

/** CHANGE2.md §2: a currency sub-account has another currency than its books and an allowed built-in root. */
const validSubCurrency = (fw: string, booksCurrency: string, code: string, currency: unknown): boolean =>
  isStr(currency) && /^[A-Z]{3}$/.test(currency) && currency !== booksCurrency && FX_PARENTS[fw].includes(builtinOf(fw, code));

/** k(X→Y, D) of CHANGE2.md §1; null when a rate is missing (recorded in rb.missing, X before Y). */
export function fxRate(rb: RateBook, x: string, y: string, date: string): Q | null {
  if (x === y) return new Q(1);
  const a = rb.at(x, date), b = rb.at(y, date);
  return a === null || b === null ? null : new Q(a, b);
}
export function fxRateOrFail(rb: RateBook, x: string, y: string, date: string): Q {
  const n = rb.missing.length;
  const k = fxRate(rb, x, y, date);
  if (!k) fail('RATE_MISSING', `missing rate for ${rb.missing[n].currency} on ${date}`, { ...rb.missing[n] });
  return k;
}

export const isChild = (fw: string, parent: string, code: string): boolean => (fw === 'ru' ? code.startsWith(parent + '.') : code.length > parent.length && code.startsWith(parent));
export function isLeaf(chart: { code: string }[], fw: string, code: string): boolean {
  return chart.some((c) => c.code === code) && !chart.some((c) => isChild(fw, code, c.code));
}
export function entriesOf(ctx: Ctx, eid: string): any[] {
  return ctx.db.all<{ data: string }>('SELECT data FROM entries WHERE hid=? AND entity_id=? ORDER BY ord', ctx.hh.id, eid).map((x) => JSON.parse(x.data));
}
const sortEntries = (l: any[]) => l.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.number - b.number));

function sirenValid(s: unknown): boolean {
  if (!isStr(s) || !/^\d{9}$/.test(s)) return false;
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

route('PUT', H + '/entities/:id/books', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const e = entityFor(ctx, r.params.id);
  const b = r.body;
  if (!isObj(b) || (b.framework !== 'ru' && b.framework !== 'fr') || !isStr(b.currency) || !/^[A-Z]{3}$/.test(b.currency)) v('framework and currency required');
  if (e.type === 'individual') v('individuals have no books');
  if (b.framework === 'fr' && b.currency !== 'EUR') v('fr books must be in EUR');
  if (b.framework === 'fr' && !sirenValid(e.taxId)) fail('SIREN_INVALID', 'taxId must be a valid SIREN');
  const cur = ctx.db.get<any>('SELECT * FROM books WHERE hid=? AND entity_id=?', ctx.hh.id, e.id);
  if (cur) {
    if ((cur.framework !== b.framework || cur.currency !== b.currency) && entriesOf(ctx, e.id).length) fail('IN_USE', 'books have entries');
    if (cur.framework !== b.framework) ctx.db.run('DELETE FROM chart WHERE hid=? AND entity_id=?', ctx.hh.id, e.id);
    ctx.db.run('UPDATE books SET framework=?, currency=? WHERE hid=? AND entity_id=?', b.framework, b.currency, ctx.hh.id, e.id);
  } else ctx.db.run('INSERT INTO books(hid,entity_id,framework,currency) VALUES(?,?,?,?)', ctx.hh.id, e.id, b.framework, b.currency);
  return booksOut(books(ctx, e.id));
});
route('GET', H + '/entities/:id/books', (r) => {
  const ctx = hctx(r);
  return booksOut(books(ctx, entityFor(ctx, r.params.id).id));
});
route('GET', H + '/entities/:id/chart', (r) => {
  const ctx = hctx(r);
  return chartOf(ctx, books(ctx, entityFor(ctx, r.params.id).id));
});
route('POST', H + '/entities/:id/chart', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const b0 = books(ctx, entityFor(ctx, r.params.id).id);
  const b = r.body;
  if (!isObj(b) || !isStr(b.code) || !isStr(b.name) || b.name.length < 1 || b.name.length > 100 || !TEXT_RE.test(b.name)) v('code and name required');
  const currency = b.currency ?? null;
  if (currency !== null && !validSubCurrency(b0.framework, b0.currency, b.code, currency)) v('currency invalid for this account');
  const chart = chartOf(ctx, b0);
  let parent: string | undefined;
  if (b0.framework === 'ru') {
    const m = /^(.+)\.(\d{2})$/.exec(b.code);
    if (!m || !chart.some((c) => c.code === m[1])) v('invalid sub-account code');
    parent = m![1];
  } else {
    if (!/^\d+$/.test(b.code) || !CHART.fr.some(([c]) => b.code.startsWith(c))) v('invalid sub-account code');
    parent = chart.filter((c) => b.code.startsWith(c.code) && c.code.length < b.code.length).sort((a, c) => c.code.length - a.code.length)[0]?.code;
    if (!parent) v('invalid sub-account code');
  }
  if (chart.some((c) => c.code === b.code)) fail('DUPLICATE', 'account code exists');
  if (entriesOf(ctx, b0.entity_id).some((e) => e.lines.some((l: any) => l.account === parent))) fail('IN_USE', 'parent account has entries');
  ctx.db.run('INSERT INTO chart(hid,entity_id,code,name,currency) VALUES(?,?,?,?,?)', ctx.hh.id, b0.entity_id, b.code, b.name, currency);
  return reply(201, chartRow({ code: b.code, name: b.name, currency }));
});

export function insertEntry(ctx: Ctx, b0: any, e: any): any {
  const year = e.date.slice(0, 4);
  const number = entriesOf(ctx, b0.entity_id).filter((x) => x.date.slice(0, 4) === year).length + 1;
  const full = { id: uuid(), entityId: b0.entity_id, number, date: e.date, journal: e.journal, label: e.label, pieceRef: e.pieceRef, lines: withLineCurrency(e.lines, b0.currency), validDate: e.validDate ?? today(ctx), reversalOf: e.reversalOf ?? null };
  ctx.db.run('INSERT INTO entries(id,hid,entity_id,ord,date,data) VALUES(?,?,?,?,?,?)', full.id, ctx.hh.id, b0.entity_id, ctx.db.counter('entry'), e.date, JSON.stringify(full));
  return full;
}
export const yearClosed = (b0: any, date: string) => b0.closed.includes(+date.slice(0, 4));

route('POST', H + '/entities/:id/entries', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const e0 = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e0.id);
  const b = r.body;
  if (!isObj(b) || !isDate(b.date)) v('date required');
  if (!['AC', 'VE', 'BQ', 'OD'].includes(b.journal)) v('journal invalid');
  const txt = (x: unknown, max: number, name: string) => {
    if (!isStr(x) || x.length < 1 || x.length > max || !TEXT_RE.test(x)) v(`${name} invalid`);
    return x as string;
  };
  const label = txt(b.label, 200, 'label');
  const pieceRef = txt(b.pieceRef, 50, 'pieceRef');
  if (!Array.isArray(b.lines) || b.lines.length < 2) v('at least two lines');
  const chart = chartOf(ctx, b0);
  const raw = b.lines.map((l: any) => {
    if (!isObj(l) || !isStr(l.account)) v('line account required');
    const debit = l.debit ?? 0, credit = l.credit ?? 0;
    if (!isInt(debit) || !isInt(credit) || debit < 0 || credit < 0 || (debit > 0) === (credit > 0)) v('each line needs exactly one of debit/credit');
    const ll = l.label === undefined || l.label === null ? label : txt(l.label, 200, 'line label');
    const partnerId = l.partnerId ?? null;
    if (partnerId !== null) {
      if (!isStr(partnerId) || partnerId === e0.id || !getEnt(ctx, 'entity', partnerId)) v('partnerId invalid');
    }
    return { account: l.account as string, debit: debit as number, credit: credit as number, label: ll, partnerId };
  });
  for (const l of raw) if (!isLeaf(chart, b0.framework, l.account)) v(`account ${l.account} is unknown or not a leaf`);
  // CHANGE2.md §3: amounts on currency sub-accounts are given in their currency and converted to the books' currency
  const curOf = currencyAccounts(chart);
  const rb = new RateBook(ctx);
  let missing: { currency: string; date: string } | undefined;
  let zero = false;
  const lines = raw.map((l: any) => {
    const amount = l.debit || l.credit;
    const cur = curOf.get(l.account);
    let book = amount;
    if (cur) {
      const n = rb.missing.length;
      const k = fxRate(rb, cur, b0.currency, b.date);
      if (k) zero ||= (book = Number(k.mul(amount).round())) === 0;
      else missing ??= rb.missing[n];
    }
    return { account: l.account, debit: l.debit ? book : 0, credit: l.credit ? book : 0, currency: cur ?? b0.currency, currencyAmount: amount, label: l.label, partnerId: l.partnerId };
  });
  if (zero) v('converted amount is zero');
  if (missing) fail('RATE_MISSING', `missing rate for ${missing.currency} on ${missing.date}`, { ...missing });
  const dr = lines.reduce((s: number, l: any) => s + l.debit, 0), cr = lines.reduce((s: number, l: any) => s + l.credit, 0);
  if (dr !== cr) throw new ApiError('UNBALANCED', 'entry is unbalanced', { difference: dr - cr });
  if (yearClosed(b0, b.date)) fail('YEAR_CLOSED', 'year is closed');
  return reply(201, insertEntry(ctx, b0, { date: b.date, journal: b.journal, label, pieceRef, lines }));
});
route('GET', H + '/entities/:id/entries', (r) => {
  const ctx = hctx(r);
  const e0 = entityFor(ctx, r.params.id);
  books(ctx, e0.id);
  const { from, to, account } = r.query;
  if ((from && !isDate(from)) || (to && !isDate(to))) v('from/to invalid');
  return sortEntries(entriesOf(ctx, e0.id).filter((e) => (!from || e.date >= from) && (!to || e.date <= to) && (!account || e.lines.some((l: any) => l.account === account))));
});
for (const m of ['PATCH', 'DELETE'])
  route(m, H + '/entities/:id/entries/:eid', (r) => {
    const ctx = hctx(r);
    requireWrite(ctx);
    entityFor(ctx, r.params.id);
    fail('ENTRY_IMMUTABLE', 'entries are immutable');
  });
route('POST', H + '/entities/:id/entries/:eid/reverse', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const e0 = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e0.id);
  const all = entriesOf(ctx, e0.id);
  const orig = all.find((x) => x.id === r.params.eid);
  if (!orig) fail('NOT_FOUND', 'entry not found');
  if (!isDate(r.body?.date)) v('date required');
  if (all.some((x) => x.reversalOf === orig.id)) fail('ALREADY_REVERSED', 'already reversed');
  if (yearClosed(b0, r.body.date)) fail('YEAR_CLOSED', 'year is closed');
  const lines = orig.lines.map((l: any) => ({ ...l, debit: l.credit, credit: l.debit }));
  const label = (b0.framework === 'ru' ? 'Сторно ' : 'Extourne ') + orig.number;
  return reply(201, insertEntry(ctx, b0, { date: r.body.date, journal: orig.journal, label, pieceRef: orig.pieceRef, lines, reversalOf: orig.id }));
});

type CurrencyBalance = { account: string; currency: string; currencyBalance: number; bookBalance: number };
/** Balances of currency sub-accounts with lines dated up to `date`, by code (CHANGE2.md §3). */
function currencyBalances(ctx: Ctx, b0: any, date: string): CurrencyBalance[] {
  const curOf = currencyAccounts(chartOf(ctx, b0));
  const acc = new Map<string, CurrencyBalance>();
  for (const e of entriesOf(ctx, b0.entity_id)) {
    if (e.date > date) continue;
    for (const l of e.lines) {
      const currency = curOf.get(l.account);
      if (!currency) continue;
      let a = acc.get(l.account);
      if (!a) acc.set(l.account, (a = { account: l.account, currency, currencyBalance: 0, bookBalance: 0 }));
      a.currencyBalance += l.debit > 0 ? l.currencyAmount : -l.currencyAmount;
      a.bookBalance += l.debit - l.credit;
    }
  }
  return [...acc.values()].sort((a, b) => (a.account < b.account ? -1 : 1));
}
route('GET', H + '/entities/:id/currency-balances', (r) => {
  const ctx = hctx(r);
  const b0 = books(ctx, entityFor(ctx, r.params.id).id);
  if (!isDate(r.query.date)) v('date required');
  return currencyBalances(ctx, b0, r.query.date);
});

route('POST', H + '/entities/:id/fx-revaluation', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const b0 = books(ctx, entityFor(ctx, r.params.id).id);
  const date = r.body?.date;
  if (!isDate(date)) v('date required');
  const fr = b0.framework === 'fr';
  if (fr && date.slice(5) !== '12-31') fail('NOT_YEAR_END', 'revaluation date must be December 31');
  const rb = new RateBook(ctx);
  const accounts = currencyBalances(ctx, b0, date).map((a) => {
    const revalued = Number(fxRateOrFail(rb, a.currency, b0.currency, date).mul(a.currencyBalance).round());
    return { ...a, revalued, difference: revalued - a.bookBalance };
  });
  const label = fr ? 'Écarts de conversion' : 'Переоценка валютных статей';
  const extLabel = 'Extourne écarts de conversion';
  const pieceRef = 'FX' + date.replace(/-/g, '');
  const line = (account: string, debit: number, credit: number, currency: string, currencyAmount: number) => ({ account, debit, credit, currency, currencyAmount, label, partnerId: null });
  const main: ReturnType<typeof line>[] = [];
  const ext: ReturnType<typeof line>[] = [];
  for (const a of accounts) {
    const x = Math.abs(a.difference);
    if (!x) continue;
    const [gain, loss] = !fr ? ['91.01', '91.02'] : builtinOf('fr', a.account) === '512' ? ['766', '666'] : ['477', '476'];
    const pair = a.difference > 0
      ? [line(a.account, x, 0, a.currency, 0), line(gain, 0, x, b0.currency, x)]
      : [line(loss, x, 0, b0.currency, x), line(a.account, 0, x, a.currency, 0)];
    main.push(...pair);
    if (gain === '477') ext.push(...pair.map((l) => ({ ...l, debit: l.credit, credit: l.debit, label: extLabel })));
  }
  const provision = main.filter((l) => l.account === '476').reduce((s, l) => s + l.debit, 0);
  if (provision > 0) main.push(line('6865', provision, 0, b0.currency, provision), line('1515', 0, provision, b0.currency, provision));
  const chart = chartOf(ctx, b0);
  const notLeaf = [...main, ...ext].find((l) => !isLeaf(chart, b0.framework, l.account));
  if (notLeaf) throw new ApiError('ACCOUNT_NOT_LEAF', `account ${notLeaf.account} is not a leaf`, { account: notLeaf.account });
  const extDate = `${+date.slice(0, 4) + 1}-01-01`;
  if ((main.length && yearClosed(b0, date)) || (ext.length && yearClosed(b0, extDate))) fail('YEAR_CLOSED', 'year is closed');
  const entryIds: string[] = [];
  if (main.length) entryIds.push(insertEntry(ctx, b0, { date, journal: 'OD', label, pieceRef, lines: main }).id);
  if (ext.length) entryIds.push(insertEntry(ctx, b0, { date: extDate, journal: 'OD', label: extLabel, pieceRef, lines: ext }).id);
  return { date, accounts, entryIds };
});

route('GET', H + '/entities/:id/trial-balance', (r) => {
  const ctx = hctx(r);
  const e0 = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e0.id);
  const { from, to } = r.query;
  if (!isDate(from) || !isDate(to) || from > to) v('from/to invalid');
  const chart = chartOf(ctx, b0);
  const acc = new Map<string, { od: number; oc: number; d: number; c: number }>();
  for (const e of entriesOf(ctx, e0.id)) {
    if (e.date > to) continue;
    for (const l of e.lines) {
      let a = acc.get(l.account);
      if (!a) acc.set(l.account, (a = { od: 0, oc: 0, d: 0, c: 0 }));
      if (e.date < from) { a.od += l.debit; a.oc += l.credit; } else { a.d += l.debit; a.c += l.credit; }
    }
  }
  const rows: any[] = [];
  const tot = { openingDebit: 0, openingCredit: 0, debit: 0, credit: 0, closingDebit: 0, closingCredit: 0 };
  for (const c of chart) {
    if (!isLeaf(chart, b0.framework, c.code)) continue;
    const a = acc.get(c.code) ?? { od: 0, oc: 0, d: 0, c: 0 };
    const ob = a.od - a.oc, cb = ob + a.d - a.c;
    const row = { code: c.code, name: c.name, openingDebit: ob > 0 ? ob : 0, openingCredit: ob < 0 ? -ob : 0, debit: a.d, credit: a.c, closingDebit: cb > 0 ? cb : 0, closingCredit: cb < 0 ? -cb : 0 };
    if (!row.openingDebit && !row.openingCredit && !row.debit && !row.credit && !row.closingDebit && !row.closingCredit) continue;
    rows.push(row);
    for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += row[k];
  }
  return { rows, totals: tot };
});

export const builtinOf = (fw: string, code: string): string => CHART[fw].map(([c]) => c).filter((c) => code === c || isChild(fw, c, code)).sort((a, b) => b.length - a.length)[0] ?? code;
function incomeStatement(ctx: Ctx, b0: any, eid: string, year: number): { revenue: number; expenses: number } {
  let revenue = 0, expenses = 0;
  for (const e of entriesOf(ctx, eid)) {
    if (+e.date.slice(0, 4) !== year || e.journal === 'CL') continue;
    for (const l of e.lines) {
      const dk = l.debit - l.credit;
      if (b0.framework === 'fr') {
        if (l.account.startsWith('7')) revenue -= dk;
        else if (l.account.startsWith('6')) expenses += dk;
      } else {
        const bi = builtinOf('ru', l.account);
        if (bi === '90.01' || bi === '91.01') revenue -= dk;
        else if (bi === '90.03') revenue -= dk;
        else if (bi === '90.02' || bi === '91.02') expenses += dk;
      }
    }
  }
  return { revenue, expenses };
}
route('GET', H + '/entities/:id/income-statement', (r) => {
  const ctx = hctx(r);
  const e0 = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e0.id);
  const year = Number(r.query.year);
  if (!Number.isInteger(year) || year < 1000 || year > 9999) v('year invalid');
  const s = incomeStatement(ctx, b0, e0.id, year);
  return { year, revenue: s.revenue, expenses: s.expenses, result: s.revenue - s.expenses };
});

route('POST', H + '/entities/:id/close-year', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const e0 = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e0.id);
  const year = r.body?.year;
  if (!isInt(year) || year < 1000 || year > 9999) v('year invalid');
  if (b0.closed.includes(year)) fail('YEAR_CLOSED', 'year already closed');
  const all = entriesOf(ctx, e0.id);
  const years = new Set(all.map((e) => +e.date.slice(0, 4)));
  if ([...years].some((y) => y < year && !b0.closed.includes(y))) fail('PREVIOUS_YEAR_OPEN', 'an earlier year is open');
  const date = `${year}-12-31`;
  const bal = (pred: (code: string) => boolean, upto: any[]) => {
    const m = new Map<string, number>();
    for (const e of upto) for (const l of e.lines) if (pred(l.account)) m.set(l.account, (m.get(l.account) ?? 0) + l.debit - l.credit);
    return [...m.entries()].filter(([, x]) => x !== 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  };
  const zeroLines = (bs: [string, number][]) => bs.map(([account, x]) => ({ account, debit: x < 0 ? -x : 0, credit: x > 0 ? x : 0 }));
  const created: any[] = [];
  const mk = (label: string, lines: any[]) => {
    const full = lines.map((l) => ({ ...l, label, partnerId: null }));
    const e = insertEntry(ctx, b0, { date, journal: 'CL', label, pieceRef: `CL${year}`, lines: full });
    created.push(e);
  };
  const yearEntries = all.filter((e) => +e.date.slice(0, 4) === year);
  if (b0.framework === 'fr') {
    const bs = bal((c) => c.startsWith('6') || c.startsWith('7'), yearEntries);
    if (bs.length) {
      const lines = zeroLines(bs);
      const net = bs.reduce((s, [, x]) => s + x, 0); // D-K; negative = profit
      if (net < 0) lines.push({ account: '120', debit: 0, credit: -net });
      else if (net > 0) lines.push({ account: '129', debit: net, credit: 0 });
      mk(`Clôture ${year}`, lines);
    }
  } else {
    const bs = bal((c) => c.startsWith('90.') || c.startsWith('91.'), yearEntries);
    if (bs.length) {
      const lines = zeroLines(bs);
      const net = bs.reduce((s, [, x]) => s + x, 0);
      if (net < 0) lines.push({ account: '99', debit: 0, credit: -net });
      else if (net > 0) lines.push({ account: '99', debit: net, credit: 0 });
      mk(`Закрытие ${year}`, lines);
    }
    const all2 = entriesOf(ctx, e0.id).filter((e) => e.date <= date);
    const b99 = bal((c) => c === '99', all2);
    if (b99.length) {
      const x = b99[0][1];
      mk(`Закрытие ${year}`, [{ account: '99', debit: x < 0 ? -x : 0, credit: x > 0 ? x : 0 }, { account: '84', debit: x > 0 ? x : 0, credit: x < 0 ? -x : 0 }]);
    }
  }
  ctx.db.run('UPDATE books SET closed=? WHERE hid=? AND entity_id=?', JSON.stringify([...b0.closed, year].sort()), ctx.hh.id, e0.id);
  return { year, entries: created };
});

route('GET', H + '/entities/:id/vat', (r) => {
  const ctx = hctx(r);
  const e0 = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e0.id);
  const { from, to } = r.query;
  if ((from && !isDate(from)) || (to && !isDate(to))) v('from/to invalid');
  let collected = 0, deductible = 0;
  for (const e of entriesOf(ctx, e0.id)) {
    if ((from && e.date < from) || (to && e.date > to)) continue;
    for (const l of e.lines) {
      const bi = builtinOf(b0.framework, l.account);
      if (b0.framework === 'fr') {
        if (bi === '44571') collected += l.credit - l.debit;
        if (bi === '44566') deductible += l.debit - l.credit;
      } else {
        if (bi === '68.02') collected += l.credit;
        if (bi === '19') deductible += l.credit;
      }
    }
  }
  return { collected, deductible, net: collected - deductible };
});

const ymd = (d: string) => d.replace(/-/g, '');
const eur = (x: number) => `${Math.floor(x / 100)},${String(x % 100).padStart(2, '0')}`;
route('GET', H + '/entities/:id/fec', (r) => {
  const ctx = hctx(r);
  const e0 = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e0.id);
  if (b0.framework !== 'fr') fail('UNSUPPORTED', 'FEC is only for fr books');
  const year = Number(r.query.year);
  if (!Number.isInteger(year)) v('year invalid');
  if (!b0.closed.includes(year)) fail('YEAR_OPEN', 'year is not closed');
  const chart = new Map(chartOf(ctx, b0).map((c) => [c.code, c.name]));
  const names = new Map(listEnt(ctx, 'entity', true).map((x) => [x.id, x.name]));
  const head = 'JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise';
  const lines = [head];
  for (const e of sortEntries(entriesOf(ctx, e0.id).filter((x) => +x.date.slice(0, 4) === year)))
    for (const l of e.lines)
      lines.push([e.journal, JOURNALS[e.journal], e.number, ymd(e.date), l.account, chart.get(l.account) ?? '', l.partnerId ?? '', l.partnerId ? names.get(l.partnerId) ?? '' : '',
        e.pieceRef, ymd(e.date), l.label ?? e.label, eur(l.debit), eur(l.credit), '', '', ymd(e.validDate),
        l.currency !== b0.currency ? eur(l.currencyAmount) : '', l.currency !== b0.currency ? l.currency : ''].join('|'));
  return {
    __res: {
      raw: lines.join('\r\n') + '\r\n', contentType: 'text/plain; charset=utf-8',
      headers: { 'Content-Disposition': `attachment; filename="${e0.taxId}FEC${year}1231.txt"` },
    },
  };
});

/** Result and equity accounts translated line by line at the line's date (CHANGE2.md §5). */
const isResultOrEquity = (fw: string, code: string) =>
  fw === 'fr' ? /^(10|11|12|6|7)/.test(code) : ['80', '84', '90.01', '90.02', '90.03', '91.01', '91.02', '99'].includes(builtinOf('ru', code));
/** Capital accounts of ACCOUNTING.md §9. */
const isCapital = (fw: string, code: string) => (fw === 'fr' ? /^1[012]/.test(code) : ['80', '84', '99'].some((c) => code === c || code.startsWith(c + '.')));

route('GET', H + '/consolidation', (r) => {
  const ctx = hctx(r);
  if (ctx.entities !== null) fail('FORBIDDEN', 'consolidation requires access to all entities');
  const parent = mustEnt(ctx, 'entity', r.query.parentId);
  const year = Number(r.query.year);
  if (!Number.isInteger(year) || year < 1000 || year > 9999) v('year invalid');
  const qc = r.query.currency;
  if (qc !== undefined && !/^[A-Z]{3}$/.test(qc)) v('currency invalid');
  const date = `${year}-12-31`;
  const act = activeOwnerships(ctx, date);
  const controlled = new Set([parent.id]);
  for (let changed = true; changed; ) {
    changed = false;
    const sums = new Map<string, Q>();
    for (const o of act) if (controlled.has(o.ownerId)) sums.set(o.ownedId, (sums.get(o.ownedId) ?? new Q(0)).add(pctQ(o.percent)));
    for (const [id, s] of sums) if (!controlled.has(id) && s.cmp(50) > 0) {
      controlled.add(id);
      changed = true;
    }
  }
  const perimeter = [parent.id, ...[...controlled].filter((x) => x !== parent.id).sort()];
  const booksOf = (id: string) => ctx.db.get<any>('SELECT * FROM books WHERE hid=? AND entity_id=?', ctx.hh.id, id);
  const pb = booksOf(parent.id);
  for (const id of perimeter) {
    const b = booksOf(id);
    if (!b || !pb || b.framework !== pb.framework) throw new ApiError('CONSOLIDATION_MISMATCH', 'books mismatch', { entityId: id });
  }
  const P: string = qc ?? pb.currency;
  const eff = new Map<string, Q>([[parent.id, new Q(1)]]);
  const walk = (id: string, f: Q, depth: number) => {
    if (depth > 100) return;
    for (const o of act.filter((x) => x.ownerId === id)) {
      const g = f.mul(pctQ(o.percent)).div(100);
      if (o.ownedId !== parent.id) eff.set(o.ownedId, (eff.get(o.ownedId) ?? new Q(0)).add(g));
      walk(o.ownedId, g, depth + 1);
    }
  };
  walk(parent.id, new Q(1), 0);
  const rb = new RateBook(ctx);
  // translation B→P at day d; a missing rate is recorded and reported once all are known
  const tr = (B: string, x: number, d: string): number => {
    if (B === P) return x;
    const k = fxRate(rb, B, P, d);
    return k ? Number(k.mul(x).round()) : 0;
  };
  const fw: string = pb.framework;
  const inPer = new Set(perimeter);
  const accounts = new Map<string, number>();
  const ic = new Map<string, number>();
  const capital = new Map<string, number>();
  const translation = new Map<string, number>();
  for (const id of perimeter) {
    const B: string = booksOf(id).currency;
    let total = 0;
    const remain = (code: string, x: number) => {
      accounts.set(code, (accounts.get(code) ?? 0) + x);
      if (isCapital(fw, code)) capital.set(id, (capital.get(id) ?? 0) - x);
      total += x;
    };
    const elim = (partner: string, x: number) => {
      const k = id < partner ? id + '|' + partner : partner + '|' + id;
      ic.set(k, (ic.get(k) ?? 0) + x);
      total += x;
    };
    const groups = new Map<string, { code: string; partner: string | null; sum: number }>();
    for (const e of entriesOf(ctx, id)) {
      if (e.date > date) continue;
      for (const l of e.lines) {
        const dk = l.debit - l.credit;
        const partner: string | null = l.partnerId && inPer.has(l.partnerId) ? l.partnerId : null;
        if (isResultOrEquity(fw, l.account)) {
          const x = tr(B, dk, e.date);
          if (partner) elim(partner, x);
          else remain(l.account, x);
          continue;
        }
        const key = l.account + '|' + (partner ?? '');
        const g = groups.get(key);
        if (g) g.sum += dk;
        else groups.set(key, { code: l.account, partner, sum: dk });
      }
    }
    for (const g of groups.values()) {
      const x = tr(B, g.sum, date);
      if (g.partner) elim(g.partner, x);
      else remain(g.code, x);
    }
    translation.set(id, total);
  }
  const associates = [...eff.entries()]
    .filter(([id, q]) => !inPer.has(id) && q.cmp(new Q(1, 5)) >= 0 && booksOf(id))
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([id, q]) => {
      const b = booksOf(id);
      let sum = 0, any = false;
      for (const e of entriesOf(ctx, id)) {
        if (e.date > date) continue;
        for (const l of e.lines) if (isCapital(b.framework, l.account)) {
          sum += l.debit - l.credit;
          any = true;
        }
      }
      const equity = any ? -tr(b.currency, sum, date) : 0;
      return { entityId: id, interest: q.mul(100).toFixed(6), equity: equity || 0, share: Number(q.mul(equity).round()) };
    });
  rb.check();
  const minority = perimeter
    .filter((id) => id !== parent.id && (eff.get(id) ?? new Q(0)).cmp(1) < 0)
    .map((id) => ({ entityId: id, amount: Number(new Q(1).sub(eff.get(id) ?? new Q(0)).mul((capital.get(id) ?? 0) + translation.get(id)!).round()) }));
  const translations = perimeter.filter((id) => translation.get(id) !== 0).map((id) => ({ entityId: id, amount: translation.get(id)! }));
  return {
    parentId: parent.id, year, currency: P,
    perimeter: perimeter.map((id) => ({ entityId: id, interest: (eff.get(id) ?? new Q(0)).mul(100).toFixed(6) })),
    accounts: [...accounts.entries()].filter(([, x]) => x !== 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([code, balance]) => ({ code, balance })),
    intercompany: [...ic.entries()].filter(([, x]) => x !== 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, difference]) => ({ a: k.split('|')[0], b: k.split('|')[1], difference })),
    minorityInterests: minority,
    totalMinority: minority.reduce((s, m) => s + m.amount, 0),
    translation: translations,
    totalTranslation: translations.reduce((s, t) => s + t.amount, 0),
    associates,
    totalAssociates: associates.reduce((s, a) => s + a.share, 0),
  };
});

// backup / restore of books and entries
backupHooks.extra = (ctx) => ({
  books: ctx.db.all<any>('SELECT * FROM books WHERE hid=? ORDER BY rowid', ctx.hh.id).map((b) => ({
    entityId: b.entity_id, framework: b.framework, currency: b.currency, closedYears: JSON.parse(b.closed),
    chart: ctx.db.all<any>('SELECT code, name, currency FROM chart WHERE hid=? AND entity_id=? ORDER BY code', ctx.hh.id, b.entity_id),
  })),
  entries: ctx.db.all<{ data: string }>('SELECT data FROM entries WHERE hid=? ORDER BY ord', ctx.hh.id).map((x) => JSON.parse(x.data)),
});
backupHooks.restore = (ctx, b, map) => {
  for (const bk of b.books ?? []) {
    const e = map(bk);
    if (!isObj(e) || !getEnt(ctx, 'entity', e.entityId) || !['ru', 'fr'].includes(e.framework)) v('invalid books');
    ctx.db.run('INSERT INTO books(hid,entity_id,framework,currency,closed) VALUES(?,?,?,?,?)', ctx.hh.id, e.entityId, e.framework, e.currency, JSON.stringify(e.closedYears ?? []));
    for (const c of e.chart ?? []) {
      if (!isObj(c) || !isStr(c.code) || !isStr(c.name)) v('invalid chart row');
      const currency = c.currency ?? null;
      if (currency !== null && !validSubCurrency(e.framework, e.currency, c.code, currency)) v('invalid sub-account currency');
      ctx.db.run('INSERT INTO chart(hid,entity_id,code,name,currency) VALUES(?,?,?,?,?)', ctx.hh.id, e.entityId, c.code, c.name, currency);
    }
  }
  const idMap = new Map<string, string>();
  const old = (b.entries ?? []) as any[];
  for (const raw of old) {
    const e = map(raw);
    const bk = isObj(e) ? ctx.db.get<{ currency: string }>('SELECT currency FROM books WHERE hid=? AND entity_id=?', ctx.hh.id, e.entityId) : undefined;
    if (!bk || !Array.isArray(e.lines)) v('invalid entry');
    const id = uuid();
    if (raw.id) idMap.set(raw.id, id);
    const full = { ...e, id, lines: withLineCurrency(e.lines, bk!.currency), reversalOf: e.reversalOf ? idMap.get(e.reversalOf) ?? null : null };
    ctx.db.run('INSERT INTO entries(id,hid,entity_id,ord,date,data) VALUES(?,?,?,?,?,?)', id, ctx.hh.id, e.entityId, ctx.db.counter('entry'), e.date, JSON.stringify(full));
  }
  return idMap;
};
