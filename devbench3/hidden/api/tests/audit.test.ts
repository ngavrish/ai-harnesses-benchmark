// AUDIT.md: журнал аудита с хэш-цепочкой, состояние на момент seq, отмена изменений.
import { describe, it, expect } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { req, ok, err, hh, uuid, member, canon } from './h';

const cursor = async (c: any) => ok(await c('GET', '/changes?since=0')).cursor as number;
const auditAll = async (c: any) => { const out: any[] = []; for (let after = 0; ; ) { const r = ok(await c('GET', `/audit?after=${after}&limit=1000`)); out.push(...r.entries); if (!r.entries.length || out.length >= r.last) break; after = out.length; } return out; };

describe('audit log', () => {
  it('U01 entries for create/update/delete with before/after and a valid hash chain', async () => {
    const { u, c, acc } = await hh('USD', 'free');
    const a = await acc('Audited', 'USD', 100);
    ok(await c('PATCH', `/accounts/${a.id}`, { name: 'Audited2' }));
    expect((await c('DELETE', `/accounts/${a.id}`)).status).toBe(204);
    const es = (await auditAll(c)).filter((e: any) => e.entity === 'account');
    expect(es.map((e: any) => e.action)).toEqual(['create', 'update', 'delete']);
    expect(es.every((e: any) => e.actor === u.id && e.source === 'rest' && e.id === a.id)).toBe(true);
    expect(es[0].before).toBeNull(); expect(es[0].after).toMatchObject({ id: a.id, name: 'Audited', openingBalance: 100, version: 1 }); expect(es[0].after.balance).toBeUndefined();
    expect(es[1].before.name).toBe('Audited'); expect(es[1].after.name).toBe('Audited2'); expect(es[2].after).toBeNull();
    const all = await auditAll(c);
    let prev = '0'.repeat(64);
    all.forEach((e: any, i: number) => {
      expect(e.n).toBe(i + 1); expect(e.prevHash).toBe(prev); expect(Date.parse(e.at)).not.toBeNaN();
      const { hash, ...rest } = e; expect(createHash('sha256').update(prev + '\n' + canon(rest)).digest('hex')).toBe(hash); prev = hash;
    });
    expect(ok(await c('GET', '/audit/verify'))).toEqual({ ok: true, last: all.length });
  });
  it('U02 source of change is recorded; only owner can read audit', async () => {
    const o = await hh('USD', 'family'); const a = await o.acc('S'); const inc = await o.cat('In', 'income'); const ex = await o.cat('Out');
    ok(await o.c('POST', '/sync', { clientId: 'cl', ops: [{ opId: '1', entity: 'account', action: 'create', id: uuid(), data: { name: 'Synced', currency: 'USD' } }] }));
    ok(await o.c('POST', `/accounts/${a.id}/import`, { csv: 'date,amount,payee,note\n2026-01-02,-3.00,Imp,', incomeCategoryId: inc.id, expenseCategoryId: ex.id }));
    ok(await o.c('POST', '/recurring', { template: { type: 'expense', accountId: a.id, amount: 100, splits: [{ categoryId: ex.id, amount: 100 }] }, startDate: '2026-01-01', frequency: 'monthly' }), 201);
    ok(await o.c('POST', '/recurring/run', { until: '2026-01-15' }));
    const ed = await member(o, 'editor'); const vw = await member(o, 'viewer');
    const es = await auditAll(o.c);
    const src = (pred: (e: any) => boolean) => es.filter(pred).map((e: any) => e.source);
    expect(src(e => e.entity === 'account' && e.after?.name === 'Synced')).toEqual(['sync']);
    expect(src(e => e.entity === 'transaction' && e.after?.payee === 'Imp')).toEqual(['import']);
    expect(src(e => e.entity === 'transaction' && e.after?.recurringId)).toEqual(['recurring']);
    const mem = es.filter((e: any) => e.entity === 'member');
    expect(mem.map((e: any) => [e.id, e.action, e.source, e.after?.role])).toEqual([[ed.id, 'create', 'members', 'editor'], [vw.id, 'create', 'members', 'viewer']]);
    expect(es.some((e: any) => e.entity === 'subscription' && e.actor === 'system' && e.source === 'billing')).toBe(true);
    err(await req(ed.token, 'GET', o.H + '/audit'), 403, 'FORBIDDEN');
    err(await req(vw.token, 'GET', o.H + '/audit/verify'), 403, 'FORBIDDEN');
  });
  it('U03 audit paging', async () => {
    const { c, acc } = await hh('USD', 'free');
    for (let i = 0; i < 5; i++) await acc('P' + i);
    const p1 = ok(await c('GET', '/audit?after=0&limit=2')); const p2 = ok(await c('GET', '/audit?after=2&limit=2'));
    expect(p1.entries.map((e: any) => e.n)).toEqual([1, 2]); expect(p2.entries.map((e: any) => e.n)).toEqual([3, 4]); expect(p1.last).toBe(5);
    err(await c('GET', '/audit?limit=0'), 400, 'VALIDATION');
  });
});

