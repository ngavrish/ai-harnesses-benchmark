/** CHANGE2.md §3 (currency balances) and §4 (FX revaluation) routes. */
import { validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { isDate } from '../../core/dates.js';
import { isObj } from '../../core/validate.js';
import { currencyBalances, revaluation } from '../../lib/fx.js';
import { lib } from './common.js';
import { currencyAccounts, entriesOf, fullChart, makeEntry, rateFn, requireBooks } from './index.js';

export function registerFx(r: Router, E: string): void {
  r.get(`${E}/currency-balances`, (ctx: Ctx) => {
    const c = ctx.rc();
    const b = requireBooks(c, ctx.params.id);
    const date = ctx.query.date;
    if (!isDate(date)) throw validation('date must be YYYY-MM-DD', { field: 'date' });
    return currencyBalances(entriesOf(c, b.entityId), currencyAccounts(c, b.entityId), date);
  });
}

export function registerFxRevaluation(r: Router, E: string): void {
  r.post(
    `${E}/fx-revaluation`,
    (ctx: Ctx) => {
      const body = isObj(ctx.body) ? ctx.body : {};
      return ctx.write((c) => {
        const b = requireBooks(c, ctx.params.id);
        const date = body.date;
        if (!isDate(date)) throw validation('date must be YYYY-MM-DD', { field: 'date' });
        const all = entriesOf(c, b.entityId);
        const res = lib(() =>
          revaluation({
            fw: b.framework,
            date,
            bookCurrency: b.currency,
            balances: currencyBalances(all, currencyAccounts(c, b.entityId), date),
            rate: rateFn(c),
            chartCodes: fullChart(c, b).map((a) => a.code),
            closedYears: b.closedYears,
          }),
        );
        const entryIds = res.drafts.map((d) => makeEntry(c, b.entityId, d, all, null).id);
        return { date, accounts: res.accounts, entryIds };
      });
    },
    { minRole: 'editor' },
  );
}
