import { convert, prevMonth } from '../money';
import type { Entity, EntityMap } from './engine';
import type { Rate } from './household';

/** Account balance (SPEC §5) over all transactions, optionally only those with date ≤ asOf. */
export function accountBalance(account: Entity, transactions: Entity[], asOf?: string): number {
  let bal = Number(account.openingBalance ?? 0);
  for (const t of transactions) {
    if (asOf && t.date > asOf) continue;
    if (t.type === 'income' && t.accountId === account.id) bal += t.amount;
    else if (t.type === 'expense' && t.accountId === account.id) bal -= t.amount;
    else if (t.type === 'transfer') {
      if (t.accountId === account.id) bal -= t.amount;
      if (t.toAccountId === account.id) bal += t.toAmount ?? t.amount;
    }
  }
  return bal;
}

/** Rate on date D: the rate with the greatest date ≤ D; base currency → "1"; none → null. */
export function rateOn(rates: Rate[], currency: string, date: string, baseCurrency: string): string | null {
  if (currency === baseCurrency) return '1';
  let best: Rate | null = null;
  for (const r of rates) {
    if (r.currency !== currency || r.date > date) continue;
    if (!best || r.date > best.date) best = r;
  }
  return best ? best.rate : null;
}

export interface BudgetRow {
  budget: Entity;
  categoryName: string;
  spent: number;
  carryIn: number;
  available: number;
  remaining: number;
  over: boolean;
  missingRate: boolean;
}

interface BudgetCtx {
  entities: EntityMap;
  rates: Rate[];
  baseCurrency: string;
}

function spentFor(ctx: BudgetCtx, month: string, categoryId: string): { spent: number; missing: boolean } {
  let spent = 0;
  let missing = false;
  const accounts = ctx.entities.account ?? {};
  for (const t of Object.values(ctx.entities.transaction ?? {})) {
    if (t.type !== 'expense' || typeof t.date !== 'string' || !t.date.startsWith(month + '-')) continue;
    const currency = accounts[t.accountId]?.currency ?? ctx.baseCurrency;
    for (const s of t.splits ?? []) {
      if (s.categoryId !== categoryId) continue;
      const rate = rateOn(ctx.rates, currency, t.date, ctx.baseCurrency);
      if (rate === null) {
        missing = true;
        continue;
      }
      spent += convert(s.amount, rate);
    }
  }
  return { spent, missing };
}

function computeBudget(ctx: BudgetCtx, budget: Entity, depth: number): Omit<BudgetRow, 'budget' | 'categoryName'> {
  const { spent, missing } = spentFor(ctx, budget.month, budget.categoryId);
  let carryIn = 0;
  let missingRate = missing;
  if (depth < 1200) {
    const prev = ctx.entities.budget?.[`${prevMonth(budget.month)}:${budget.categoryId}`];
    if (prev && prev.rollover) {
      const p = computeBudget(ctx, prev, depth + 1);
      carryIn = p.remaining;
      missingRate = missingRate || p.missingRate;
    }
  }
  const available = budget.limit + carryIn;
  const remaining = available - spent;
  return { spent, carryIn, available, remaining, over: remaining < 0, missingRate };
}

export function budgetsForMonth(entities: EntityMap, month: string, rates: Rate[], baseCurrency: string): BudgetRow[] {
  const ctx: BudgetCtx = { entities, rates, baseCurrency };
  const cats = entities.category ?? {};
  const rows: BudgetRow[] = [];
  for (const b of Object.values(entities.budget ?? {})) {
    if (b.month !== month) continue;
    const cat = cats[b.categoryId];
    if (!cat) continue;
    rows.push({ budget: b, categoryName: cat.name, ...computeBudget(ctx, b, 0) });
  }
  rows.sort((a, b) => {
    const an = a.categoryName.toLowerCase();
    const bn = b.categoryName.toLowerCase();
    if (an !== bn) return an < bn ? -1 : 1;
    return a.budget.id < b.budget.id ? -1 : a.budget.id > b.budget.id ? 1 : 0;
  });
  return rows;
}

/** SPEC §5 list order: date desc, then later created first. */
export function sortTransactions(list: Entity[], order: Record<string, number>): Entity[] {
  return [...list].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (order[b.id] ?? 0) - (order[a.id] ?? 0);
  });
}
