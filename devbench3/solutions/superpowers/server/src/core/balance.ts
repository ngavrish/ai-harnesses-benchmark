import { q } from '../db.js';
import { balanceHooks, type ReadCtx } from './registry.js';

const MAX_DATE = '9999-12-31';

/** Transaction-only balance movement of an account up to asOf (inclusive), in account currency. */
export function txnBalanceDelta(c: ReadCtx, accountId: string, asOf: string | null): number {
  // whole months come from the acc_month aggregate (maintained by recordChange); the month of asOf is summed exactly
  if (asOf === null || asOf >= MAX_DATE) {
    return (q(c.db, 'SELECT COALESCE(SUM(s), 0) AS s FROM acc_month WHERE hid = ? AND acc = ?').get(c.hid, accountId) as { s: number }).s;
  }
  const month = asOf.slice(0, 7);
  const before = q(c.db, 'SELECT COALESCE(SUM(s), 0) AS s FROM acc_month WHERE hid = ? AND acc = ? AND month < ?').get(c.hid, accountId, month) as {
    s: number;
  };
  const first = `${month}-01`;
  const a = q(
    c.db,
    `SELECT COALESCE(SUM(CASE k_kind WHEN 'income' THEN k_amount ELSE -k_amount END), 0) AS s FROM ent INDEXED BY ent_txn_search
     WHERE hid = ? AND type = 'transaction' AND k_acc = ? AND k_date >= ? AND k_date <= ? AND deleted = 0`,
  ).get(c.hid, accountId, first, asOf) as { s: number };
  const b = q(
    c.db,
    `SELECT COALESCE(SUM(k_amount2), 0) AS s FROM ent INDEXED BY ent_acc2n
     WHERE hid = ? AND type = 'transaction' AND k_acc2 = ? AND k_date >= ? AND k_date <= ? AND deleted = 0`,
  ).get(c.hid, accountId, first, asOf) as { s: number };
  return before.s + a.s + b.s;
}

/** Account balance on asOf (null = all time): openingBalance + transactions + balanceHooks. */
export function accountBalance(c: ReadCtx, account: { id: string; openingBalance: number }, asOf: string | null): number {
  let b = account.openingBalance + txnBalanceDelta(c, account.id, asOf);
  for (const h of balanceHooks) b += h(c, account.id, asOf);
  return b;
}
