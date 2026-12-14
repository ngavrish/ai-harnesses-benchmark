import { convert, divRound } from './money';
import { prevMonth } from './dates';
import { list } from './model';
import type { Account, Budget, Category, EntityMap, Rate, ServerBudget, Trade, Transaction } from './types';

/** Cash of a trade: quantity × price rounded half away from zero. */
export function tradeCash(quantity: string, price: number): number {
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(quantity);
  if (!m) return 0;
  const q = BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? '').padEnd(6, '0'));
  return Number(divRound(q * BigInt(price), 1_000_000n));
}

export function tradeEffect(t: Trade): number {
  const cash = tradeCash(t.quantity, t.price);
  const fee = t.fee ?? 0;
  return t.side === 'buy' ? -(cash + fee) : cash - fee;
}

/** Current balance of every account (SPEC §5 + INVEST trades). */
export function balances(view: EntityMap): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of list<Account>(view, 'account')) out[a.id] = a.openingBalance ?? 0;
  for (const t of list<Transaction>(view, 'transaction')) {
    if (t.type === 'income') {
      if (t.accountId in out) out[t.accountId] += t.amount;
    } else if (t.type === 'expense') {
      if (t.accountId in out) out[t.accountId] -= t.amount;
    } else {
      if (t.accountId in out) out[t.accountId] -= t.amount;
      if (t.toAccountId && t.toAccountId in out) out[t.toAccountId] += t.toAmount ?? t.amount;
    }
  }
  for (const tr of list<Trade>(view, 'trade')) {
    if (tr.accountId in out) out[tr.accountId] += tradeEffect(tr);
  }
  return out;
}

/** Transactions ordered by date desc, later-created first. */
export function sortTransactions(txs: Transaction[], order: Record<string, number>): Transaction[] {
  return [...txs].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (order[b.id] ?? 0) - (order[a.id] ?? 0);
  });
}

/** Rate for currency on date (largest date ≤ D), '1' for base currency, null when missing. */
export function rateOn(rates: Rate[], currency: string, date: string, base: string): string | null {
  if (currency === base) return '1';
  let best: Rate | null = null;
  for (const r of rates) {
    if (r.currency === currency && r.date <= date && (!best || r.date > best.date)) best = r;
  }
  return best ? best.rate : null;
}

export interface BudgetRow {
  budget: Budget;
  categoryName: string;
  spent: number;
  carryIn: number;
  available: number;
  remaining: number;
  over: boolean;
}

export function computeBudgets(
  view: EntityMap,
  month: string,
  base: string,
  rates: Rate[],
  cache: Record<string, ServerBudget[]> = {},
): BudgetRow[] {
  const budgets = list<Budget>(view, 'budget');
  const categories = view.category ?? {};
  const accounts = view.account ?? {};
  const txs = list<Transaction>(view, 'transaction').filter((t) => t.type === 'expense');
  const byKey = new Map<string, Budget>();
  for (const b of budgets) byKey.set(`${b.month}:${b.categoryId}`, b);

  const spentMemo = new Map<string, number>();
  const spentFor = (m: string, categoryId: string): number => {
    const key = `${m}:${categoryId}`;
    const memo = spentMemo.get(key);
    if (memo !== undefined) return memo;
    let spent = 0;
    let missing = false;
    for (const t of txs) {
      if (t.date.slice(0, 7) !== m) continue;
      for (const s of t.splits ?? []) {
        if (s.categoryId !== categoryId) continue;
        const cur = String(accounts[t.accountId]?.currency ?? base);
        const rate = rateOn(rates, cur, t.date, base);
        if (rate === null) {
          missing = true;
          continue;
        }
        spent += rate === '1' ? s.amount : convert(s.amount, rate);
      }
    }
    if (missing) {
      const cached = cache[m]?.find((b) => b.categoryId === categoryId);
      if (cached) spent = cached.spent;
    }
    spentMemo.set(key, spent);
    return spent;
  };

  const remainingMemo = new Map<string, number>();
  const remainingOf = (b: Budget, depth: number): number => {
    const key = b.id;
    const memo = remainingMemo.get(key);
    if (memo !== undefined) return memo;
    const carry = depth > 600 ? 0 : carryInOf(b, depth);
    const rem = b.limit + carry - spentFor(b.month, b.categoryId);
    remainingMemo.set(key, rem);
    return rem;
  };
  const carryInOf = (b: Budget, depth: number): number => {
    const prev = byKey.get(`${prevMonth(b.month)}:${b.categoryId}`);
    if (!prev || !prev.rollover) return 0;
    return remainingOf(prev, depth + 1);
  };

  const rows: BudgetRow[] = budgets
    .filter((b) => b.month === month)
    .map((b) => {
      const carryIn = carryInOf(b, 0);
      const spent = spentFor(b.month, b.categoryId);
      const available = b.limit + carryIn;
      const remaining = available - spent;
      return {
        budget: b,
        categoryName: String((categories[b.categoryId] as unknown as Category | undefined)?.name ?? ''),
        spent,
        carryIn,
        available,
        remaining,
        over: remaining < 0,
      };
    });
  rows.sort((a, b) => {
    const an = a.categoryName.toLowerCase();
    const bn = b.categoryName.toLowerCase();
    if (an !== bn) return an < bn ? -1 : 1;
    return a.budget.id < b.budget.id ? -1 : a.budget.id > b.budget.id ? 1 : 0;
  });
  return rows;
}