describe('snapshot', () => {
  it('U04 snapshot at every seq equals the state observed at that moment', async () => {
    const { c, acc, cat, exp } = await hh('USD', 'free');
    const states: { seq: number; s: any }[] = [];
    const record = async () => states.push({ seq: await cursor(c), s: {
      accounts: ok(await c('GET', '/accounts')), categories: ok(await c('GET', '/categories')), transactions: ok(await c('GET', '/transactions')), recurring: ok(await c('GET', '/recurring')) } });
    await record();
    const a = await acc('Cash', 'USD', 1000); await record();
    const b = await acc('Card'); await record();
    const f = await cat('Food'); await record();
    const t1 = await exp(a.id, f.id, 300, '2026-02-01', { payee: 'One' }); await record();
    await exp(b.id, f.id, 50, '2026-02-03'); await record();
    ok(await c('PATCH', `/transactions/${t1.id}`, { amount: 400, splits: [{ categoryId: f.id, amount: 400 }], note: 'x' })); await record();
    ok(await c('PATCH', `/accounts/${a.id}`, { name: 'Cash2' })); await record();
    expect((await c('DELETE', `/transactions/${t1.id}`)).status).toBe(204); await record();
    const tr = ok(await c('POST', '/transactions', { type: 'transfer', accountId: b.id, toAccountId: a.id, amount: 70, date: '2026-02-04' }), 201); await record();
    void tr;
    for (const st of states) {
      const sn = ok(await c('GET', `/snapshot?seq=${st.seq}`));
      expect(sn.seq).toBe(st.seq);
      for (const k of ['accounts', 'categories', 'transactions', 'recurring']) expect(sn[k], `${k}@${st.seq}`).toEqual(st.s[k]);
    }
    const s0 = ok(await c('GET', '/snapshot?seq=0')); expect([s0.accounts, s0.transactions, s0.budgets]).toEqual([[], [], []]);
    err(await c('GET', `/snapshot?seq=${(await cursor(c)) + 1}`), 400, 'VALIDATION');
    err(await c('GET', '/snapshot?seq=-1'), 400, 'VALIDATION');
  });
});

