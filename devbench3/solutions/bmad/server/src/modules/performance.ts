/** PERFORMANCE.md — account performance: monthly modified Dietz returns, TWR, IRR. */
import { db } from '../db.js';
import { route, ok } from '../http.js';
import { invalid } from '../lib/errors.js';
import { Frac, ONE } from '../lib/frac.js';
import { addMonth, dateToDays, lastDayOfMonth, monthDiff, reqMonth, type Obj } from '../lib/validate.js';
import type { Ctx } from '../context.js';
import { getVisible } from '../crud.js';
import { accountBalance } from '../entities/account.js';
import { accountExtraValue } from '../hooks.js';
import { irr } from './assets.js';

/** account value at end of day d (account currency) */
function valueAt(ctx: Ctx, acc: Obj, d: string): number {
  return accountBalance(ctx.hid, acc, d) + accountExtraValue(ctx, acc.id, d);
}

/** external flows (transfers) of account between dates inclusive, chronological */
function transferFlows(hid: string, acc: string, from: string, to: string): { date: string; amount: number }[] {
  const rows = db().all<{ date: string; acc: string; acc2: string; amount: number; amount2: number }>(
    `SELECT date, acc, acc2, amount, amount2 FROM txi WHERE hid = ? AND type = 'transfer' AND (acc = ? OR acc2 = ?) AND date >= ? AND date <= ? ORDER BY date, ord`,
    hid, acc, acc, from, to,
  );
  return rows.map((r) => ({ date: r.date, amount: r.acc2 === acc ? r.amount2 : -r.amount }));
}

export function performance(ctx: Ctx, acc: Obj, from: string, to: string): Obj {
  const months: string[] = [];
  for (let i = 0; i <= monthDiff(from, to); i++) months.push(addMonth(from, i));
  const ends = [lastDayOfMonth(addMonth(from, -1)), ...months.map(lastDayOfMonth)];
  const values = ends.map((d) => valueAt(ctx, acc, d));
  const flows = transferFlows(ctx.hid, acc.id, `${months[0]}-01`, ends[ends.length - 1]);
  let twr: Frac | null = ONE;
  const rows = months.map((m, i) => {
    const bmv = values[i], emv = values[i + 1];
    const n = +ends[i + 1].slice(8, 10);
    let cf = 0;
    let w = new Frac(0n);
    for (const f of flows) {
      if (f.date.slice(0, 7) !== m) continue;
      cf += f.amount;
      w = w.add(new Frac(BigInt(f.amount) * BigInt(n - +f.date.slice(8, 10)), BigInt(n)));
    }
    const denom = w.add(bmv);
    let ret: Frac | null = null;
    if (denom.sign() > 0) ret = new Frac(BigInt(emv - bmv - cf)).div(denom);
    twr = twr && ret ? twr.mul(ret.add(1)) : null;
    return { month: m, bmv, emv, flows: cf, return: ret ? ret.toFixed(6) : null };
  });
  const t0 = ends[0];
  const cfs = [{ days: dateToDays(t0), amount: -values[0] }];
  for (const f of flows) cfs.push({ days: dateToDays(f.date), amount: -f.amount });
  cfs.push({ days: dateToDays(ends[ends.length - 1]), amount: values[values.length - 1] });
  const tw = twr as Frac | null;
  return {
    accountId: acc.id,
    currency: acc.currency,
    months: rows,
    twr: tw ? tw.sub(1).toFixed(6) : null,
    irr: irr(cfs),
  };
}

export function register(): void {
  route('GET', '/api/households/:hid/accounts/:id/performance', (r) => {
    const from = reqMonth(r.query.get('from'), 'from');
    const to = reqMonth(r.query.get('to'), 'to');
    if (from > to) invalid('from must be <= to');
    if (monthDiff(from, to) + 1 > 120) invalid('at most 120 months');
    const acc = getVisible(r.ctx, 'account', r.params.id);
    return ok(performance(r.ctx, acc, from, to));
  });
}
