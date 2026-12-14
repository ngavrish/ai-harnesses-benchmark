import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
});
afterAll(async () => {
  await ts.close();
});

const line = (account: string, debit: number, credit: number, extra: Record<string, unknown> = {}) => ({ account, debit, credit, ...extra });

describe('accounting fr', () => {
  it('books, chart, entries, reversal, reports, close, FEC', async () => {
    const h = await setupHousehold(ts, 'EUR');
    await ts.api('PUT', '/api/__test/clock', { now: '2026-06-15T12:00:00Z' });
    const ent = (await ts.api('POST', `${h.H}/entities`, { name: 'SAS', type: 'llc', taxId: '732829320' }, h.token)).body;
    const bad = (await ts.api('POST', `${h.H}/entities`, { name: 'Bad', type: 'llc', taxId: '123456789' }, h.token)).body;
    const ind = (await ts.api('POST', `${h.H}/entities`, { name: 'Me', type: 'individual' }, h.token)).body;
    const E = `${h.H}/entities/${ent.id}`;
    expect((await ts.api('GET', `${E}/books`, undefined, h.token)).status).toBe(404);
    expect((await ts.api('PUT', `${h.H}/entities/${bad.id}/books`, { framework: 'fr', currency: 'EUR' }, h.token)).body.error.code).toBe('SIREN_INVALID');
    expect((await ts.api('PUT', `${h.H}/entities/${ind.id}/books`, { framework: 'ru', currency: 'RUB' }, h.token)).status).toBe(400);
    expect((await ts.api('PUT', `${E}/books`, { framework: 'fr', currency: 'USD' }, h.token)).status).toBe(400);
    const bk = await ts.api('PUT', `${E}/books`, { framework: 'fr', currency: 'EUR' }, h.token);
    expect(bk.body).toEqual({ entityId: ent.id, framework: 'fr', currency: 'EUR', closedYears: [] });

    const chart = await ts.api('GET', `${E}/chart`, undefined, h.token);
    expect(chart.body[0]).toEqual({ code: '101', name: 'Capital', custom: false });
    const sub = await ts.api('POST', `${E}/chart`, { code: '5121', name: 'Banque A' }, h.token);
    expect(sub.status).toBe(201);
    expect(sub.body).toEqual({ code: '5121', name: 'Banque A', custom: true });
    expect((await ts.api('POST', `${E}/chart`, { code: '5121', name: 'X' }, h.token)).body.error.code).toBe('DUPLICATE');

    const e1 = await ts.api(
      'POST',
      `${E}/entries`,
      { date: '2026-02-01', journal: 'VE', label: 'Facture 1', pieceRef: 'F1', lines: [line('411', 120000, 0), line('706', 0, 100000), line('44571', 0, 20000)] },
      h.token,
    );
    expect(e1.status).toBe(201);
    expect(e1.body).toMatchObject({ entityId: ent.id, number: 1, validDate: '2026-06-15', reversalOf: null, journal: 'VE' });
    expect(e1.body.lines[0]).toEqual({ account: '411', debit: 120000, credit: 0, label: 'Facture 1', partnerId: null, currency: 'EUR', currencyAmount: 120000 });
    const unb = await ts.api('POST', `${E}/entries`, { date: '2026-02-01', journal: 'OD', label: 'x', pieceRef: 'x', lines: [line('411', 10, 0), line('706', 0, 7)] }, h.token);
    expect(unb.status).toBe(422);
    expect(unb.body.error).toMatchObject({ code: 'UNBALANCED', difference: 3 });
    expect((await ts.api('POST', `${E}/entries`, { date: '2026-02-01', journal: 'OD', label: 'x', pieceRef: 'x', lines: [line('512', 10, 0), line('706', 0, 10)] }, h.token)).status).toBe(400);
    const e2 = await ts.api('POST', `${E}/entries`, { date: '2026-01-10', journal: 'AC', label: 'Achat', pieceRef: 'A1', lines: [line('606', 30000, 0), line('5121', 0, 30000)] }, h.token);
    expect(e2.body.number).toBe(2);
    expect((await ts.api('PATCH', `${E}/entries/${e2.body.id}`, { label: 'y' }, h.token)).body.error.code).toBe('ENTRY_IMMUTABLE');
    expect((await ts.api('DELETE', `${E}/entries/${e2.body.id}`, undefined, h.token)).body.error.code).toBe('ENTRY_IMMUTABLE');
    expect((await ts.api('POST', `${E}/chart`, { code: '51211', name: 'Sub' }, h.token)).body.error.code).toBe('IN_USE');

    const list = await ts.api('GET', `${E}/entries?account=606`, undefined, h.token);
    expect(list.body.map((e: any) => e.number)).toEqual([2]);
    const all = await ts.api('GET', `${E}/entries`, undefined, h.token);
    expect(all.body.map((e: any) => e.number)).toEqual([2, 1]);

    const rv = await ts.api('POST', `${E}/entries/${e2.body.id}/reverse`, { date: '2026-03-01' }, h.token);
    expect(rv.status).toBe(201);
    expect(rv.body).toMatchObject({ label: 'Extourne 2', pieceRef: 'A1', journal: 'AC', reversalOf: e2.body.id, number: 3 });
    expect(rv.body.lines[0]).toMatchObject({ account: '606', debit: 0, credit: 30000 });
    expect((await ts.api('POST', `${E}/entries/${e2.body.id}/reverse`, { date: '2026-03-02' }, h.token)).body.error.code).toBe('ALREADY_REVERSED');

    const tb = await ts.api('GET', `${E}/trial-balance?from=2026-01-01&to=2026-12-31`, undefined, h.token);
    expect(tb.status).toBe(200);
    expect(tb.body.totals).toMatchObject({ debit: 180000, credit: 180000 });
    const is = await ts.api('GET', `${E}/income-statement?year=2026`, undefined, h.token);
    expect(is.body).toEqual({ year: 2026, revenue: 100000, expenses: 0, result: 100000 });
    const vat = await ts.api('GET', `${E}/vat?from=2026-01-01&to=2026-12-31`, undefined, h.token);
    expect(vat.body).toEqual({ collected: 20000, deductible: 0, net: 20000 });

    expect((await ts.api('GET', `${E}/fec?year=2026`, undefined, h.token)).body.error.code).toBe('YEAR_OPEN');
    const cy = await ts.api('POST', `${E}/close-year`, { year: 2026 }, h.token);
    expect(cy.status).toBe(200);
    expect(cy.body.year).toBe(2026);
    expect(cy.body.entries).toHaveLength(1);
    expect(cy.body.entries[0]).toMatchObject({ journal: 'CL', date: '2026-12-31', label: 'Clôture 2026', pieceRef: 'CL2026', number: 4 });
    expect((await ts.api('POST', `${E}/close-year`, { year: 2026 }, h.token)).body.error.code).toBe('YEAR_CLOSED');
    expect((await ts.api('GET', `${E}/books`, undefined, h.token)).body.closedYears).toEqual([2026]);
    expect((await ts.api('POST', `${E}/entries`, { date: '2026-05-01', journal: 'OD', label: 'x', pieceRef: 'x', lines: [line('411', 10, 0), line('706', 0, 10)] }, h.token)).body.error.code).toBe('YEAR_CLOSED');
    expect((await ts.api('PUT', `${E}/books`, { framework: 'ru', currency: 'RUB' }, h.token)).body.error.code).toBe('IN_USE');

    const fec = await fetch(`${ts.url}${E}/fec?year=2026`, { headers: { Authorization: `Bearer ${h.token}` } });
    expect(fec.status).toBe(200);
    expect(fec.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(fec.headers.get('content-disposition')).toBe('attachment; filename="732829320FEC20261231.txt"');
    const text = await fec.text();
    const rows = text.split('\r\n');
    expect(rows[0].split('|')).toHaveLength(18);
    expect(rows[1]).toBe('AC|Achats|2|20260110|606|Achats non stockés de matière et fournitures|||A1|20260110|Achat|300,00|0,00|||20260615||');
    expect(text.endsWith('\r\n')).toBe(true);
    await ts.api('DELETE', '/api/__test/clock');
  });
});

describe('accounting ru + consolidation', () => {
  it('ru close-year, FEC unsupported, consolidation', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const p = (await ts.api('POST', `${h.H}/entities`, { name: 'Parent', type: 'llc' }, h.token)).body;
    const s = (await ts.api('POST', `${h.H}/entities`, { name: 'Sub', type: 'llc' }, h.token)).body;
    const o = await ts.api('POST', `${h.H}/ownerships`, { ownerId: p.id, ownedId: s.id, percent: '60', from: '2020-01-01' }, h.token);
    expect(o.status).toBe(201);
    for (const e of [p, s]) expect((await ts.api('PUT', `${h.H}/entities/${e.id}/books`, { framework: 'ru', currency: 'RUB' }, h.token)).status).toBe(200);
    const P = `${h.H}/entities/${p.id}`;
    const S = `${h.H}/entities/${s.id}`;
    await ts.api('POST', `${S}/entries`, { date: '2026-01-05', journal: 'OD', label: 'Капитал', pieceRef: '1', lines: [line('51', 100000, 0), line('80', 0, 100000)] }, h.token);
    await ts.api('POST', `${S}/entries`, { date: '2026-02-05', journal: 'VE', label: 'Выручка', pieceRef: '2', lines: [line('62', 50000, 0), line('90.01', 0, 50000)] }, h.token);
    await ts.api('POST', `${P}/entries`, { date: '2026-02-05', journal: 'OD', label: 'Заём', pieceRef: '3', lines: [line('58', 1000, 0, { partnerId: s.id }), line('51', 0, 1000)] }, h.token);
    await ts.api('POST', `${S}/entries`, { date: '2026-02-05', journal: 'OD', label: 'Заём', pieceRef: '3', lines: [line('51', 1000, 0), line('66', 0, 1000, { partnerId: p.id })] }, h.token);
    expect((await ts.api('GET', `${S}/fec?year=2026`, undefined, h.token)).body.error.code).toBe('UNSUPPORTED');
    const is = await ts.api('GET', `${S}/income-statement?year=2026`, undefined, h.token);
    expect(is.body).toEqual({ year: 2026, revenue: 50000, expenses: 0, result: 50000 });
    const cy = await ts.api('POST', `${S}/close-year`, { year: 2026 }, h.token);
    expect(cy.body.entries.map((e: any) => e.label)).toEqual(['Закрытие 2026', 'Закрытие 2026']);
    expect((await ts.api('POST', `${S}/close-year`, { year: 2027 }, h.token)).status).toBe(200);
    expect((await ts.api('POST', `${P}/close-year`, { year: 2027 }, h.token)).body.error.code).toBe('PREVIOUS_YEAR_OPEN');

    const c = await ts.api('GET', `${h.H}/consolidation?parentId=${p.id}&year=2026`, undefined, h.token);
    expect(c.status).toBe(200);
    expect(c.body.perimeter).toEqual([
      { entityId: p.id, interest: '100.000000' },
      { entityId: s.id, interest: '60.000000' },
    ]);
    expect(c.body.intercompany).toEqual([]);
    expect(c.body.minorityInterests).toEqual([{ entityId: s.id, amount: 60000 }]);
    expect(c.body.totalMinority).toBe(60000);

    const fr = (await ts.api('POST', `${h.H}/entities`, { name: 'Other', type: 'llc' }, h.token)).body;
    await ts.api('POST', `${h.H}/ownerships`, { ownerId: p.id, ownedId: fr.id, percent: '51', from: '2020-01-01' }, h.token);
    const mm = await ts.api('GET', `${h.H}/consolidation?parentId=${p.id}&year=2026`, undefined, h.token);
    expect(mm.status).toBe(422);
    expect(mm.body.error).toMatchObject({ code: 'CONSOLIDATION_MISMATCH', entityId: fr.id });
  });
});