describe('undo', () => {
  it('U05 undo create, update and delete', async () => {
    const { c, acc, cat, exp } = await hh('USD', 'free');
    const a = await acc('Cash'); const f = await cat('Food');
    const t = await exp(a.id, f.id, 500, '2026-03-01', { payee: 'P', note: 'n' });
    const sCreate = await cursor(c);
    ok(await c('PATCH', `/transactions/${t.id}`, { payee: 'P2', note: 'n2' })); const sUpd = await cursor(c);
    const u1 = ok(await c('POST', '/undo', { seq: sUpd }));
    expect(u1.reverted[0]).toMatchObject({ id: t.id, payee: 'P', note: 'n', version: 3 }); expect(u1.seq).toBe(sUpd + 1);
    err(await c('POST', '/undo', { seq: sUpd }), 409, 'ALREADY_UNDONE');
    expect((await c('DELETE', `/transactions/${t.id}`)).status).toBe(204); const sDel = await cursor(c);
    const u2 = ok(await c('POST', '/undo', { seq: sDel }));
    expect(u2.reverted[0]).toMatchObject({ id: t.id, payee: 'P', amount: 500 }); expect(u2.reverted[0].version).toBeGreaterThan(3);
    expect(ok(await c('GET', `/transactions/${t.id}`)).payee).toBe('P');
    const acc2 = await acc('Temp'); const sAcc = await cursor(c);
    const u3 = ok(await c('POST', '/undo', { seq: sAcc })); expect(u3.reverted).toEqual([null]);
    err(await c('GET', `/accounts/${acc2.id}`), 404, 'NOT_FOUND');
    const ch = ok(await c('GET', `/changes?since=${sAcc}`)).changes; expect(ch.map((x: any) => [x.id, x.deleted])).toEqual([[acc2.id, true]]);
    void sCreate;
    const es = (await auditAll(c)).filter((e: any) => e.source === 'undo'); expect(es.length).toBe(3);
  });
  it('U06 conflicts: later change of the same field, later delete; other fields are fine', async () => {
    const { c, acc, cat, exp } = await hh('USD', 'free');
    const a = await acc('Cash'); const f = await cat('Food');
    const t = await exp(a.id, f.id, 500, '2026-03-01', { payee: 'P', note: 'n' });
    ok(await c('PATCH', `/transactions/${t.id}`, { payee: 'A' })); const s1 = await cursor(c);
    ok(await c('PATCH', `/transactions/${t.id}`, { note: 'other' }));
    const okUndo = ok(await c('POST', '/undo', { seq: s1 })); expect(okUndo.reverted[0]).toMatchObject({ payee: 'P', note: 'other' });
    ok(await c('PATCH', `/transactions/${t.id}`, { payee: 'B' })); const s2 = await cursor(c);
    ok(await c('PATCH', `/transactions/${t.id}`, { payee: 'C', note: 'z' }));
    const r = await c('POST', '/undo', { seq: s2 }); err(r, 409, 'UNDO_CONFLICT'); expect(r.body.error.conflicts).toEqual(['payee']);
    expect(ok(await c('GET', `/transactions/${t.id}`)).payee).toBe('C');
    const sCreate = (ok(await c('GET', '/changes?since=0')).changes.find((x: any) => x.id === t.id)); void sCreate;
    const x = await acc('X'); const sx = await cursor(c); ok(await c('PATCH', `/accounts/${x.id}`, { openingBalance: 5 }));
    err(await c('POST', '/undo', { seq: sx }), 409, 'UNDO_CONFLICT');
    ok(await c('PATCH', `/accounts/${x.id}`, { name: 'X2' })); const sx2 = await cursor(c);
    expect((await c('DELETE', `/accounts/${x.id}`)).status).toBe(204);
    err(await c('POST', '/undo', { seq: sx2 }), 409, 'UNDO_CONFLICT');
  });
  it('U07 undo obeys rules (IN_USE, plan limits, roles) and undo of undo redoes', async () => {
    const o = await hh('USD', 'free'); const a = await o.acc('Cash'); const f = await o.cat('Food'); const sCat = await cursor(o.c);
    await o.exp(a.id, f.id, 1, '2026-01-01');
    err(await o.c('POST', '/undo', { seq: sCat }), 409, 'IN_USE');
    const vw = await member(o, 'viewer'); err(await req(vw.token, 'POST', o.H + '/undo', { seq: sCat }), 403, 'FORBIDDEN');
    err(await o.c('POST', '/undo', { seq: 0 }), 400, 'VALIDATION'); err(await o.c('POST', '/undo', { seq: 99999 }), 400, 'VALIDATION');
    for (const n of ['B', 'C', 'D']) await o.acc(n);
    const e5 = await o.acc('E'); expect((await o.c('DELETE', `/accounts/${e5.id}`)).status).toBe(204); const sDel = await cursor(o.c);
    await o.acc('F');                                                         // снова 5 счетов (лимит free)
    const r = await o.c('POST', '/undo', { seq: sDel }); err(r, 402, 'PLAN_LIMIT'); expect(r.body.error.limit).toBe('accounts');
    ok(await o.c('PATCH', `/accounts/${a.id}`, { name: 'Renamed' })); const sR = await cursor(o.c);
    const u1 = ok(await o.c('POST', '/undo', { seq: sR })); expect(u1.reverted[0].name).toBe('Cash');
    const u2 = ok(await o.c('POST', '/undo', { seq: u1.seq })); expect(u2.reverted[0].name).toBe('Renamed');
    const dup = await o.c('POST', '/accounts', { name: 'Zed', currency: 'USD' }); void dup;
  });
  it('U08 undo restores a deleted entity with the same id; name uniqueness checked', async () => {
    const { c, acc } = await hh('USD', 'free'); const a = await acc('Unique');
    expect((await c('DELETE', `/accounts/${a.id}`)).status).toBe(204); const s = await cursor(c);
    await acc('Unique');
    err(await c('POST', '/undo', { seq: s }), 409, 'DUPLICATE_NAME');
    const id = randomUUID(); ok(await c('POST', '/accounts', { id, name: 'Other', currency: 'USD' }), 201);
    expect((await c('DELETE', `/accounts/${id}`)).status).toBe(204); const s2 = await cursor(c);
    const u = ok(await c('POST', '/undo', { seq: s2 })); expect(u.reverted[0].id).toBe(id); expect(u.reverted[0].version).toBeGreaterThan(1);
  });
});
