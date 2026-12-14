import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
});
afterAll(async () => {
  await ts.close();
});

const strip = (v: any): any => JSON.parse(JSON.stringify(v), (k, x) => (k === 'id' || k === 'version' || k.endsWith('Id') || k === 'reversalOf' || k === 'createdBy' || k === 'submittedBy' ? undefined : x));

describe('backup sections: vendors, bills, events, books, entries', () => {
  it('round-trips', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const food = await h.cat('Food');
    const acc = await h.acc('Main');
    const ent = (await ts.api('POST', `${h.H}/entities`, { name: 'SAS', type: 'llc', taxId: '732829320' }, h.token)).body;
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'V', country: 'FR', defaultCategoryId: food.id }, h.token)).body;
    const b = (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, entityId: ent.id, number: '1', issueDate: '2026-01-01', dueDate: '2026-01-02', amount: 100 }, h.token)).body;
    await ts.api('POST', `${h.H}/bills/${b.id}/submit`, {}, h.token);
    await ts.api('POST', `${h.H}/bills/${b.id}/pay`, { date: '2026-01-03' }, h.token);
    const ev = (await ts.api('POST', `${h.H}/events`, { title: 'T', kind: 'task', start: '2026-01-01T10:00', timezone: 'UTC', entityId: ent.id, recurrence: { freq: 'monthly', count: 3 } }, h.token)).body;
    await ts.api('POST', `${h.H}/events/${ev.id}/complete`, { occurrence: 1 }, h.token);
    const E = `${h.H}/entities/${ent.id}`;
    await ts.api('PUT', `${E}/books`, { framework: 'fr', currency: 'EUR' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '5121', name: 'Banque A' }, h.token);
    const e1 = (await ts.api('POST', `${E}/entries`, { date: '2026-02-01', journal: 'BQ', label: 'x', pieceRef: 'p', lines: [{ account: '5121', debit: 5, credit: 0 }, { account: '706', debit: 0, credit: 5 }] }, h.token)).body;
    await ts.api('POST', `${E}/entries/${e1.id}/reverse`, { date: '2026-02-02' }, h.token);

    const bk = await ts.api('GET', `${h.H}/backup`, undefined, h.token);
    expect(bk.status).toBe(200);
    for (const k of ['vendors', 'bills', 'events', 'books', 'entries']) expect(bk.body[k]?.length).toBeGreaterThan(0);
    expect(bk.body.documents).toBeUndefined();
    const rs = await ts.api('POST', '/api/households/restore', bk.body, h.token);
    expect(rs.status).toBe(201);
    const bk2 = await ts.api('GET', `/api/households/${rs.body.id}/backup`, undefined, h.token);
    for (const k of ['vendors', 'bills', 'events', 'books', 'entries']) expect(strip(bk2.body[k])).toEqual(strip(bk.body[k]));
    const ents2 = await ts.api('GET', `/api/households/${rs.body.id}/entities`, undefined, h.token);
    const nb = bk2.body.bills[0];
    expect(nb.entityId).toBe(ents2.body[0].id);
    expect(nb.status).toBe('paid');
    expect(bk2.body.entries[1].reversalOf).toBe(bk2.body.entries[0].id);
  });
});
