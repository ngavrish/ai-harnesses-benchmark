// Скрытые тесты протокола синхронизации (SPEC §8, SERVER.md «Синхронизация»).
import { describe, it, expect } from 'vitest';
import { req, user, hh, ok, uuid } from './h';

type Op = { opId: string; entity: string; action: string; id: string; baseVersion?: number; data?: Record<string, unknown> };
async function setup() {
  const x = await hh();
  const push = async (ops: Op[], clientId = 'c1', token = x.u.token) => ok(await req(token, 'POST', x.H + '/sync', { clientId, ops }));
  const pull = async (since = 0) => ok(await x.c('GET', `/changes?since=${since}`));
  return { ...x, push, pull };
}
let k = 0; const op = () => `op${++k}`;

describe('sync', () => {
  it('S01 pull full state, tombstones, one entry per entity, seq order', async () => {
    const { c, acc, cat, exp, pull } = await setup();
    const a = await acc('A'); const f = await cat('Food');
    const t = await exp(a.id, f.id, 100, '2026-01-01');
    ok(await c('PATCH', `/accounts/${a.id}`, { name: 'A2' }));
    expect((await c('DELETE', `/transactions/${t.id}`)).status).toBe(204);
    const p = await pull(0);
    expect(typeof p.cursor).toBe('number');
    const byId = Object.fromEntries(p.changes.map((ch: any) => [ch.id, ch]));
    expect(p.changes.length).toBe(3);
    expect(byId[a.id]).toMatchObject({ entity: 'account', deleted: false, data: { name: 'A2', version: 2 } });
    expect(byId[f.id]).toMatchObject({ entity: 'category', deleted: false });
    expect(byId[t.id]).toMatchObject({ entity: 'transaction', deleted: true, data: null });
    const seqs = p.changes.map((ch: any) => ch.seq);
    expect([...seqs].sort((x, y) => x - y)).toEqual(seqs);
    expect(new Set(seqs).size).toBe(3);
    expect(Math.max(...seqs)).toBeLessThanOrEqual(p.cursor);
    expect(byId[f.id].seq).toBeLessThan(byId[a.id].seq); // A переименован позже
    const p2 = await pull(p.cursor);
    expect(p2.changes).toEqual([]);
    expect(p2.cursor).toBe(p.cursor);
  });
  it('S02 create applied, idempotent replay', async () => {
    const { push, c } = await setup();
    const id = uuid(); const o = { opId: op(), entity: 'account', action: 'create', id, data: { name: 'Offline', currency: 'USD', openingBalance: 5 } };
    const r1 = await push([o]);
    expect(r1.results).toEqual([{ opId: o.opId, status: 'applied', entity: expect.objectContaining({ id, name: 'Offline', version: 1 }) }].map(x => expect.objectContaining(x)));
    const r2 = await push([o]);
    expect(r2.results[0]).toMatchObject({ opId: o.opId, status: 'applied', entity: { id, version: 1 } });
    expect(ok(await c('GET', '/accounts')).length).toBe(1);
    // тот же opId от другого клиента — это другая операция
    const r3 = await push([{ ...o, id: uuid(), data: { name: 'Other', currency: 'USD' } }], 'c2');
    expect(r3.results[0].status).toBe('applied');
    expect(ok(await c('GET', '/accounts')).length).toBe(2);
  });
  it('S03 update with current baseVersion', async () => {
    const { push, acc, cat, exp } = await setup();
    const a = await acc('A'); const f = await cat('Food'); const t = await exp(a.id, f.id, 100, '2026-01-01');
    const r = await push([{ opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { note: 'n', payee: 'p' } }]);
    expect(r.results[0]).toMatchObject({ status: 'applied', entity: { note: 'n', payee: 'p', version: 2 } });
  });
  it('S04 stale update, disjoint fields -> applied', async () => {
    const { push, c, acc, cat, exp } = await setup();
    const a = await acc('A'); const f = await cat('Food'); const t = await exp(a.id, f.id, 100, '2026-01-01');
    ok(await c('PATCH', `/transactions/${t.id}`, { payee: 'server' }));
    const r = await push([{ opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { note: 'client' } }]);
    expect(r.results[0].status).toBe('applied');
    expect(r.results[0].conflicts ?? []).toEqual([]);
    expect(r.results[0].entity).toMatchObject({ payee: 'server', note: 'client', version: 3 });
  });
  it('S05 stale update, overlapping field -> merged, server wins on that field', async () => {
    const { push, c, acc, cat, exp } = await setup();
    const a = await acc('A'); const f = await cat('Food'); const t = await exp(a.id, f.id, 100, '2026-01-01');
    ok(await c('PATCH', `/transactions/${t.id}`, { note: 'server', payee: 'srv' }));            // v2
    ok(await c('PATCH', `/transactions/${t.id}`, { date: '2026-01-02' }));                     // v3
    const r = await push([{ opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 2, data: { note: 'client', date: '2026-01-05', payee: 'cli' } }]);
    expect(r.results[0].status).toBe('merged');
    expect(r.results[0].conflicts).toEqual(['date']);
    expect(r.results[0].entity).toMatchObject({ note: 'client', payee: 'cli', date: '2026-01-02', version: 4 });
    expect(ok(await c('GET', `/transactions/${t.id}`))).toMatchObject({ note: 'client', date: '2026-01-02' });
  });
  it('S06 splits is one field; amount+splits conflict then validation', async () => {
    const { push, c, acc, cat, exp } = await setup();
    const a = await acc('A'); const f = await cat('Food'); const g = await cat('Gym'); const t = await exp(a.id, f.id, 100, '2026-01-01');
    ok(await c('PATCH', `/transactions/${t.id}`, { splits: [{ categoryId: g.id, amount: 100 }] })); // v2 меняет splits
    // клиент от v1 меняет сумму и сплиты: splits конфликтует -> остаются серверные (100), amount 300 -> невалидно
    const r = await push([{ opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { amount: 300, splits: [{ categoryId: f.id, amount: 300 }] } }]);
    expect(r.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    expect(ok(await c('GET', `/transactions/${t.id}`))).toMatchObject({ amount: 100, version: 2, splits: [{ categoryId: g.id, amount: 100 }] });
  });
  it('S07 write that does not change value is not a conflict; no-op does not bump version', async () => {
    const { push, c, acc, cat, exp } = await setup();
    const a = await acc('A'); const f = await cat('Food'); const t = await exp(a.id, f.id, 100, '2026-01-01', { note: 'same' });
    ok(await c('PATCH', `/transactions/${t.id}`, { note: 'same', payee: 'x' }));   // v2, note не изменился
    const r = await push([{ opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { note: 'client' } }]);
    expect(r.results[0]).toMatchObject({ status: 'applied', entity: { note: 'client', payee: 'x', version: 3 } });
    const r2 = await push([{ opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 3, data: { note: 'client' } }]);
    expect(r2.results[0]).toMatchObject({ status: 'applied', entity: { version: 3 } });
    const r3 = await push([{ opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { payee: 'mine' } }]);
    expect(r3.results[0]).toMatchObject({ status: 'merged', conflicts: ['payee'], entity: { payee: 'x', version: 3 } });
  });
  it('S08 update after delete -> NOT_FOUND; delete wins; delete idempotent', async () => {
    const { push, c, acc, cat, exp } = await setup();
    const a = await acc('A'); const f = await cat('Food'); const t = await exp(a.id, f.id, 100, '2026-01-01');
    ok(await c('PATCH', `/transactions/${t.id}`, { note: 'v2' }));
    const r = await push([
      { opId: op(), entity: 'transaction', action: 'delete', id: t.id, baseVersion: 1 },
      { opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { note: 'late' } },
      { opId: op(), entity: 'transaction', action: 'delete', id: t.id, baseVersion: 2 },
      { opId: op(), entity: 'transaction', action: 'delete', id: uuid(), baseVersion: 1 },
    ]);
    expect(r.results.map((x: any) => [x.status, x.code ?? null, x.entity])).toEqual([
      ['applied', null, null], ['rejected', 'NOT_FOUND', null], ['applied', null, null], ['applied', null, null]]);
  });
  it('S09 baseVersion ahead of server -> VALIDATION', async () => {
    const { push, acc } = await setup();
    const a = await acc('A');
    const r = await push([{ opId: op(), entity: 'account', action: 'update', id: a.id, baseVersion: 5, data: { name: 'B' } }]);
    expect(r.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
  });
  it('S10 ops are independent and ordered', async () => {
    const { push, c, cat } = await setup();
    const f = await cat('Food');
    const a1 = uuid(), t1 = uuid(), bad = uuid(), t2 = uuid();
    const r = await push([
      { opId: op(), entity: 'account', action: 'create', id: a1, data: { name: 'New', currency: 'USD' } },
      { opId: op(), entity: 'transaction', action: 'create', id: t1, data: { type: 'expense', accountId: a1, amount: 10, date: '2026-01-01', splits: [{ categoryId: f.id, amount: 10 }] } },
      { opId: op(), entity: 'transaction', action: 'create', id: bad, data: { type: 'expense', accountId: a1, amount: 10, date: '2026-01-01', splits: [{ categoryId: f.id, amount: 9 }] } },
      { opId: op(), entity: 'account', action: 'create', id: uuid(), data: { name: 'new', currency: 'USD' } },
      { opId: op(), entity: 'transaction', action: 'create', id: t2, data: { type: 'expense', accountId: uuid(), amount: 10, date: '2026-01-01', splits: [{ categoryId: f.id, amount: 10 }] } },
      { opId: op(), entity: 'account', action: 'delete', id: a1, baseVersion: 1 },
    ]);
    expect(r.results.map((x: any) => [x.status, x.code ?? null])).toEqual([
      ['applied', null], ['applied', null], ['rejected', 'VALIDATION'], ['rejected', 'DUPLICATE_NAME'], ['rejected', 'NOT_FOUND'], ['rejected', 'IN_USE']]);
    expect(ok(await c('GET', '/transactions')).map((t: any) => t.id)).toEqual([t1]);
  });
  it('S11 create with taken id', async () => {
    const { push, acc } = await setup();
    const a = await acc('A');
    const r = await push([{ opId: op(), entity: 'account', action: 'create', id: a.id, data: { name: 'Z', currency: 'USD' } }]);
    expect(r.results[0]).toMatchObject({ status: 'rejected', code: 'ID_TAKEN' });
  });
  it('S12 viewer ops forbidden', async () => {
    const { push, c, acc } = await setup();
    const v = await user();
    ok(await c('POST', '/members', { email: v.email, role: 'viewer' }), 201);
    const a = await acc('A');
    const r = await push([
      { opId: op(), entity: 'account', action: 'create', id: uuid(), data: { name: 'V', currency: 'USD' } },
      { opId: op(), entity: 'account', action: 'update', id: a.id, baseVersion: 1, data: { name: 'V2' } },
      { opId: op(), entity: 'account', action: 'delete', id: a.id, baseVersion: 1 }], 'cv', v.token);
    expect(r.results.map((x: any) => [x.status, x.code])).toEqual([['rejected', 'FORBIDDEN'], ['rejected', 'FORBIDDEN'], ['rejected', 'FORBIDDEN']]);
    expect(ok(await c('GET', '/accounts')).map((x: any) => x.name)).toEqual(['A']);
  });
  it('S13 outsider cannot sync or pull', async () => {
    const { H } = await setup();
    const o = await user();
    expect((await req(o.token, 'POST', H + '/sync', { clientId: 'x', ops: [] })).status).toBe(404);
    expect((await req(o.token, 'GET', H + '/changes?since=0')).status).toBe(404);
  });
  it('S14 sync and REST share versions and the change log', async () => {
    const { push, pull, c, acc } = await setup();
    const a = await acc('A');
    const p0 = await pull(0);
    await push([{ opId: op(), entity: 'account', action: 'update', id: a.id, baseVersion: 1, data: { name: 'B' } }]);
    expect(ok(await c('GET', `/accounts/${a.id}`))).toMatchObject({ name: 'B', version: 2 });
    const p1 = await pull(p0.cursor);
    expect(p1.changes).toEqual([expect.objectContaining({ entity: 'account', id: a.id, deleted: false, data: expect.objectContaining({ name: 'B', version: 2 }) })]);
    expect(p1.cursor).toBeGreaterThan(p0.cursor);
    const r = await c('PATCH', `/accounts/${a.id}`, { name: 'C', baseVersion: 1 });
    expect(r.status).toBe(409);
  });
  it('S15 budgets in sync and cascade tombstones', async () => {
    const { push, pull, c, cat } = await setup();
    const f = await cat('Food');
    const bid = `2026-03:${f.id}`;
    const r = await push([{ opId: op(), entity: 'budget', action: 'create', id: bid, data: { month: '2026-03', categoryId: f.id, limit: 500, rollover: true } }]);
    expect(r.results[0]).toMatchObject({ status: 'applied', entity: { id: bid, limit: 500, rollover: true, version: 1 } });
    expect(ok(await c('GET', '/budgets?month=2026-03'))[0]).toMatchObject({ id: bid, limit: 500 });
    const r2 = await push([{ opId: op(), entity: 'budget', action: 'update', id: bid, baseVersion: 1, data: { limit: 700 } }]);
    expect(r2.results[0].entity).toMatchObject({ limit: 700, version: 2 });
    const cur = (await pull(0)).cursor;
    expect((await c('DELETE', `/categories/${f.id}`)).status).toBe(204);
    const p = await pull(cur);
    const ids = Object.fromEntries(p.changes.map((ch: any) => [ch.id, ch.deleted]));
    expect(ids).toEqual({ [bid]: true, [f.id]: true });
  });
  it('S16 recurring run and import show up in change log', async () => {
    const { pull, c, acc, cat } = await setup();
    const a = await acc('A'); const f = await cat('Gym'); const i = await cat('Inc', 'income');
    const rr = ok(await c('POST', '/recurring', { template: { type: 'expense', accountId: a.id, amount: 1, splits: [{ categoryId: f.id, amount: 1 }] }, startDate: '2026-01-01', frequency: 'daily' }), 201);
    const cur = (await pull(0)).cursor;
    const run = ok(await c('POST', '/recurring/run', { until: '2026-01-02' }));
    ok(await c('POST', `/accounts/${a.id}/import`, { csv: 'date,amount,payee,note\n2026-02-01,5,x,\n', incomeCategoryId: i.id, expenseCategoryId: f.id }));
    const p = await pull(cur);
    const txs = p.changes.filter((ch: any) => ch.entity === 'transaction');
    expect(txs.length).toBe(3);
    expect(txs.filter((ch: any) => ch.data.recurringId === rr.id).map((ch: any) => ch.id).sort()).toEqual(run.created.map((t: any) => t.id).sort());
  });
  it('S17 recurring rule via sync', async () => {
    const { push, c, acc, cat } = await setup();
    const a = await acc('A'); const f = await cat('Gym'); const id = uuid();
    const r = await push([{ opId: op(), entity: 'recurring', action: 'create', id, data: { template: { type: 'expense', accountId: a.id, amount: 3, splits: [{ categoryId: f.id, amount: 3 }] }, startDate: '2026-01-01', frequency: 'weekly' } }]);
    expect(r.results[0]).toMatchObject({ status: 'applied', entity: { id, frequency: 'weekly', interval: 1, endDate: null } });
    expect(ok(await c('POST', '/recurring/run', { until: '2026-01-08' })).created.length).toBe(2);
    const d = await push([{ opId: op(), entity: 'recurring', action: 'delete', id, baseVersion: 1 }]);
    expect(d.results[0].status).toBe('applied');
    expect(ok(await c('GET', '/recurring'))).toEqual([]);
  });
  it('S18 two offline clients edit the same transaction', async () => {
    const { push, c, acc, cat, exp } = await setup();
    const a = await acc('A'); const f = await cat('Food'); const g = await cat('Gym'); const t = await exp(a.id, f.id, 100, '2026-01-01');
    const r1 = await push([{ opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { note: 'phone', amount: 200, splits: [{ categoryId: f.id, amount: 200 }] } }], 'phone');
    expect(r1.results[0]).toMatchObject({ status: 'applied', entity: { version: 2 } });
    const r2 = await push([{ opId: op(), entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { note: 'web', payee: 'Cafe', splits: [{ categoryId: g.id, amount: 100 }] } }], 'web');
    expect(r2.results[0].status).toBe('merged');
    expect([...r2.results[0].conflicts].sort()).toEqual(['note', 'splits']);
    expect(ok(await c('GET', `/transactions/${t.id}`))).toMatchObject({ note: 'phone', payee: 'Cafe', amount: 200, splits: [{ categoryId: f.id, amount: 200 }], version: 3 });
  });
  it('S19 batch limit', async () => {
    const { H, u } = await setup();
    const ops = Array.from({ length: 501 }, () => ({ opId: op(), entity: 'account', action: 'delete', id: uuid(), baseVersion: 1 }));
    const r = await req(u.token, 'POST', H + '/sync', { clientId: 'big', ops });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION');
  });
});
