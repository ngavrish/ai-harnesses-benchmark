/**
 * SHARED.md — shared expenses settlement: `settlement` entity (recorded payments) and `GET H/settle`.
 * Share computation/normalization of `transaction.shared` lives in src/entities/transaction.ts.
 */
import { db } from '../db.js';
import { route, ok } from '../http.js';
import { invalid } from '../lib/errors.js';
import { isInt, reqDate, type Obj } from '../lib/validate.js';
import { convertMicro, MissingRate } from '../lib/money.js';
import { isClosedDate, periodClosed, type Ctx } from '../context.js';
import { defineEntity, listEnt } from '../store.js';
import { runGuards } from '../hooks.js';
import { restEntity } from '../routes/rest.js';
import { listMembers } from '../routes/households.js';
import { accountCurrencies, rateTable } from '../reports.js';

function isMember(hid: string, userId: string): boolean {
  return !!db().get('SELECT 1 FROM members WHERE hid = ? AND user_id = ?', hid, userId);
}

export const settlementDef = defineEntity({
  type: 'settlement',
  plural: 'settlements',
  serverFields: ['createdBy'],
  noUpdate: true,
  normalize(ctx, input, prev) {
    if (typeof input.from !== 'string' || !input.from) invalid('from required');
    if (typeof input.to !== 'string' || !input.to) invalid('to required');
    if (input.from === input.to) invalid('from must differ from to');
    if (!isInt(input.amount) || input.amount <= 0) invalid('amount must be a positive integer');
    const date = reqDate(input.date, 'date');
    const createdBy = prev ? prev.createdBy : typeof input.createdBy === 'string' ? input.createdBy : ctx.actor;
    return { from: input.from, to: input.to, amount: input.amount, date, createdBy };
  },
  refs(ctx, next, prev) {
    if (prev || ctx.scratch.get('restore')) return;
    if (!isMember(ctx.hid, next.from) || !isMember(ctx.hid, next.to)) invalid('from and to must be members');
  },
  guard(ctx, prev, next) {
    if ((prev && isClosedDate(ctx, prev.date)) || (next && isClosedDate(ctx, next.date))) periodClosed();
    runGuards(ctx, 'settlement', prev, next);
  },
  sort(a, b) {
    return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  },
});

/**
 * Shares of one shared transaction converted to base currency (SHARED.md §1): each share converted on its own,
 * the rounding remainder (converted amount − Σ converted shares) goes to the largest share (first on ties).
 */
export function baseShares(amountBase: number, shares: number[], micro: bigint): number[] {
  const out = shares.map((s) => convertMicro(s, micro));
  const rem = amountBase - out.reduce((a, b) => a + b, 0);
  if (rem !== 0 && out.length > 0) {
    let best = 0;
    for (let i = 1; i < out.length; i++) if (out[i] > out[best]) best = i;
    out[best] += rem;
  }
  return out;
}

/** deterministic minimal settlement (SHARED.md §2) */
export function settleTransfers(nets: { userId: string; net: number }[]): { from: string; to: string; amount: number }[] {
  const bal = new Map(nets.map((n) => [n.userId, n.net]));
  const transfers: { from: string; to: string; amount: number }[] = [];
  for (;;) {
    let debtor: string | null = null;
    let creditor: string | null = null;
    for (const [u, v] of bal) {
      if (v < 0 && (debtor === null || v < bal.get(debtor)! || (v === bal.get(debtor)! && u < debtor))) debtor = u;
      if (v > 0 && (creditor === null || v > bal.get(creditor)! || (v === bal.get(creditor)! && u < creditor))) creditor = u;
    }
    if (debtor === null || creditor === null) break;
    const amount = Math.min(-bal.get(debtor)!, bal.get(creditor)!);
    transfers.push({ from: debtor, to: creditor, amount });
    bal.set(debtor, bal.get(debtor)! + amount);
    bal.set(creditor, bal.get(creditor)! - amount);
  }
  return transfers;
}

export function computeSettle(ctx: Ctx): Obj {
  const base = ctx.hh.base_currency;
  const currencies = accountCurrencies(ctx.hid);
  const rates = rateTable(ctx);
  const miss = new MissingRate();
  const paid = new Map<string, number>();
  const owed = new Map<string, number>();
  const add = (m: Map<string, number>, u: string, v: number) => m.set(u, (m.get(u) ?? 0) + v);
  const rows = db().all<{ data: string }>(
    "SELECT data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND data LIKE '%\"paidBy\"%' ORDER BY ord",
    ctx.hid,
  );
  for (const r of rows) {
    const t = JSON.parse(r.data) as Obj;
    if (!t.shared) continue;
    const cur = currencies.get(t.accountId) ?? base;
    const micro = rates.get(cur, t.date);
    if (micro === null) {
      miss.note(cur, t.date);
      continue;
    }
    const amountBase = convertMicro(t.amount, micro);
    const parts = t.shared.parts as { userId: string; share: number }[];
    const shares = baseShares(amountBase, parts.map((p) => p.share), micro);
    add(paid, t.shared.paidBy, amountBase);
    parts.forEach((p, i) => add(owed, p.userId, shares[i]));
  }
  miss.throwIf();
  for (const s of listEnt(ctx.hid, 'settlement')) {
    add(paid, s.from, s.amount);
    add(owed, s.to, s.amount);
  }
  const balances = listMembers(ctx.hid).map((m) => {
    const p = paid.get(m.user_id) ?? 0;
    const o = owed.get(m.user_id) ?? 0;
    return { userId: m.user_id, paid: p, owed: o, net: p - o };
  });
  return { baseCurrency: base, balances, transfers: settleTransfers(balances) };
}

export function register(): void {
  const H = '/api/households/:hid';
  route('GET', `${H}/settle`, (r) => ok(computeSettle(r.ctx)));
  restEntity('settlement', 'settle/payments', { patch: false });
}
