import { describe, expect, it } from 'vitest';
import {
  accountBalance,
  computeBalances,
  computeBudgets,
  isValidDate,
  isValidMonth,
  nextMonth,
  prevMonth,
  rateOn,
  sortTransactions,
  currentMonth,
  todayIso,
} from '../src/calc';
import type { Account, Budget, Category, Transaction } from '../src/types';

const acc = (id: string, currency = 'USD', openingBalance = 0): Account => ({ id, name: id, currency, openingBalance, version: 1 });
const tx = (p: Partial<Transaction> & { id: string }): Transaction => ({
  type: 'expense',
  date: '2026-03-05',
  accountId: 'a',
  amount: 100,
  splits: [],
  toAccountId: null,
  toAmount: null,
  payee: '',
  note: '',
  version: 1,
  ...p,
});

describe('balances', () => {
  const txs = [
    tx({ id: '1', type: 'income', amount: 5000 }),
    tx({ id: '2', type: 'expense', amount: 1250 }),
    tx({ id: '3', type: 'transfer', amount: 1000, toAccountId: 'b', toAmount: 900, date: '2026-04-01' }),
  ];
  it('computes per SPEC', () => {
    const a = acc('a', 'USD', 1000);
    const b = acc('b', 'EUR');
    expect(accountBalance(a, txs)).toBe(1000 + 5000 - 1250 - 1000);
    expect(accountBalance(b, txs)).toBe(900);
    expect(accountBalance(a, txs, '2026-03-31')).toBe(4750);
    expect(computeBalances([a, b], txs)).toEqual({ a: 3750, b: 900 });
  });
  it('sorts transactions by date desc then creation desc', () => {
    const order = { '1': 1, '2': 2, '3': 3 };
    expect(sortTransactions(txs, order).map((t) => t.id)).toEqual(['3', '2', '1']);
  });
});

describe('budgets', () => {
  const cats: Record<string, Category> = {
    food: { id: 'food', name: 'Food', kind: 'expense', version: 1 },
    car: { id: 'car', name: 'car', kind: 'expense', version: 1 },
  };
  const budgets: Budget[] = [
    { id: '2026-02:food', month: '2026-02', categoryId: 'food', limit: 1000, rollover: true, version: 1 },
    { id: '2026-03:food', month: '2026-03', categoryId: 'food', limit: 1000, rollover: false, version: 1 },
    { id: '2026-03:car', month: '2026-03', categoryId: 'car', limit: 500, rollover: false, version: 1 },
  ];
  const accounts = { a: acc('a'), e: acc('e', 'EUR') };
  const transactions = [
    tx({ id: 't1', date: '2026-02-10', amount: 1500, splits: [{ categoryId: 'food', amount: 1500 }] }),
    tx({ id: 't2', date: '2026-03-10', amount: 300, splits: [{ categoryId: 'food', amount: 200 }, { categoryId: 'car', amount: 100 }] }),
    tx({ id: 't3', date: '2026-03-11', accountId: 'e', amount: 100, splits: [{ categoryId: 'car', amount: 100 }] }),
  ];
  it('computes spent, carry-in and remaining', () => {
    const views = computeBudgets(
      { budgets, categories: cats, transactions, accounts, rates: [{ currency: 'EUR', date: '2026-01-01', rate: '1.500000' }], baseCurrency: 'USD' },
      '2026-03',
    );
    expect(views.map((v) => v.categoryId)).toEqual(['car', 'food']);
    const food = views[1];
    expect(food.spent).toBe(200);
    expect(food.carryIn).toBe(-500);
    expect(food.remaining).toBe(300);
    const car = views[0];
    expect(car.spent).toBe(250);
    expect(car.remaining).toBe(250);
    expect(car.over).toBe(false);
  });
  it('returns null when a rate is missing', () => {
    const views = computeBudgets({ budgets, categories: cats, transactions, accounts, rates: [], baseCurrency: 'USD' }, '2026-03');
    expect(views[0].spent).toBeNull();
    expect(views[0].remaining).toBeNull();
  });
});

describe('dates', () => {
  it('handles months and dates', () => {
    expect(prevMonth('2026-01')).toBe('2025-12');
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2026-03')).toBe('2026-04');
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2024-02-29')).toBe(true);
    expect(isValidDate('2024-2-29')).toBe(false);
    expect(isValidMonth('2026-13')).toBe(false);
    expect(isValidMonth('2026-12')).toBe(true);
    expect(rateOn([{ currency: 'EUR', date: '2026-05-01', rate: '2' }], 'EUR', '2026-04-01', 'USD')).toBeNull();
    expect(todayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(currentMonth()).toMatch(/^\d{4}-\d{2}$/);
  });
});
