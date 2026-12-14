import { describe, expect, it } from 'vitest';
import { balances, computeBudgets, rateOn, sortTransactions, tradeCash } from './compute';
import type { EntityMap, Transaction } from './types';

const view = (): EntityMap => ({
  account: {
    a: { id: 'a', name: 'Cash', currency: 'USD', openingBalance: 10000, version: 1 },
    b: { id: 'b', name: 'Euro', currency: 'EUR', openingBalance: 0, version: 1 },
  },
  category: {
    food: { id: 'food', name: 'Food', kind: 'expense', version: 1 },
    fun: { id: 'fun', name: 'Fun', kind: 'expense', version: 1 },
    sal: { id: 'sal', name: 'Salary', kind: 'income', version: 1 },
  },
  transaction: {
    t1: { id: 't1', type: 'expense', date: '2026-03-05', accountId: 'a', amount: 1500, splits: [{ categoryId: 'food', amount: 1500 }], toAccountId: null, toAmount: null, payee: '', note: '', version: 1 },
    t2: { id: 't2', type: 'income', date: '2026-03-06', accountId: 'a', amount: 5000, splits: [{ categoryId: 'sal', amount: 5000 }], toAccountId: null, toAmount: null, payee: '', note: '', version: 1 },
    t3: { id: 't3', type: 'transfer', date: '2026-03-07', accountId: 'a', amount: 1000, splits: [], toAccountId: 'b', toAmount: 900, payee: '', note: '', version: 1 },
    t4: { id: 't4', type: 'expense', date: '2026-03-08', accountId: 'b', amount: 1000, splits: [{ categoryId: 'food', amount: 1000 }], toAccountId: null, toAmount: null, payee: '', note: '', version: 1 },
    t5: { id: 't5', type: 'expense', date: '2026-02-08', accountId: 'a', amount: 4000, splits: [{ categoryId: 'food', amount: 4000 }], toAccountId: null, toAmount: null, payee: '', note: '', version: 1 },
  },
  trade: {
    tr1: { id: 'tr1', accountId: 'a', date: '2026-03-01', symbol: 'X', side: 'buy', quantity: '1.500000', price: 1001, fee: 10, version: 1 },
    tr2: { id: 'tr2', accountId: 'a', date: '2026-03-02', symbol: 'X', side: 'sell', quantity: '1', price: 2000, fee: 0, version: 1 },
  },
  budget: {
    '2026-02:food': { id: '2026-02:food', month: '2026-02', categoryId: 'food', limit: 3000, rollover: true, version: 1 },
    '2026-03:food': { id: '2026-03:food', month: '2026-03', categoryId: 'food', limit: 5000, rollover: false, version: 1 },
    '2026-03:fun': { id: '2026-03:fun', month: '2026-03', categoryId: 'fun', limit: 100, rollover: false, version: 1 },
  },
});

describe('compute', () => {
  it('computes balances with transfers and trades', () => {
    const b = balances(view());
    // 10000 - 1500 + 5000 - 1000 - 4000 - (1502+10) + 2000
    expect(b.a).toBe(10000 - 1500 + 5000 - 1000 - 4000 - 1512 + 2000);
    expect(b.b).toBe(900 - 1000);
    expect(tradeCash('1.500000', 1001)).toBe(1502);
    expect(tradeCash('bad', 1)).toBe(0);
  });

  it('sorts transactions by date desc then creation desc', () => {
    const txs = Object.values(view().transaction) as unknown as Transaction[];
    const same = { ...txs[0], id: 'later' };
    const sorted = sortTransactions([...txs, same], { t1: 1, later: 2 });
    expect(sorted.map((t) => t.id)).toEqual(['t4', 't3', 't2', 'later', 't1', 't5']);
  });

  it('finds rates', () => {
    const rates = [
      { currency: 'EUR', date: '2026-01-01', rate: '1.100000' },
      { currency: 'EUR', date: '2026-03-08', rate: '1.200000' },
    ];
    expect(rateOn(rates, 'USD', '2026-01-01', 'USD')).toBe('1');
    expect(rateOn(rates, 'EUR', '2026-03-07', 'USD')).toBe('1.100000');
    expect(rateOn(rates, 'EUR', '2026-03-08', 'USD')).toBe('1.200000');
    expect(rateOn(rates, 'EUR', '2025-01-01', 'USD')).toBeNull();
  });

  it('computes budgets with rollover and conversion', () => {
    const rates = [{ currency: 'EUR', date: '2026-01-01', rate: '1.100000' }];
    const rows = computeBudgets(view(), '2026-03', 'USD', rates);
    expect(rows.map((r) => r.categoryName)).toEqual(['Food', 'Fun']);
    const food = rows[0];
    // Feb: 3000 - 4000 = -1000 carried; March spent 1500 + 1100
    expect(food.carryIn).toBe(-1000);
    expect(food.spent).toBe(2600);
    expect(food.remaining).toBe(5000 - 1000 - 2600);
    expect(food.over).toBe(false);
    expect(rows[1].remaining).toBe(100);
  });

  it('falls back to the server value when a rate is missing', () => {
    const cache = {
      '2026-03': [
        { id: '2026-03:food', month: '2026-03', categoryId: 'food', limit: 5000, rollover: false, version: 1, spent: 9999, carryIn: 0, available: 5000, remaining: -4999, over: true },
      ],
    };
    const rows = computeBudgets(view(), '2026-03', 'USD', [], cache);
    expect(rows[0].spent).toBe(9999);
    expect(rows[0].remaining).toBe(5000 - 1000 - 9999);
  });
});
