/**
 * CHANGE2.md №2 — currency balances of currency sub-accounts, FX revaluation (ru ПБУ 3/2006, fr PCG écarts de conversion
 * with provision and extourne) and the migration of existing entry lines to carry `currency` / `currencyAmount`.
 */
import { db } from '../db.js';
import { route, ok, type Req } from '../http.js';
import { ApiError, fail, invalid } from '../lib/errors.js';
import { cmpStr, isObj, isValidDate, reqDate, type Obj } from '../lib/validate.js';
import { requireWriter, type Ctx } from '../context.js';
import { rateTable } from '../reports.js';
import {
  ccyAccounts, chartOf, entriesOf, insertEntry, leafSet, reqBooks, reqCrossRate, rootOf, roundAway, yearClosed,
  type Books, type Line,
} from './accounting.js';

const MIGRATION_KEY = 'migration.fx-lines.v1';

interface Balance {
  account: string;
  currency: string;
  currencyBalance: number;
  bookBalance: number;
}

/** currency sub-accounts having lines dated ≤ date, by code */
export function fxBalances(hid: string, books: Books, date: string): Balance[] {
  const ccy = ccyAccounts(hid, books.entityId);
  const acc = new Map<string, { c: number; b: number }>();
  for (const e of entriesOf(hid, books.entityId)) {
    if (e.date > date) continue;
    for (const l of e.lines) {
      if (!ccy.has(l.account)) continue;
      let a = acc.get(l.account);
      if (!a) acc.set(l.account, (a = { c: 0, b: 0 }));
      const amount = l.currencyAmount ?? l.debit + l.credit;
      a.c += l.debit > 0 ? amount : -amount;
      a.b += l.debit - l.credit;
    }
  }
  return [...acc.entries()]
    .sort((x, y) => cmpStr(x[0], y[0]))
    .map(([account, a]) => ({ account, currency: ccy.get(account)!, currencyBalance: a.c, bookBalance: a.b }));
}

function currencyBalances(ctx: Ctx, id: string, r: Req): Balance[] {
  const { books } = reqBooks(ctx, id);
  const date = r.query.get('date');
  if (date === null || !isValidDate(date)) invalid('date must be YYYY-MM-DD');
  return fxBalances(ctx.hid, books, date);
}

interface Draft {
  date: string;
  label: string;
  lines: Line[];
}

