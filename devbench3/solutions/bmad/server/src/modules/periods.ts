/**
 * PERIODS.md — closing periods (`PUT H/period`) and account reconciliation (`POST/DELETE H/accounts/:id/reconcile`).
 * The guards themselves (PERIOD_CLOSED / RECONCILED) live in the core entity definitions.
 */
import { db } from '../db.js';
import { route, ok } from '../http.js';
import { ApiError, fail, invalid } from '../lib/errors.js';
import { isInt, isObj, isValidMonth, lastDayOfMonth, monthOf, reqDate, type Obj } from '../lib/validate.js';
import { reloadHousehold, requireOwner, requireWriter, today, type Ctx } from '../context.js';
import { getVisible, present, defOf } from '../crud.js';
import { writeEnt } from '../store.js';
import { accountBalance } from '../entities/account.js';

export function setClosedThrough(ctx: Ctx, value: unknown): string | null {
  if (value !== null && !isValidMonth(value)) invalid('closedThrough must be YYYY-MM or null');
  if (value !== null) {
    if (value >= monthOf(today(ctx))) invalid('closedThrough must be before the current month');
    const pending = db().get('SELECT 1 FROM txi WHERE hid = ? AND pending = 1 AND date <= ? LIMIT 1', ctx.hid, lastDayOfMonth(value));
    if (pending) fail('PENDING_TRANSACTIONS', 'pending transactions in the closed range');
  }
  db().run('UPDATE households SET closed_through = ? WHERE id = ?', value, ctx.hid);
  reloadHousehold(ctx);
  return value;
}

function setReconciled(ctx: Ctx, acc: Obj, value: string | null): Obj {
  const { id: _id, version: _v, ...rest } = acc;
  const w = writeEnt(ctx, 'account', acc.id, { ...rest, reconciledThrough: value });
  return w ? w.next! : acc;
}

export function reconcile(ctx: Ctx, accountId: string, body: unknown): Obj {
  requireWriter(ctx);
  if (!isObj(body)) invalid('body must be an object');
  const date = reqDate(body.date, 'date');
  if (!isInt(body.balance)) invalid('balance must be an integer');
  const acc = getVisible(ctx, 'account', accountId);
  if (date > today(ctx)) invalid('date must not be in the future');
  if (acc.reconciledThrough && date <= acc.reconciledThrough) invalid('date must be after reconciledThrough');
  const pending = db().get(
    'SELECT 1 FROM txi WHERE hid = ? AND pending = 1 AND date <= ? AND (acc = ? OR acc2 = ?) LIMIT 1',
    ctx.hid, date, acc.id, acc.id,
  );
  if (pending) fail('PENDING_TRANSACTIONS', 'account has pending transactions');
  const expected = accountBalance(ctx.hid, acc, date);
  if (expected !== body.balance) {
    throw new ApiError('RECONCILE_MISMATCH', 'balance mismatch', { expected, difference: body.balance - expected });
  }
  return setReconciled(ctx, acc, date);
}

export function register(): void {
  const H = '/api/households/:hid';
  route('PUT', `${H}/period`, (r) => {
    const ctx = r.ctx;
    requireOwner(ctx);
    const b = r.body;
    if (!isObj(b) || !('closedThrough' in b)) invalid('closedThrough required');
    return ok({ closedThrough: setClosedThrough(ctx, b.closedThrough) });
  });

  route('POST', `${H}/accounts/:id/reconcile`, (r) => {
    const acc = reconcile(r.ctx, r.params.id, r.body);
    return ok(present(r.ctx, defOf('account'), acc));
  });

  route('DELETE', `${H}/accounts/:id/reconcile`, (r) => {
    const ctx = r.ctx;
    requireOwner(ctx);
    const acc = getVisible(ctx, 'account', r.params.id);
    return ok(present(ctx, defOf('account'), setReconciled(ctx, acc, null)));
  });
}
