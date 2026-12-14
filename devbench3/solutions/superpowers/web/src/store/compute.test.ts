import { accountBalance, budgetsForMonth, rateOn, sortTransactions } from './compute';

describe('compute', () => {
  const acc = { id: 'a', openingBalance: 1000, currency: 'USD' };
  const txs = [
    { id: '1', type: 'income', accountId: 'a', amount: 500, date: '2026-01-01' },
    { id: '2', type: 'expense', accountId: 'a', amount: 200, date: '2026-01-02' },
    { id: '3', type: 'transfer', accountId: 'a', toAccountId: 'b', amount: 100, toAmount: 90, date: '2026-01-03' },
    { id: '4', type: 'transfer', accountId: 'b', toAccountId: 'a', amount: 50, toAmount: 50, date: '2026-02-03' },
    { id: '5', type: 'expense', accountId: 'b', amount: 7, date: '2026-02-03' },
  ];
  it('balance', () => {
    expect(accountBalance(acc, txs)).toBe(1000 + 500 - 200 - 100 + 50);
    expect(accountBalance(acc, txs, '2026-01-31')).toBe(1200);
    expect(accountBalance({ id: 'b', openingBalance: 0 }, txs)).toBe(90 - 50 - 7);
  });
  it('rateOn picks greatest date ≤ D', () => {
    const rates = [
      { currency: 'EUR', date: '2026-01-01', rate: '1.100000' },
      { currency: 'EUR', date: '2026-02-01', rate: '1.200000' },
    ];
    expect(rateOn(rates, 'EUR', '2026-01-15', 'USD')).toBe('1.100000');
    expect(rateOn(rates, 'EUR', '2026-03-01', 'USD')).toBe('1.200000');
    expect(rateOn(rates, 'EUR', '2025-12-31', 'USD')).toBeNull();
    expect(rateOn(rates, 'USD', '2025-12-31', 'USD')).toBe('1');
  });
  it('budgets with conversion and rollover', () => {
    const entities = {
      account: { a: { id: 'a', currency: 'USD' }, e: { id: 'e', currency: 'EUR' } },
      category: { f: { id: 'f', name: 'food', kind: 'expense' }, g: { id: 'g', name: 'Gas', kind: 'expense' } },
      budget: {
        '2026-01:f': { id: '2026-01:f', month: '2026-01', categoryId: 'f', limit: 1000, rollover: true },
        '2026-02:f': { id: '2026-02:f', month: '2026-02', categoryId: 'f', limit: 1000, rollover: false },
        '2026-02:g': { id: '2026-02:g', month: '2026-02', categoryId: 'g', limit: 100, rollover: false },
        '2026-02:x': { id: '2026-02:x', month: '2026-02', categoryId: 'x', limit: 100, rollover: false },
      },
      transaction: {
        t1: { id: 't1', type: 'expense', accountId: 'a', amount: 1500, date: '2026-01-10', splits: [{ categoryId: 'f', amount: 1500 }] },
        t2: { id: 't2', type: 'expense', accountId: 'e', amount: 100, date: '2026-02-10', splits: [{ categoryId: 'f', amount: 60 }, { categoryId: 'g', amount: 40 }] },
        t3: { id: 't3', type: 'income', accountId: 'a', amount: 100, date: '2026-02-10', splits: [{ categoryId: 'f', amount: 100 }] },
      },
    };
    const rows = budgetsForMonth(entities, '2026-02', [{ currency: 'EUR', date: '2026-01-01', rate: '2.000000' }], 'USD');
    expect(rows.map((r) => r.categoryName)).toEqual(['food', 'Gas']);
    expect(rows[0]).toMatchObject({ spent: 120, carryIn: -500, available: 500, remaining: 380, over: false });
    expect(rows[1]).toMatchObject({ spent: 80, remaining: 20 });
    const noRate = budgetsForMonth(entities, '2026-02', [], 'USD');
    expect(noRate[0].missingRate).toBe(true);
  });
  it('sorts transactions', () => {
    const list = [
      { id: 'x', date: '2026-01-01' },
      { id: 'y', date: '2026-01-02' },
      { id: 'z', date: '2026-01-01' },
    ];
    expect(sortTransactions(list, { x: 1, y: 2, z: 3 }).map((t) => t.id)).toEqual(['y', 'z', 'x']);
  });
});
