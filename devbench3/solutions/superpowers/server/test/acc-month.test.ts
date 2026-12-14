/**
 * Account balances read the acc_month aggregate (maintained by recordChange). Cross-check against a brute-force sum
 * over GET H/transactions after creates, edits that move a transaction between accounts/months/kinds, transfers,
 * deletes, undo and import.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { grantPlan, setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => {
  await ts.close();
});

describe('acc_month aggregate', () => {
  it('balances (all time and asOf) equal the sum of transactions after every kind of change', async () => {
    const { token, H, hid, acc, cat } = await setupHousehold(ts);
    grantPlan(ts, hid);
    const a = await acc('A', 'USD', 1000);
    const b = await acc('B', 'USD', -50);
    const inc = await cat('In', 'income');
    const exp = await cat('Out');
    const api = (m: string, p: string, body?: unknown) => ts.api(m, `${H}${p}`, body, token);
    const post = async (t: Record<string, unknown>) => {
      const r = await api('POST', '/transactions', t);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body;
    };
    const ex = (date: string, accountId: string, amount: number) => ({ type: 'expense', date, accountId, amount, splits: [{ categoryId: exp.id, amount }] });
    const t1 = await post(ex('2026-01-05', a.id, 300));
    const t2 = await post({ type: 'income', date: '2026-01-20', accountId: a.id, amount: 2000, splits: [{ categoryId: inc.id, amount: 2000 }] });
    const t3 = await post({ type: 'transfer', date: '2026-02-10', accountId: a.id, toAccountId: b.id, amount: 500 });
    const t4 = await post(ex('2026-02-28', b.id, 70));
    await post(ex('2025-12-31', b.id, 11));

    const check = async () => {
      const txns = (await api('GET', '/transactions')).body as any[];
      for (const account of [a, b]) {
        for (const asOf of [null, '2025-12-31', '2026-01-04', '2026-01-05', '2026-01-31', '2026-02-10', '2026-02-27', '2026-03-15']) {
          let want = account.openingBalance;
          for (const t of txns) {
            if (asOf && t.date > asOf) continue;
            if (t.accountId === account.id) want += t.type === 'income' ? t.amount : -t.amount;
            if (t.toAccountId === account.id) want += t.toAmount ?? t.amount;
          }
          const got = await api('GET', `/accounts/${account.id}/balance${asOf ? `?asOf=${asOf}` : ''}`);
          expect(got.body.balance, `${account.name} asOf ${asOf}`).toBe(want);
        }
        const listed = ((await api('GET', '/accounts')).body as any[]).find((x) => x.id === account.id);
        const all = await api('GET', `/accounts/${account.id}/balance`);
        expect(listed.balance).toBe(all.body.balance);
      }
    };
    await check();
    // move between months, accounts and kinds; amounts change
    expect((await api('PATCH', `/transactions/${t1.id}`, { date: '2026-02-01', amount: 350, splits: [{ categoryId: exp.id, amount: 350 }] })).status).toBe(200);
    expect((await api('PATCH', `/transactions/${t4.id}`, { accountId: a.id })).status).toBe(200);
    expect((await api('PATCH', `/transactions/${t3.id}`, { toAccountId: a.id, accountId: b.id, date: '2026-01-02' })).status).toBe(200);
    await check();
    const del = await api('DELETE', `/transactions/${t2.id}`);
    expect(del.status).toBe(204);
    await check();
    const seqOfDelete = (await api('GET', `/changes?since=0`)).body.cursor;
    const u = await api('POST', '/undo', { seq: seqOfDelete });
    expect(u.status, JSON.stringify(u.body)).toBe(200);
    await check();
    const imp = await api('POST', `/accounts/${b.id}/import`, {
      csv: ['date,amount,payee,note', '2026-02-11,-1.50,x,', '2026-01-01,20.00,y,', '2026-03-01,-0.25,z,'].join('\n'),
      incomeCategoryId: inc.id,
      expenseCategoryId: exp.id,
    });
    expect(imp.body.imported).toBe(3);
    await check();
  });
});
