import { describe, expect, it } from 'vitest';
import { applyChanges, applyQueue, diffFields, emptyState, list, makeOp } from './model';
import type { EntityMap } from './types';

const hh = { id: 'h', name: 'Home', baseCurrency: 'USD', role: 'owner' as const };

describe('model', () => {
  it('applies queued ops optimistically', () => {
    const server: EntityMap = {
      account: {
        a: { id: 'a', name: 'A', currency: 'USD', openingBalance: 0, version: 3 },
        b: { id: 'b', name: 'B', currency: 'USD', openingBalance: 0, version: 1 },
      },
      category: { c: { id: 'c', name: 'Food', kind: 'expense', version: 1 } },
      budget: { '2026-03:c': { id: '2026-03:c', categoryId: 'c', month: '2026-03', limit: 1, rollover: false, version: 1 } },
      transaction: {
        t: { id: 't', type: 'transfer', accountId: 'a', toAccountId: 'b', amount: 100, toAmount: 100, version: 1 },
      },
    };
    const view = applyQueue(server, [
      makeOp('account', 'create', 'n', { name: 'New', currency: 'USD', openingBalance: 5 }),
      makeOp('account', 'update', 'a', { name: 'A2' }, 3),
      makeOp('account', 'update', 'missing', { name: 'x' }, 1),
      makeOp('transaction', 'update', 't', { amount: 250 }, 1),
      makeOp('category', 'delete', 'c', undefined, 1),
    ]);
    expect(view.account.n).toMatchObject({ name: 'New', version: 1 });
    expect(view.account.a).toMatchObject({ name: 'A2', version: 4 });
    expect(view.account.missing).toBeUndefined();
    expect(view.transaction.t).toMatchObject({ amount: 250, toAmount: 250 });
    expect(view.category.c).toBeUndefined();
    expect(view.budget['2026-03:c']).toBeUndefined();
    // server state is untouched
    expect(server.account.a.name).toBe('A');
    expect(list(view, 'account')).toHaveLength(3);
    expect(list(view, 'nothing')).toEqual([]);
  });

  it('diffs fields', () => {
    expect(diffFields({ a: 1, b: [1], c: null }, { a: 1, b: [2], c: undefined, d: 'x' })).toEqual({ b: [2], d: 'x' });
  });

  it('applies pulled changes and assigns order', () => {
    const s = emptyState(hh);
    applyChanges(s, [
      { seq: 1, entity: 'account', id: 'a', deleted: false, data: { id: 'a', version: 1 } },
      { seq: 2, entity: 'account', id: 'b', deleted: false, data: { id: 'b', version: 1 } },
      { seq: 3, entity: 'access', id: 'u', deleted: false, data: { id: 'u' } },
      { seq: 4, entity: 'account', id: 'a', deleted: true, data: null },
    ]);
    expect(Object.keys(s.server.account)).toEqual(['b']);
    expect(s.order.b).toBe(2);
    expect(s.server.access).toBeUndefined();
  });
});
