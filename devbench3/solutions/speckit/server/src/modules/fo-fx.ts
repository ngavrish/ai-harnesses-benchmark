// CHANGE2 §4 — revaluation of foreign-currency items (курсовые разницы / écarts de conversion).
// ru: ПБУ 3/2006 п. 7, 11, 13 — differences to other income/expenses (91.01 / 91.02) on any date.
// fr: PCG art. 420-5…420-7 — at year end: cash (512) to 766/666; receivables, payables, loans to 476/477
// with a provision 6865/1515 for unrealised losses and an extourne entry on 1 January of the next year.
import { res, route } from '../core/http.js';
import { fail, validation } from '../core/errors.js';
import { requireWriter } from '../core/ctx.js';
import { isDate } from '../core/dates.js';
import { isObj } from '../core/util.js';
import {
  type Line, R, builtinRoot, chartOf, closedYear, currencyBalances, insertEntry, leavesOf, loadBooks, ratesOf, ratio,
} from './accounting.js';
import { hctx } from './households.js';

route('POST', '/api/households/:hid/entities/:id/fx-revaluation', (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b) || !isDate(b.date)) validation('date must be YYYY-MM-DD');
  const date: string = b.date;
  const fw = books.framework;
  if (fw === 'fr' && date.slice(5) !== '12-31') fail('NOT_YEAR_END', 'revaluation is only allowed on 31 December');
  const rates = ratesOf(ctx);
  const accounts = currencyBalances(ctx.hid, books, date).map((a) => {
    const revalued = R(ratio(rates, a.currency, books.currency, date).mul(a.currencyBalance));
    return { account: a.account, currency: a.currency, currencyBalance: a.currencyBalance, bookBalance: a.bookBalance, revalued, difference: revalued - a.bookBalance };
  });
  const changed = accounts.filter((a) => a.difference !== 0);
  const pieceRef = `FX${date.replace(/-/g, '')}`;
  const planned: Array<{ date: string; label: string; lines: Line[] }> = [];
  if (changed.length) {
    const label = fw === 'ru' ? 'Переоценка валютных статей' : 'Écarts de conversion';
    const mk = (account: string, debit: number, credit: number, currency: string, currencyAmount: number): Line => ({
      account, debit, credit, label, partnerId: null, currency, currencyAmount,
    });
    const lines: Line[] = [];
    const reversal: Line[] = [];
    const extLabel = 'Extourne écarts de conversion';
    let loss = 0;
    for (const a of changed) {
      const d = Math.abs(a.difference);
      const own = (debit: number, credit: number): Line => mk(a.account, debit, credit, a.currency, 0);
      const other = (acc: string, debit: number, credit: number): Line => mk(acc, debit, credit, books.currency, d);
      let pair: [Line, Line];
      if (fw === 'ru') {
        pair = a.difference > 0 ? [own(d, 0), other('91.01', 0, d)] : [other('91.02', d, 0), own(0, d)];
      } else if (builtinRoot('fr', a.account) === '512') {
        pair = a.difference > 0 ? [own(d, 0), other('766', 0, d)] : [other('666', d, 0), own(0, d)];
      } else {
        pair = a.difference > 0 ? [own(d, 0), other('477', 0, d)] : [other('476', d, 0), own(0, d)];
        if (a.difference < 0) loss += d;
        for (const l of pair) reversal.push({ ...l, debit: l.credit, credit: l.debit, label: extLabel });
      }
      lines.push(...pair);
    }
    if (loss > 0) lines.push(mk('6865', loss, 0, books.currency, loss), mk('1515', 0, loss, books.currency, loss));
    planned.push({ date, label, lines });
    if (reversal.length) planned.push({ date: `${Number(date.slice(0, 4)) + 1}-01-01`, label: extLabel, lines: reversal });
  }
  const leaves = leavesOf(chartOf(ctx.hid, books.entityId, fw), fw);
  for (const p of planned) for (const l of p.lines) if (!leaves.has(l.account)) fail('ACCOUNT_NOT_LEAF', 'account is not a leaf', { account: l.account });
  for (const p of planned) if (closedYear(books, p.date)) fail('YEAR_CLOSED', 'year is closed');
  const entryIds = planned.map(
    (p) => insertEntry(ctx, { entityId: books.entityId, date: p.date, journal: 'OD', label: p.label, pieceRef, lines: p.lines, reversalOf: null }).id,
  );
  return res(200, { date, accounts, entryIds });
});
