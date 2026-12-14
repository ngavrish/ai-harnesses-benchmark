import { applyChanges, buildLocal, diffFields, enqueueOp, Op, processResults } from './engine';

const op = (o: Partial<Op> & Pick<Op, 'action' | 'id'>): Op => ({ opId: Math.random().toString(36), entity: 'account', ...o });

describe('engine', () => {
  it('coalesces create+update into create', () => {
    let q: Op[] = [];
    q = enqueueOp(q, op({ action: 'create', id: 'a', data: { name: 'A', currency: 'USD' } }));
    q = enqueueOp(q, op({ action: 'update', id: 'a', baseVersion: 1, data: { name: 'B' } }));
    expect(q).toHaveLength(1);
    expect(q[0].action).toBe('create');
    expect(q[0].data).toEqual({ name: 'B', currency: 'USD' });
  });
  it('create+delete removes both', () => {
    let q: Op[] = [op({ action: 'create', id: 'x', data: {} })];
    q = enqueueOp(q, op({ action: 'create', id: 'a', data: {} }));
    q = enqueueOp(q, op({ action: 'update', id: 'a', data: { name: 'z' } }));
    q = enqueueOp(q, op({ action: 'delete', id: 'a' }));
    expect(q.map((o) => o.id)).toEqual(['x']);
  });
  it('update+update merges keeping first baseVersion; update+delete → delete', () => {
    let q: Op[] = [];
    q = enqueueOp(q, op({ action: 'update', id: 'a', baseVersion: 3, data: { name: 'x' } }));
    q = enqueueOp(q, op({ action: 'update', id: 'a', baseVersion: 4, data: { openingBalance: 5 } }));
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({ baseVersion: 3, data: { name: 'x', openingBalance: 5 } });
    q = enqueueOp(q, op({ action: 'delete', id: 'a', baseVersion: 4 }));
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({ action: 'delete', baseVersion: 3 });
  });
  it('does not coalesce into in-flight ops', () => {
    const c = op({ action: 'create', id: 'a', data: { name: 'A' } });
    const q = enqueueOp([c], op({ action: 'update', id: 'a', baseVersion: 1, data: { name: 'B' } }), new Set([c.opId]));
    expect(q).toHaveLength(2);
    const d = enqueueOp([c], op({ action: 'delete', id: 'a' }), new Set([c.opId]));
    expect(d).toHaveLength(2);
  });
  it('builds local state from server + queue', () => {
    const server = { account: { a: { id: 'a', name: 'A', version: 2 } }, category: { c: { id: 'c', name: 'C', version: 1 } }, budget: { 'm:c': { id: 'm:c', categoryId: 'c', version: 1 } } };
    const local = buildLocal(server, [
      op({ action: 'update', id: 'a', data: { name: 'A2' } }),
      op({ action: 'create', id: 'b', data: { name: 'B' } }),
      op({ action: 'update', id: 'missing', data: { name: 'q' } }),
      op({ action: 'create', id: 'a', data: { name: 'dup' } }),
      op({ action: 'delete', entity: 'category', id: 'c' }),
      op({ action: 'delete', id: 'nope' }),
    ]);
    expect(local.account.a).toMatchObject({ name: 'A2', version: 3 });
    expect(local.account.b).toMatchObject({ name: 'B', version: 1, openingBalance: 0 });
    expect(local.account.missing).toBeUndefined();
    expect(local.category.c).toBeUndefined();
    expect(local.budget['m:c']).toBeUndefined();
    expect(server.account.a.name).toBe('A');
  });
  it('applies changes', () => {
    const s = applyChanges({ account: { a: { id: 'a' } } }, [
      { seq: 1, entity: 'account', id: 'a', deleted: true, data: null },
      { seq: 2, entity: 'category', id: 'c', deleted: false, data: { id: 'c', name: 'C' } },
    ]);
    expect(s.account.a).toBeUndefined();
    expect(s.category.c.name).toBe('C');
  });
  it('processes results: removes ops, flags conflict and paywall', () => {
    const a = op({ action: 'create', id: 'a' });
    const b = op({ action: 'update', id: 'b' });
    const c = op({ action: 'create', id: 'c' });
    const d = op({ action: 'create', id: 'd' });
    const r = processResults([a, b, c, d], [a, b, c], [
      { opId: a.opId, status: 'rejected', code: 'PLAN_LIMIT' },
      { opId: b.opId, status: 'merged', conflicts: ['name'] },
      { opId: c.opId, status: 'applied' },
    ]);
    expect(r.queue).toEqual([d]);
    expect(r.paywall).toContain('accounts');
    expect(r.conflictText).toContain('merged');
    expect(r.conflictText).toContain('PLAN_LIMIT');
    const ok = processResults([a], [a], [{ opId: a.opId, status: 'applied' }]);
    expect(ok.conflictText).toBeNull();
    const pr = processResults([a], [a], [{ opId: a.opId, status: 'rejected', code: 'PLAN_REQUIRED', limit: 'recurring' }]);
    expect(pr.paywall).toContain('recurring');
  });
  it('diffs fields', () => {
    expect(diffFields({ a: 1, s: [{ x: 1 }] }, { a: 1, s: [{ x: 2 }], n: 'z' })).toEqual({ s: [{ x: 2 }], n: 'z' });
  });
});
