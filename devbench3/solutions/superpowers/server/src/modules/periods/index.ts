/**
 * PERIODS.md — period close (closedThrough) and account reconciliation (reconciledThrough).
 */
import type { App } from '../../app.js';
import { todayIn } from '../../clock.js';
import { q } from '../../db.js';
import { ApiError, notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { accountBalance } from '../../core/balance.js';
import { isDate, isMonth, lastDayOfMonth } from '../../core/dates.js';
import { type ReadCtx, type WriteCtx, writeGuards } from '../../core/registry.js';
import { getEntity, getVisible, toRest, updateEntity } from '../../core/store.js';
import { requireObj } from '../../core/validate.js';
import type { ServerModule } from '../index.js';

const H = '/api/households/:hid';

/** Last closed date (YYYY-MM-DD) or null. */
export function closedThroughDate(c: ReadCtx): string | null {
  const m = c.hh.closed_through;
  return m ? lastDayOfMonth(m) : null;
}

export function isClosedDate(c: ReadCtx, date: unknown): boolean {
  const L = closedThroughDate(c);
  return L !== null && typeof date === 'string' && date <= L;
}

/** reconciledThrough of an account (any visibility) or null. */
function recThrough(c: ReadCtx, accountId: unknown): string | null {
  if (typeof accountId !== 'string') return null;
  const a = getEntity(c.db, c.hid, 'account', accountId);
  return a?.reconciledThrough ?? null;
}

/** Transaction is reconciled: its date ≤ reconciledThrough of accountId or toAccountId. */
export function isReconciledTxn(c: ReadCtx, t: any): boolean {
  if (!t || typeof t.date !== 'string') return false;
  const r1 = recThrough(c, t.accountId);
  if (r1 && t.date <= r1) return true;
  const r2 = t.toAccountId ? recThrough(c, t.toAccountId) : null;
  return !!(r2 && t.date <= r2);
}

const BALANCE_FIELDS = ['type', 'date', 'accountId', 'toAccountId', 'amount', 'toAmount'];
/** Types whose `date` field is guarded by the period close. */
const DATED = new Set(['settlement', 'trade', 'valuation', 'fundflow', 'price', 'rate']);

const closed = () => new ApiError('PERIOD_CLOSED', 'period is closed');
const reconciled = () => new ApiError('RECONCILED', 'reconciled');

function periodGuard(c: WriteCtx, type: string, before: any, after: any): void {
  if (!c.hh.closed_through) return;
  if (type === 'transaction' || DATED.has(type)) {
    if ((before && isClosedDate(c, before.date)) || (after && isClosedDate(c, after.date))) throw closed();
  } else if (type === 'budget') {
    const m = c.hh.closed_through;
    if ((before && before.month <= m) || (after && after.month <= m)) throw closed();
  } else if (type === 'account') {
    if (before && after && before.openingBalance !== after.openingBalance) throw closed();
  }
}

function reconcileGuard(c: WriteCtx, type: string, before: any, after: any): void {
  if (type === 'transaction') {
    if (before && after) {
      const balanceChanged = BALANCE_FIELDS.some((f) => JSON.stringify(before[f] ?? null) !== JSON.stringify(after[f] ?? null));
      if (balanceChanged && (isReconciledTxn(c, before) || isReconciledTxn(c, after))) throw reconciled();
    } else if (before && isReconciledTxn(c, before)) throw reconciled();
    else if (after && isReconciledTxn(c, after)) throw reconciled();
  } else if (type === 'account') {
    if (before && after && before.openingBalance !== after.openingBalance && before.reconciledThrough) throw reconciled();
  } else if (type === 'trade') {
    for (const t of [before, after]) {
      if (!t) continue;
      const r = recThrough(c, t.accountId);
      if (r && typeof t.date === 'string' && t.date <= r) throw reconciled();
    }
  }
}

function householdToday(c: ReadCtx): string {
  return todayIn(c.hh.timezone, c.now);
}

export const periodsModule: ServerModule = {
  name: 'periods',
  init() {
    writeGuards.push(periodGuard, reconcileGuard);
  },
  register(router: Router, _app: App) {
    router.put(
      `${H}/period`,
      (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        if (!('closedThrough' in b)) throw validation('closedThrough required');
        const v = b.closedThrough;
        if (v !== null && !isMonth(v)) throw validation('closedThrough must be YYYY-MM or null');
        return ctx.write((c) => {
          if (v !== null) {
            if (v >= householdToday(c).slice(0, 7)) throw validation('closedThrough must be before the current month');
            const p = q(
              c.db,
              `SELECT 1 AS x FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND k_date <= ? AND json_extract(data, '$.pending') = 1 LIMIT 1`,
            ).get(c.hid, lastDayOfMonth(v));
            if (p) throw new ApiError('PENDING_TRANSACTIONS', 'pending transactions in the closed range');
          }
          q(c.db, 'UPDATE households SET closed_through = ? WHERE id = ?').run(v, c.hid);
          return { closedThrough: v };
        });
      },
      { minRole: 'owner' },
    );

    router.post(
      `${H}/accounts/:id/reconcile`,
      (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        if (!isDate(b.date)) throw validation('date must be YYYY-MM-DD');
        if (typeof b.balance !== 'number' || !Number.isSafeInteger(b.balance)) throw validation('balance must be an integer');
        const date: string = b.date;
        const balance: number = b.balance;
        const obj = ctx.write((c) => {
          const acc = getVisible(c, 'account', ctx.params.id);
          if (!acc) throw notFound('account not found');
          if (date > householdToday(c)) throw validation('date must not be in the future');
          if (acc.reconciledThrough && date <= acc.reconciledThrough) throw validation('date must be after reconciledThrough');
          const p = q(
            c.db,
            `SELECT 1 AS x FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND (k_acc = ? OR k_acc2 = ?) AND k_date <= ?
             AND json_extract(data, '$.pending') = 1 LIMIT 1`,
          ).get(c.hid, acc.id, acc.id, date);
          if (p) throw new ApiError('PENDING_TRANSACTIONS', 'pending transactions');
          const expected = accountBalance(c, acc, date);
          if (expected !== balance)
            throw new ApiError('RECONCILE_MISMATCH', 'balance mismatch', { expected, difference: balance - expected });
          return updateEntity(c, 'account', acc.id, { reconciledThrough: date }, { trusted: true }).obj;
        });
        return toRest(ctx.rc(), 'account', obj);
      },
      { minRole: 'editor' },
    );

    router.delete(
      `${H}/accounts/:id/reconcile`,
      (ctx: Ctx) => {
        const obj = ctx.write((c) => {
          const acc = getVisible(c, 'account', ctx.params.id);
          if (!acc) throw notFound('account not found');
          return updateEntity(c, 'account', acc.id, { reconciledThrough: null }, { trusted: true }).obj;
        });
        return toRest(ctx.rc(), 'account', obj);
      },
      { minRole: 'owner' },
    );
  },
};
