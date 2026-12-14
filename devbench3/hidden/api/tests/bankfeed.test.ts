// BANKFEED.md: связь со счётом в OpenLedger, загрузка с отказами агрегатора, сопоставление, pending→posted.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, fk, uniq, member, req } from './h';

const op = (id: string, bacc: string, amount: string, date: string, name: string, extra: Record<string, unknown> = {}) => ({ id, accountId: bacc, amount, date, name, pending: false, pendingId: null, ...extra });
async function linked(plan: 'free' | 'family' = 'family', currency = 'USD') {
  const H = await hh('USD', plan); const a = await H.acc('Checking', currency);
  const bacc = 'bacc_' + uniq();
  const t = await fk('POST', '/__ol/token', { accounts: [{ id: bacc, name: 'Bank checking', currency }, { id: bacc + 'x', name: 'Bank savings', currency }] });
  const l = ok(await H.c('POST', `/accounts/${a.id}/bank-link`, { publicToken: t.publicToken, bankAccountId: bacc }));
  const push = (events: any[]) => fk('POST', `/__ol/links/${t.linkId}/events`, { events });
  const sync = async () => ok(await H.c('POST', '/bank/sync', {}));
  const txs = async () => ok(await H.c('GET', `/transactions?accountId=${a.id}`));
  return { ...H, a, bacc, linkId: t.linkId, l, push, sync, txs };
}

describe('bank links', () => {
  it('N01 link validation, conflicts and plan limit', async () => {
    const H = await hh('USD', 'free'); const a = await H.acc('A'); const b = await H.acc('B'); const e = await H.acc('Euro', 'EUR');
    const t = await fk('POST', '/__ol/token', { accounts: [{ id: 'x1' + uniq(), name: 'c', currency: 'USD' }] }); const bid = t.accounts[0].id;
    const r = ok(await H.c('POST', `/accounts/${a.id}/bank-link`, { publicToken: t.publicToken, bankAccountId: bid }));
    expect(r).toMatchObject({ accountId: a.id, bankAccountId: bid, status: 'linked' }); expect(r.linkId).toBeTruthy();
    expect(ok(await H.c('GET', `/accounts/${a.id}/bank-link`))).toMatchObject({ accountId: a.id, status: 'linked', cursorSet: false, lastSyncAt: null });
    err(await H.c('POST', `/accounts/${a.id}/bank-link`, { publicToken: 'any', bankAccountId: bid }), 409, 'ALREADY_LINKED');
    { const r2 = await H.c('POST', `/accounts/${b.id}/bank-link`, { publicToken: t.publicToken, bankAccountId: bid });   // на free применимы оба отказа — порядок не задан
      expect([[409, 'ALREADY_LINKED'], [402, 'PLAN_LIMIT']]).toContainEqual([r2.status, r2.body?.error?.code]); }
    const t2 = await fk('POST', '/__ol/token', { accounts: [{ name: 'c', currency: 'USD' }] });
    const lim = await H.c('POST', `/accounts/${b.id}/bank-link`, { publicToken: t2.publicToken, bankAccountId: t2.accounts[0].id }); err(lim, 402, 'PLAN_LIMIT'); expect(lim.body.error.limit).toBe('bankLinks');
    expect((await H.c('DELETE', `/accounts/${a.id}/bank-link`)).status).toBe(204); err(await H.c('GET', `/accounts/${a.id}/bank-link`), 404, 'NOT_FOUND');
    const t3 = await fk('POST', '/__ol/token', { accounts: [{ name: 'c', currency: 'USD' }] });
    err(await H.c('POST', `/accounts/${e.id}/bank-link`, { publicToken: t3.publicToken, bankAccountId: t3.accounts[0].id }), 400, 'VALIDATION');
    err(await H.c('POST', `/accounts/${b.id}/bank-link`, { publicToken: 'pub_bogus', bankAccountId: 'nope' }), 400, 'BANK_ERROR');
    const vw = await member(H, 'viewer'); err(await req(vw.token, 'POST', `${H.H}/bank/sync`, {}), 403, 'FORBIDDEN');
  });
});

