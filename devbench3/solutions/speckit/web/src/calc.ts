/** Local computations by SPEC §5. */
import { convertAmount } from './money';
import type { Account, Budget, BudgetView, Category, Rate, Transaction } from './types';

export function accountBalance(account: Account, txs: Iterable<Transaction>, asOf?: string): number {
  let b = account.openingBalance;
  for (const t of txs) {
    if (asOf && t.date > asOf) continue;
    if (t.type === 'transfer') {
      if (t.accountId === account.id) b -= t.amount;
      if (t.toAccountId === account.id) b += t.toAmount ?? t.amount;
    } else if (t.accountId === account.id) {
      b += t.type === 'income' ? t.amount : -t.amount;
    }
  }
  return b;
}

export function computeBalances(accounts: Account[], txs: Transaction[]): Record<string, number> {
  const res: Record<string, number> = {};
  for (const a of accounts) res[a.id] = a.openingBalance;
  for (const t of txs) {
    if (t.type === 'transfer') {
      if (t.accountId in res) res[t.accountId] -= t.amount;
      if (t.toAccountId && t.toAccountId in res) res[t.toAccountId] += t.toAmount ?? t.amount;
    } else if (t.accountId in res) {
      res[t.accountId] += t.type === 'income' ? t.amount : -t.amount;
    }
  }
  return res;
}

/** Sort transactions: date desc, later created first. */
export function sortTransactions(txs: Transaction[], order: Record<string, number>): Transaction[] {
  return [...txs].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (order[b.id] ?? 0) - (order[a.id] ?? 0);
  });
}

export function sortByOrder<T extends { id: string }>(items: T[], order: Record<string, number>): T[] {
  return [...items].sort((a, b) => (order[a.id] ?? 0) - (order[b.id] ?? 0));
}

/** Rate for currency on date (largest date ≤ D); base currency → "1". */
export function rateOn(rates: Rate[], currency: string, date: string, base: string): string | null {
  if (currency === base) return '1';
  let best: Rate | null = null;
  for (const r of rates) {
    if (r.currency !== currency || r.date > date) continue;
    if (!best || r.date > best.date) best = r;
  }
  return best ? best.rate : null;
}

export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = m === 1 ? [y - 1, 12] : [y, m - 1];
  return `${String(d[0]).padStart(4, '0')}-${String(d[1]).padStart(2, '0')}`;
}

export function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = m === 12 ? [y + 1, 1] : [y, m + 1];
  return `${String(d[0]).padStart(4, '0')}-${String(d[1]).padStart(2, '0')}`;
}

export interface BudgetCalcInput {
  budgets: Budget[];
  categories: Record<string, Category>;
  transactions: Transaction[];
  accounts: Record<string, Account>;
  rates: Rate[];
  baseCurrency: string;
}

/** spent for category in month (base currency); null when a rate is missing. */
export function spentFor(input: BudgetCalcInput, month: string, categoryId: string): number | null {
  let spent = 0;
  for (const t of input.transactions) {
    if (t.type !== 'expense' || t.date.slice(0, 7) !== month) continue;
    const acc = input.accounts[t.accountId];
    const currency = acc ? acc.currency : input.baseCurrency;
    for (const s of t.splits) {
      if (s.categoryId !== categoryId) continue;
      const rate = rateOn(input.rates, currency, t.date, input.baseCurrency);
      if (rate === null) return null;
      const v = convertAmount(s.amount, rate);
      if (v === null) return null;
      spent += v;
    }
  }
  return spent;
}

export function computeBudgets(input: BudgetCalcInput, month: string): BudgetView[] {
  const byKey = new Map<string, Budget>();
  for (const b of input.budgets) byKey.set(`${b.month}:${b.categoryId}`, b);
  const memo = new Map<string, number | null>();
  const remainingOf = (m: string, categoryId: string, depth: number): number | null => {
    const key = `${m}:${categoryId}`;
    if (memo.has(key)) return memo.get(key) ?? null;
    const b = byKey.get(key);
    if (!b) return 0;
    const carry = carryIn(m, categoryId, depth);
    const spent = spentFor(input, m, categoryId);
    const r = carry === null || spent === null ? null : b.limit + carry - spent;
    memo.set(key, r);
    return r;
  };
  const carryIn = (m: string, categoryId: string, depth: number): number | null => {
    if (depth > 2400) return 0;
    const pm = prevMonth(m);
    const pb = byKey.get(`${pm}:${categoryId}`);
    if (!pb || !pb.rollover) return 0;
    return remainingOf(pm, categoryId, depth + 1);
  };
  const list = input.budgets.filter((b) => b.month === month);
  const views: BudgetView[] = list.map((b) => {
    const spent = spentFor(input, month, b.categoryId);
    const carry = carryIn(month, b.categoryId, 0);
    const available = carry === null ? null : b.limit + carry;
    const remaining = available === null || spent === null ? null : available - spent;
    return { ...b, spent, carryIn: carry, available, remaining, over: remaining === null ? null : remaining < 0 };
  });
  const nameOf = (b: Budget) => (input.categories[b.categoryId]?.name ?? '').toLowerCase();
  views.sort((a, b) => {
    const na = nameOf(a);
    const nb = nameOf(b);
    if (na !== nb) return na < nb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return views;
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function currentMonth(): string {
  return todayIso().slice(0, 7);
}

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidMonth(s: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}
