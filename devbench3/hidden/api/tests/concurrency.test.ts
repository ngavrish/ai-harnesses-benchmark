// Скрытые тесты конкурентности (SPEC §9): линеаризуемость в пределах бюджета.
import { describe, it, expect } from 'vitest';
import { req, user, hh, ok, uuid } from './h';

const par = <T>(n: number, f: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
const codes = (rs: any[]) => rs.reduce((m: any, r) => { const k = r.status < 300 ? r.status : r.body?.error?.code; m[k] = (m[k] || 0) + 1; return m; }, {});

describe('concurrency', () => {
  it('X01 parallel PATCH with same baseVersion: exactly one wins', async () => {
    const x = await hh(); const a = await x.acc('A');
    const rs = await par(40, i => x.c('PATCH', `/accounts/${a.id}`, { name: `N${i}`, baseVersion: 1 }));
    expect(codes(rs)).toEqual({ 200: 1, VERSION_CONFLICT: 39 });
    const win = rs.find(r => r.status === 200)!.body;
    expect(ok(await x.c('GET', `/accounts/${a.id}`))).toMatchObject({ name: win.name, version: 2 });
  });
  it('X02 parallel create with same id / same name', async () => {
    const x = await hh(); const id = uuid();
    expect(codes(await par(30, i => x.c('POST', '/accounts', { id, name: `S${i}`, currency: 'USD' })))).toEqual({ 201: 1, ID_TAKEN: 29 });
    expect(codes(await par(30, () => x.c('POST', '/categories', { name: 'Same', kind: 'expense' })))).toEqual({ 201: 1, DUPLICATE_NAME: 29 });
    expect(ok(await x.c('GET', '/accounts')).length).toBe(1);
  });
  it('X03 the same sync batch pushed concurrently applies once', async () => {
    const x = await hh(); const c0 = ok(await x.c('GET', '/changes?since=0')).cursor; const ids = Array.from({ length: 30 }, () => uuid());
    const ops = ids.map((id, i) => ({ opId: `o-${id}`, entity: 'account', action: 'create', id, data: { name: `Z${i}`, currency: 'USD', openingBalance: 1 } }));
    const rs = await par(10, () => req(x.u.token, 'POST', x.H + '/sync', { clientId: 'dev1', ops }));
    for (const r of rs) { expect(r.status).toBe(200); expect(r.body.results.every((q: any) => q.status === 'applied')).toBe(true); }
    expect(ok(await x.c('GET', '/accounts')).length).toBe(30);
    const p = ok(await x.c('GET', '/changes?since=0')); expect(p.cursor).toBe(c0 + 30);
  });
  it('X04 no lost updates: field PATCHes merge, counter of versions exact', async () => {
    const x = await hh(); const a = await x.acc('A'); const f = await x.cat('F');
    const t = await x.exp(a.id, f.id, 100, '2026-01-01');
    const fields = Array.from({ length: 20 }, (_, i) => i);
    const rs = await par(20, i => i % 2 ? x.c('PATCH', `/transactions/${t.id}`, { note: `n${i}` }) : x.c('PATCH', `/transactions/${t.id}`, { payee: `p${i}` }));
    expect(rs.every(r => r.status === 200)).toBe(true);
    const fin = ok(await x.c('GET', `/transactions/${t.id}`));
    expect(fin.version).toBe(21);
    const vs = rs.map(r => r.body.version).sort((p, q) => p - q); expect(vs).toEqual(fields.map(i => i + 2));
    const last = rs.find(r => r.body.version === 21)!.body; expect(fin).toEqual(last);
  });
  it('X05 seq has no gaps under concurrent mixed writes', async () => {
    const x = await hh(); const c0 = ok(await x.c('GET', '/changes?since=0')).cursor;
    const a = await x.acc('Base');
    const rs = await par(60, i => i % 3 === 0 ? x.c('POST', '/accounts', { name: `M${i}`, currency: 'USD' })
      : i % 3 === 1 ? x.c('PATCH', `/accounts/${a.id}`, { openingBalance: i })
      : req(x.u.token, 'POST', x.H + '/sync', { clientId: `c${i}`, ops: [{ opId: uuid(), entity: 'category', action: 'create', id: uuid(), data: { name: `C${i}`, kind: 'expense' } }] }));
    expect(rs.every(r => r.status < 300)).toBe(true);
    const p = ok(await x.c('GET', '/changes?since=0'));
    expect(p.cursor).toBe(c0 + 1 + 60);
    const seqs = p.changes.map((q: any) => q.seq); expect(new Set(seqs).size).toBe(seqs.length);
    expect(ok(await x.c('GET', `/accounts/${a.id}`)).version).toBe(21);
  });
  it('X06 plan limits hold under races', async () => {
    const x = await hh('USD', 'free');
    expect(codes(await par(20, i => x.c('POST', '/accounts', { name: `L${i}`, currency: 'USD' })))).toEqual({ 201: 5, PLAN_LIMIT: 15 });
    const us = await par(6, () => user());
    expect(codes(await par(6, i => x.c('POST', '/members', { email: us[i].email, role: 'editor' })))).toEqual({ 201: 1, PLAN_LIMIT: 5 });
  });
  it('X07 balance consistent after parallel transactions and deletes', async () => {
    const x = await hh(); const a = await x.acc('A', 'USD', 1000); const f = await x.cat('F');
    const ts = await par(40, i => x.exp(a.id, f.id, i + 1, '2026-02-01'));
    await par(20, i => x.c('DELETE', `/transactions/${ts[i * 2].id}`));
    const kept = ts.filter((_, i) => i % 2).reduce((s, t: any) => s + t.amount, 0);
    expect(await x.bal(a.id)).toBe(1000 - kept);
    expect(codes(await par(10, () => x.c('DELETE', `/transactions/${ts[1].id}`)))).toEqual({ 204: 1, NOT_FOUND: 9 });
  });
});