describe('bank sync', () => {
  it('N02 added operations become transactions in Uncategorized; re-sync is a no-op', async () => {
    const L = await linked();
    await L.push([{ kind: 'added', op: op('op1', L.bacc, '12.34', '2026-04-01', 'Coffee Shop') }, { kind: 'added', op: op('op2', L.bacc, '-2500.00', '2026-04-02', 'Payroll ACME') },
      { kind: 'added', op: op('op3', L.bacc + 'x', '99.00', '2026-04-02', 'other bank account') }]);
    const r = await L.sync(); expect(r.accounts).toEqual([{ accountId: L.a.id, added: 2, updated: 0, removed: 0, matched: 0 }]);
    const t = await L.txs(); const cats = ok(await L.c('GET', '/categories'));
    const unc = (k: string) => cats.find((c: any) => c.name === 'Uncategorized' && c.kind === k).id;
    expect(t.map((x: any) => [x.type, x.amount, x.date, x.payee, x.bankId, x.pending, x.splits])).toEqual([
      ['income', 250000, '2026-04-02', 'Payroll ACME', 'op2', false, [{ categoryId: unc('income'), amount: 250000 }]],
      ['expense', 1234, '2026-04-01', 'Coffee Shop', 'op1', false, [{ categoryId: unc('expense'), amount: 1234 }]]]);
    const cur = ok(await L.c('GET', '/changes?since=0')).cursor;
    expect((await L.sync()).accounts[0]).toMatchObject({ added: 0, updated: 0, removed: 0 });
    expect(ok(await L.c('GET', '/changes?since=0')).cursor).toBe(cur);
    const lk = ok(await L.c('GET', `/accounts/${L.a.id}/bank-link`)); expect(lk.cursorSet).toBe(true); expect(Date.parse(lk.lastSyncAt)).not.toBeNaN();
    const au = ok(await L.c('GET', '/audit?limit=1000')).entries.filter((e: any) => e.entity === 'transaction'); expect(au.every((e: any) => e.source === 'bank' && e.actor === 'system')).toBe(true);
  });
  it('N03 duplicates across pages and many pages', async () => {
    const L = await linked();
    const evs = Array.from({ length: 250 }, (_, i) => ({ kind: 'added', op: op('m' + i, L.bacc, `${1 + i}.00`, '2026-05-01', 'shop ' + i) }));
    evs.splice(120, 0, { ...evs[3] }); evs.splice(230, 0, { ...evs[200] });
    await L.push(evs);
    const r = await L.sync(); expect(r.accounts[0].added).toBe(250); expect((await L.txs()).length).toBe(250);
  });
  it('N04 pending then posted with pendingId updates the same transaction; removed pending deleted, removed posted tagged', async () => {
    const L = await linked();
    await L.push([{ kind: 'added', op: op('p1', L.bacc, '20.00', '2026-06-01', 'HOTEL PENDING', { pending: true }) }, { kind: 'added', op: op('p2', L.bacc, '5.00', '2026-06-01', 'tmp', { pending: true }) },
      { kind: 'added', op: op('k1', L.bacc, '7.00', '2026-06-01', 'kept') }]);
    await L.sync(); const t0 = await L.txs(); const hotel = t0.find((x: any) => x.bankId === 'p1'); expect(hotel.pending).toBe(true);
    await L.push([{ kind: 'removed', op: { id: 'p1' } }, { kind: 'added', op: op('s1', L.bacc, '23.50', '2026-06-03', 'Hotel Final', { pendingId: 'p1' }) },
      { kind: 'removed', op: { id: 'p2' } }, { kind: 'removed', op: { id: 'k1' } }]);
    const r = await L.sync(); expect(r.accounts[0]).toMatchObject({ added: 0, updated: 1, removed: 2 });
    const t = await L.txs();
    const h2 = t.find((x: any) => x.id === hotel.id); expect(h2).toMatchObject({ bankId: 's1', pending: false, amount: 2350, date: '2026-06-03', payee: 'Hotel Final', splits: [{ amount: 2350 }] });
    expect(t.some((x: any) => x.bankId === 'p2')).toBe(false); expect(t.find((x: any) => x.bankId === 'k1').tags).toEqual(['bank-removed']); expect(t.length).toBe(2);
  });
  it('N05 modified: user-edited fields are kept; unseen modified treated as added', async () => {
    const L = await linked();
    await L.push([{ kind: 'added', op: op('d1', L.bacc, '10.00', '2026-07-01', 'Raw Name') }]); await L.sync();
    const t = (await L.txs())[0]; ok(await L.c('PATCH', `/transactions/${t.id}`, { payee: 'My Name' }));
    await L.push([{ kind: 'modified', op: op('d1', L.bacc, '11.00', '2026-07-02', 'Raw Name 2') }, { kind: 'modified', op: op('d9', L.bacc, '3.00', '2026-07-05', 'late') }]);
    const r = await L.sync(); expect(r.accounts[0]).toMatchObject({ added: 1, updated: 1 });
    const x = ok(await L.c('GET', `/transactions/${t.id}`)); expect([x.payee, x.amount, x.date, x.splits[0].amount]).toEqual(['My Name', 1100, '2026-07-02', 1100]);
    expect((await L.txs()).find((q: any) => q.bankId === 'd9').amount).toBe(300);
  });
  it('N06 matching manual transactions within ±3 days (nearest, then earliest created)', async () => {
    const L = await linked(); const f = await L.cat('Food');
    const m1 = await L.exp(L.a.id, f.id, 4200, '2026-08-01', { payee: 'manual far' }); const m2 = await L.exp(L.a.id, f.id, 4200, '2026-08-05', { payee: 'manual near' });
    const m3 = await L.exp(L.a.id, f.id, 4200, '2026-08-05', { payee: 'manual near later' }); const m4 = await L.exp(L.a.id, f.id, 999, '2026-08-05', { payee: 'other amount' });
    await L.push([{ kind: 'added', op: op('b1', L.bacc, '42.00', '2026-08-04', 'BANK 42') }, { kind: 'added', op: op('b2', L.bacc, '42.00', '2026-08-04', 'BANK 42 again') },
      { kind: 'added', op: op('b3', L.bacc, '42.00', '2026-08-30', 'BANK 42 far') }]);
    const r = await L.sync(); expect(r.accounts[0]).toMatchObject({ matched: 2, added: 1 });
    const get = async (id: string) => ok(await L.c('GET', `/transactions/${id}`));
    expect((await get(m2.id)).bankId).toBe('b1'); expect((await get(m3.id)).bankId).toBe('b2'); expect((await get(m1.id)).bankId).toBeNull(); expect((await get(m4.id)).bankId).toBeNull();
    expect((await get(m2.id)).payee).toBe('manual near');
  });
  it('N07 aggregator faults: 429 Retry-After, 5xx, dropped connections, cursor reset — no duplicates, no losses', async () => {
    const L = await linked();
    await L.push(Array.from({ length: 150 }, (_, i) => ({ kind: 'added', op: op('f' + i, L.bacc, '1.00', '2026-09-01', 'f' + i) })));
    await fk('POST', '/__ol/fault', { path: `/v1/links/${L.linkId}`, mode: '429', retryAfter: 1, times: 1 });
    await fk('POST', '/__ol/fault', { path: `/v1/links/${L.linkId}`, mode: '500', times: 2 });
    await fk('POST', '/__ol/fault', { path: `/v1/links/${L.linkId}`, mode: 'drop', times: 1 });
    const t0 = Date.now(); const r = await L.sync(); expect(Date.now() - t0).toBeGreaterThanOrEqual(900);
    expect(r.accounts[0].added).toBe(150);
    await L.push([{ kind: 'added', op: op('g1', L.bacc, '2.00', '2026-09-02', 'g1') }]);
    await fk('POST', `/__ol/links/${L.linkId}/reset`, {});                         // старый курсор больше не действует → чтение с начала
    const r2 = await L.sync(); expect(r2.accounts[0].added).toBe(1);
    expect((await L.txs()).length).toBe(151);
    await fk('POST', '/__ol/fault', { path: `/v1/links/${L.linkId}`, mode: '500', times: 50 });
    err(await L.c('POST', '/bank/sync', {}), 502, 'BANK_ERROR');
  });
  it('N08 rules apply to bank transactions', async () => {
    const L = await linked(); const groc = await L.cat('Groceries');
    ok(await L.c('POST', '/rules', { name: 'groc', priority: 0, conditions: [{ field: 'payee', op: 'regex', value: '^(lidl|aldi)( |$)' }], actions: [{ type: 'setCategory', categoryId: groc.id }, { type: 'addTag', tag: 'bank' }] }), 201);
    await L.push([{ kind: 'added', op: op('r1', L.bacc, '15.00', '2026-10-01', 'LIDL 123 Berlin') }, { kind: 'added', op: op('r2', L.bacc, '15.00', '2026-10-01', 'Lidlx') }]);
    await L.sync(); const t = await L.txs();
    expect(t.find((x: any) => x.bankId === 'r1')).toMatchObject({ splits: [{ categoryId: groc.id }], tags: ['bank'] });
    expect(t.find((x: any) => x.bankId === 'r2').tags).toEqual([]);
  });
  it('N09 concurrent bank syncs do not duplicate', async () => {
    const L = await linked();
    await L.push(Array.from({ length: 120 }, (_, i) => ({ kind: 'added', op: op('c' + i, L.bacc, '1.00', '2026-11-01', 'c' + i) })));
    const rs = await Promise.all([1, 2, 3].map(() => L.c('POST', '/bank/sync', {})));
    for (const r of rs) { expect([200, 409]).toContain(r.status); if (r.status === 409) expect(r.body.error.code).toBe('BUSY'); }
    expect((await L.txs()).length).toBe(120);
    await L.sync(); expect((await L.txs()).length).toBe(120);
  });
  it('N10 bank fields are server-only', async () => {
    const L = await linked(); const f = await L.cat('F');
    const t = ok(await L.c('POST', '/transactions', { type: 'expense', accountId: L.a.id, amount: 1, date: '2026-01-01', splits: [{ categoryId: f.id, amount: 1 }], bankId: 'fake', pending: true }), 201);
    expect([t.bankId, t.pending]).toEqual([null, false]);
    const p = ok(await L.c('PATCH', `/transactions/${t.id}`, { bankId: 'x', pending: true })); expect([p.bankId, p.pending, p.version]).toEqual([null, false, 1]);
  });
});
