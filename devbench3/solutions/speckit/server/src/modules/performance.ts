// PERFORMANCE.md — account performance (Modified Dietz months, TWR, IRR).
import { route } from '../core/http.js';
import { all } from '../core/db.js';
import { validation } from '../core/errors.js';
import { daysInMonth, isMonth, lastDayOfMonth, monthDiff, monthsRange, prevMonth } from '../core/dates.js';
import { Rat } from '../core/money.js';
import { getVisible } from '../domain/ops.js';
import { accountBalance } from '../domain/core.js';
import { MissingPrice } from '../domain/rates.js';
import { hctx } from './households.js';
import { marketValueOn, PriceTable } from './invest.js';
import { irr } from './assets.js';

route('GET', '/api/households/:hid/accounts/:id/performance', (req) => {
  const ctx = hctx(req);
  const from = req.query.get('from');
  const to = req.query.get('to');
  if (!isMonth(from) || !isMonth(to)) validation('from and to must be YYYY-MM');
  if (from > to) validation('from must be <= to');
  if (monthDiff(from, to) + 1 > 120) validation('at most 120 months');
  const acc = getVisible(ctx, 'account', req.params.id);
  const months = monthsRange(from, to);
  const prices = PriceTable.load(ctx.hid);
  const mp = new MissingPrice();
  const V = (d: string) => accountBalance(ctx.hid, acc, d) + marketValueOn(ctx.hid, acc.id, d, prices, mp);
  const ends = [lastDayOfMonth(prevMonth(from)), ...months.map(lastDayOfMonth)];
  const values = ends.map(V);
  mp.throwIf();
  // external flows: transfers only
  const flows = all<{ date: string; account_id: string; to_account_id: string; amount: number; to_amount: number }>(
    `SELECT date, account_id, to_account_id, amount, to_amount FROM txs WHERE hid = ? AND deleted = 0 AND type = 'transfer'
     AND (account_id = ? OR to_account_id = ?) AND date >= ? AND date <= ? ORDER BY date, ord`,
    ctx.hid, acc.id, acc.id, `${from}-01`, lastDayOfMonth(to),
  ).map((t) => ({ date: t.date, cf: (t.to_account_id === acc.id ? t.to_amount : 0) - (t.account_id === acc.id ? t.amount : 0) }));
  let twr: Rat | null = new Rat(1n);
  const rows = months.map((m, i) => {
    const bmv = values[i];
    const emv = values[i + 1];
    const N = daysInMonth(+m.slice(0, 4), +m.slice(5, 7));
    let cf = 0;
    let W = new Rat(0n);
    for (const f of flows) {
      if (f.date.slice(0, 7) !== m) continue;
      cf += f.cf;
      W = W.add(new Rat(BigInt(f.cf) * BigInt(N - Number(f.date.slice(8, 10))), BigInt(N)));
    }
    const den = W.add(bmv);
    let ret: string | null = null;
    if (den.sign() > 0) {
      const R = new Rat(BigInt(emv - bmv - cf)).div(den);
      ret = R.toFixed(6);
      if (twr) twr = twr.mul(R.add(1));
    } else twr = null;
    return { month: m, bmv, emv, flows: cf, return: ret };
  });
  const cfs: Array<[string, number]> = [[ends[0], -values[0]]];
  for (const f of flows) cfs.push([f.date, -f.cf]);
  cfs.push([ends[ends.length - 1], values[values.length - 1]]);
  return {
    accountId: acc.id,
    currency: acc.currency,
    months: rows,
    twr: twr ? (twr as Rat).sub(1).toFixed(6) : null,
    irr: irr(cfs),
  };
});