function revaluation(ctx: Ctx, id: string, body: unknown): Obj {
  requireWriter(ctx);
  const { books } = reqBooks(ctx, id);
  if (!isObj(body)) invalid('body must be an object');
  const date = reqDate(body.date, 'date');
  const fw = books.framework;
  if (fw === 'fr' && !date.endsWith('-12-31')) fail('NOT_YEAR_END', 'fr revaluation is only allowed on 31 December');
  const balances = fxBalances(ctx.hid, books, date);
  const table = balances.length > 0 ? rateTable(ctx) : null;
  const accounts = balances.map((b) => {
    const k = reqCrossRate(table!, b.currency, books.currency, date);
    const revalued = roundAway(k.mul(b.currencyBalance));
    return { ...b, revalued, difference: revalued - b.bookBalance };
  });
  // drafts
  const pieceRef = `FX${date.replace(/-/g, '')}`;
  const drafts: Draft[] = [];
  const withDiff = accounts.filter((a) => a.difference !== 0);
  if (withDiff.length > 0) {
    const label = fw === 'ru' ? 'Переоценка валютных статей' : 'Écarts de conversion';
    const ccyLine = (account: string, currency: string, debit: number, credit: number): Line =>
      ({ account, debit, credit, label, partnerId: null, currency, currencyAmount: 0 });
    const plain = (account: string, debit: number, credit: number, lbl = label): Line => ({ account, debit, credit, label: lbl, partnerId: null });
    const lines: Line[] = [];
    const reversed: Line[] = [];
    const extLabel = 'Extourne écarts de conversion';
    for (const a of withDiff) {
      const d = Math.abs(a.difference);
      const pos = a.difference > 0;
      let other: string;
      if (fw === 'ru') other = pos ? '91.01' : '91.02';
      else if (rootOf('fr', a.account) === '512') other = pos ? '766' : '666';
      else other = pos ? '477' : '476';
      const pairLines = pos
        ? [ccyLine(a.account, a.currency, d, 0), plain(other, 0, d)]
        : [plain(other, d, 0), ccyLine(a.account, a.currency, 0, d)];
      lines.push(...pairLines);
      if (fw === 'fr' && other !== '766' && other !== '666') {
        for (const l of pairLines) reversed.push({ ...l, debit: l.credit, credit: l.debit, label: extLabel });
      }
    }
    if (fw === 'fr') {
      const L = lines.filter((l) => l.account === '476').reduce((s, l) => s + l.debit, 0);
      if (L > 0) lines.push(plain('6865', L, 0), plain('1515', 0, L));
    }
    drafts.push({ date, label, lines });
    if (reversed.length > 0) drafts.push({ date: `${String(+date.slice(0, 4) + 1).padStart(4, '0')}-01-01`, label: extLabel, lines: reversed });
  }
  // leaves, first in line order
  if (drafts.length > 0) {
    const leaves = leafSet(chartOf(ctx.hid, books), fw);
    for (const dr of drafts) {
      for (const l of dr.lines) if (!leaves.has(l.account)) throw new ApiError('ACCOUNT_NOT_LEAF', 'account is not a leaf', { account: l.account });
    }
  }
  for (const dr of drafts) if (yearClosed(books, dr.date)) fail('YEAR_CLOSED', 'year is closed');
  const entryIds = drafts.map(
    (dr) => insertEntry(ctx, { entityId: id, date: dr.date, journal: 'OD', label: dr.label, pieceRef, lines: dr.lines, reversalOf: null }).id,
  );
  return { date, accounts, entryIds };
}

// ------------------------------------------------------------------ migration

/** previous-version DATA_DIR: add `currency` (books currency) / `currencyAmount` to entry lines; only acc_entries.lines changes */
export function migrate(): void {
  const d = db();
  d.immediate(() => {
    if (d.get('SELECT 1 FROM meta WHERE k = ?', MIGRATION_KEY)) return;
    const currencies = new Map<string, string>();
    for (const b of d.all<{ hid: string; entity_id: string; currency: string }>('SELECT hid, entity_id, currency FROM acc_books')) {
      currencies.set(`${b.hid}\n${b.entity_id}`, b.currency);
    }
    const rows = d.all<{ hid: string; id: string; entity_id: string; lines: string }>('SELECT hid, id, entity_id, lines FROM acc_entries');
    for (const r of rows) {
      const cur = currencies.get(`${r.hid}\n${r.entity_id}`);
      if (cur === undefined) continue;
      const lines: Obj[] = JSON.parse(r.lines);
      if (lines.every((l) => 'currency' in l && 'currencyAmount' in l)) continue;
      const next = lines.map((l) => ({
        ...l,
        currency: typeof l.currency === 'string' ? l.currency : cur,
        currencyAmount: typeof l.currencyAmount === 'number' ? l.currencyAmount : Number(l.debit) + Number(l.credit),
      }));
      d.run('UPDATE acc_entries SET lines = ? WHERE hid = ? AND id = ?', JSON.stringify(next), r.hid, r.id);
    }
    d.run('INSERT INTO meta (k, v) VALUES (?, ?)', MIGRATION_KEY, '1');
  });
}

// ------------------------------------------------------------------ routes

export function register(): void {
  const E = '/api/households/:hid/entities/:id';
  route('GET', `${E}/currency-balances`, (r) => ok(currencyBalances(r.ctx, r.params.id, r)));
  route('POST', `${E}/fx-revaluation`, (r) => ok(revaluation(r.ctx, r.params.id, r.body)));
}
