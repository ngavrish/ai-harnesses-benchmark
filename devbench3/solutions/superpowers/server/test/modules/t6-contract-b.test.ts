import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';
import { setFamilyPlan } from './_plan.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1', RATE_LIMIT: '100000' });
});
afterAll(async () => {
  await ts.close();
});

type HH = Awaited<ReturnType<typeof setupHousehold>>;
async function member(h: HH, role: 'editor' | 'viewer') {
  setFamilyPlan(ts, h.hid);
  const u = await ts.register();
  const r = await ts.api('POST', `${h.H}/members`, { email: u.user.email, role }, h.token);
  expect(r.status).toBe(201);
  return u;
}
const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64');
const L = (account: string, debit: number, credit: number, extra: Record<string, unknown> = {}) => ({ account, debit, credit, ...extra });

describe('DOCUMENTS.md', () => {
  it('create/validate/version/etag/list/legal hold', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-03-01T10:00:00Z' });
    const h = await setupHousehold(ts);
    const ed = await member(h, 'editor');
    const vw = await member(h, 'viewer');
    const D = `${h.H}/documents`;
    const mk = (b: Record<string, unknown>, tok = h.token) => ts.api('POST', D, { name: 'a.txt', mime: 'text/plain', content: b64('hello'), ...b }, tok);
    const d = await mk({});
    expect(d.status).toBe(201);
    expect(d.body).toEqual({
      id: d.body.id, name: 'a.txt', folder: '/', entityId: null, mime: 'text/plain', size: 5,
      sha256: crypto.createHash('sha256').update('hello').digest('hex'), version: 1, legalHold: false,
      createdBy: h.user.id, createdAt: expect.stringMatching(/^2026-03-01T10:00:0\d\.\d{3}Z$/), updatedAt: d.body.createdAt,
    });
    expect((await mk({ name: 'A.TXT' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await mk({ name: 'b', content: 'aGVsbG8' })).status).toBe(400); // no padding
    expect((await mk({ name: 'b', content: '' })).status).toBe(400);
    expect((await mk({ name: 'b', content: 'aGV$bG8=' })).status).toBe(400);
    expect((await mk({ name: 'b/c' })).status).toBe(400);
    expect((await mk({ name: 'b', folder: '/a/' })).status).toBe(400);
    expect((await mk({ name: 'b', folder: 'a' })).status).toBe(400);
    expect((await mk({ name: 'b', mime: 'Text/Plain' })).status).toBe(400);
    expect((await mk({ name: 'b' }, vw.token)).status).toBe(403);
    expect((await mk({ name: 'big', content: Buffer.alloc(5242881).toString('base64') })).body.error.code).toBe('TOO_LARGE');
    expect((await mk({ name: 'big', content: Buffer.alloc(5242881).toString('base64') })).status).toBe(413);

    await ts.api('PUT', '/api/__test/clock', { now: '2026-03-02T10:00:00Z' });
    const same = await ts.api('PUT', `${D}/${d.body.id}/content`, { content: b64('hello') }, ed.token);
    expect(same.body).toMatchObject({ version: 1, updatedAt: d.body.updatedAt });
    const v2 = await ts.api('PUT', `${D}/${d.body.id}/content`, { content: b64('world!'), mime: 'text/markdown' }, ed.token);
    expect(v2.body).toMatchObject({ version: 2, size: 6, mime: 'text/markdown', createdAt: d.body.createdAt });
    expect(v2.body.updatedAt.startsWith('2026-03-02T10:00:0')).toBe(true);
    const vers = await ts.api('GET', `${D}/${d.body.id}/versions`, undefined, vw.token);
    expect(vers.body).toEqual([
      { version: 1, size: 5, sha256: d.body.sha256, mime: 'text/plain', createdBy: h.user.id, createdAt: d.body.createdAt },
      { version: 2, size: 6, sha256: v2.body.sha256, mime: 'text/markdown', createdBy: ed.user.id, createdAt: v2.body.updatedAt },
    ]);
    const c1 = await fetch(`${ts.url}${D}/${d.body.id}/content?version=1`, { headers: { Authorization: `Bearer ${vw.token}` } });
    expect(c1.status).toBe(200);
    expect(c1.headers.get('content-type')).toBe('text/plain');
    expect(c1.headers.get('etag')).toBe(`"${d.body.sha256}"`);
    expect(await c1.text()).toBe('hello');
    const c2 = await fetch(`${ts.url}${D}/${d.body.id}/content`, { headers: { Authorization: `Bearer ${vw.token}` } });
    expect(await c2.text()).toBe('world!');
    const c3 = await fetch(`${ts.url}${D}/${d.body.id}/content`, { headers: { Authorization: `Bearer ${vw.token}`, 'If-None-Match': `"${v2.body.sha256}"` } });
    expect(c3.status).toBe(304);
    expect((await ts.api('GET', `${D}/${d.body.id}/content?version=3`, undefined, h.token)).status).toBe(404);

    // listing
    await mk({ name: 'z', folder: '/a' });
    await mk({ name: 'Y', folder: '/a' });
    await mk({ name: 'x', folder: '/a/b' });
    await mk({ name: 'w', folder: '/ab' });
    const names = async (q: string) => (await ts.api('GET', `${D}${q}`, undefined, h.token)).body.map((x: any) => `${x.folder}|${x.name}`);
    expect(await names('?folder=/a')).toEqual(['/a|Y', '/a|z']);
    expect(await names('?folder=/a&recursive=true')).toEqual(['/a|Y', '/a|z', '/a/b|x']);
    expect(await names('')).toEqual(['/|a.txt', '/a|Y', '/a|z', '/a/b|x', '/ab|w']);

    // legal hold
    expect((await ts.api('PATCH', `${D}/${d.body.id}`, { legalHold: true }, ed.token)).status).toBe(403);
    const lh = await ts.api('PATCH', `${D}/${d.body.id}`, { legalHold: true }, h.token);
    expect(lh.body.legalHold).toBe(true);
    const del = await ts.api('DELETE', `${D}/${d.body.id}`, undefined, h.token);
    expect([del.status, del.body.error.code]).toEqual([409, 'LEGAL_HOLD']);
    await ts.api('PATCH', `${D}/${d.body.id}`, { legalHold: false }, h.token);
    expect((await ts.api('DELETE', `${D}/${d.body.id}`, undefined, ed.token)).status).toBe(204);
    expect((await ts.api('GET', `${D}/${d.body.id}`, undefined, h.token)).status).toBe(404);
    // rename conflict
    const y = (await ts.api('GET', `${D}?folder=/a`, undefined, h.token)).body[0];
    expect((await ts.api('PATCH', `${D}/${y.id}`, { name: 'Z' }, h.token)).body.error.code).toBe('DUPLICATE_NAME');
  });

  it('quota counts all versions; delete frees', async () => {
    const h = await setupHousehold(ts);
    const D = `${h.H}/documents`;
    const MAX = 5242880;
    const d = await ts.api('POST', D, { name: 'big', mime: 'application/octet-stream', content: Buffer.alloc(MAX, 0).toString('base64') }, h.token);
    expect(d.status).toBe(201);
    for (let i = 1; i < 10; i++) {
      const r = await ts.api('PUT', `${D}/${d.body.id}/content`, { content: Buffer.alloc(MAX, i).toString('base64') }, h.token);
      expect(r.status).toBe(200);
    }
    const over = await ts.api('POST', D, { name: 'one', mime: 'text/plain', content: b64('x') }, h.token);
    expect([over.status, over.body.error.code]).toEqual([413, 'QUOTA_EXCEEDED']);
    const over2 = await ts.api('PUT', `${D}/${d.body.id}/content`, { content: b64('x') }, h.token);
    expect(over2.body.error.code).toBe('QUOTA_EXCEEDED');
    expect((await ts.api('GET', `${D}/${d.body.id}`, undefined, h.token)).body.version).toBe(10);
    expect((await ts.api('DELETE', `${D}/${d.body.id}`, undefined, h.token)).status).toBe(204);
    expect((await ts.api('POST', D, { name: 'one', mime: 'text/plain', content: b64('x') }, h.token)).status).toBe(201);
  }, 60000);
});

function _luhnSiren(prefix8: string): string {
  for (let d = 0; d <= 9; d++) {
    const s = prefix8 + d;
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      let x = +s[8 - i];
      if (i % 2 === 1) {
        x *= 2;
        if (x > 9) x -= 9;
      }
      sum += x;
    }
    if (sum % 10 === 0) return s;
  }
  throw new Error('no');
}

describe('ACCOUNTING.md', () => {
  it('fr: trial balance, income statement, close-year, FEC exact text', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2027-01-05T10:00:00Z' });
    const h = await setupHousehold(ts, 'EUR');
    const ent = (await ts.api('POST', `${h.H}/entities`, { name: 'SAS', type: 'llc', taxId: '732829320' }, h.token)).body;
    const partner = (await ts.api('POST', `${h.H}/entities`, { name: 'Partner SA', type: 'llc' }, h.token)).body;
    const E = `${h.H}/entities/${ent.id}`;
    expect((await ts.api('PUT', `${E}/books`, { framework: 'fr', currency: 'EUR' }, h.token)).status).toBe(200);
    expect((await ts.api('GET', `${E}/fec?year=2026`, undefined, h.token)).body.error.code).toBe('YEAR_OPEN');
    const e1 = await ts.api('POST', `${E}/entries`, {
      date: '2026-02-01', journal: 'VE', label: 'Facture 1', pieceRef: 'F1',
      lines: [L('411', 120050, 0, { partnerId: partner.id }), L('706', 0, 100050, { label: 'Presta' }), L('44571', 0, 20000)],
    }, h.token);
    expect(e1.status).toBe(201);
    const e2 = await ts.api('POST', `${E}/entries`, { date: '2026-01-10', journal: 'AC', label: 'Achat', pieceRef: 'A1', lines: [L('606', 30000, 0), L('512', 0, 30000)] }, h.token);
    expect(e2.body.number).toBe(2);
    expect((await ts.api('POST', `${E}/entries`, { date: '2026-01-10', journal: 'CL', label: 'x', pieceRef: 'x', lines: [L('606', 1, 0), L('512', 0, 1)] }, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${E}/entries`, { date: '2026-01-10', journal: 'OD', label: 'x', pieceRef: 'x', lines: [L('606', 1, 0), L('512', 0, 1, { partnerId: ent.id })] }, h.token)).status).toBe(400);

    const tb = await ts.api('GET', `${E}/trial-balance?from=2026-02-01&to=2026-02-28`, undefined, h.token);
    expect(tb.body).toEqual({
      rows: [
        { code: '411', name: 'Clients', openingDebit: 0, openingCredit: 0, debit: 120050, credit: 0, closingDebit: 120050, closingCredit: 0 },
        { code: '44571', name: 'TVA collectée', openingDebit: 0, openingCredit: 0, debit: 0, credit: 20000, closingDebit: 0, closingCredit: 20000 },
        { code: '512', name: 'Banques', openingDebit: 0, openingCredit: 30000, debit: 0, credit: 0, closingDebit: 0, closingCredit: 30000 },
        { code: '606', name: 'Achats non stockés de matière et fournitures', openingDebit: 30000, openingCredit: 0, debit: 0, credit: 0, closingDebit: 30000, closingCredit: 0 },
        { code: '706', name: 'Prestations de services', openingDebit: 0, openingCredit: 0, debit: 0, credit: 100050, closingDebit: 0, closingCredit: 100050 },
      ],
      totals: { openingDebit: 30000, openingCredit: 30000, debit: 120050, credit: 120050, closingDebit: 150050, closingCredit: 150050 },
    });
    expect((await ts.api('GET', `${E}/vat?from=2026-01-01&to=2026-12-31`, undefined, h.token)).body).toEqual({ collected: 20000, deductible: 0, net: 20000 });

    const cl = await ts.api('POST', `${E}/close-year`, { year: 2026 }, h.token);
    expect(cl.status).toBe(200);
    expect(cl.body.year).toBe(2026);
    expect(cl.body.entries).toHaveLength(1);
    expect(cl.body.entries[0]).toMatchObject({
      entityId: ent.id, number: 3, date: '2026-12-31', journal: 'CL', label: 'Clôture 2026', pieceRef: 'CL2026', validDate: '2027-01-05', reversalOf: null,
      lines: [
        { account: '606', debit: 0, credit: 30000, label: 'Clôture 2026', partnerId: null },
        { account: '706', debit: 100050, credit: 0, label: 'Clôture 2026', partnerId: null },
        { account: '120', debit: 0, credit: 70050, label: 'Clôture 2026', partnerId: null },
      ],
    });
    expect((await ts.api('GET', `${E}/income-statement?year=2026`, undefined, h.token)).body).toEqual({ year: 2026, revenue: 100050, expenses: 30000, result: 70050 });
    expect((await ts.api('POST', `${E}/close-year`, { year: 2026 }, h.token)).body.error.code).toBe('YEAR_CLOSED');
    expect((await ts.api('POST', `${E}/entries`, { date: '2026-05-01', journal: 'OD', label: 'x', pieceRef: 'x', lines: [L('606', 1, 0), L('512', 0, 1)] }, h.token)).body.error.code).toBe('YEAR_CLOSED');
    expect((await ts.api('GET', `${E}/books`, undefined, h.token)).body.closedYears).toEqual([2026]);

    const fec = await fetch(`${ts.url}${E}/fec?year=2026`, { headers: { Authorization: `Bearer ${h.token}` } });
    expect(fec.status).toBe(200);
    expect(fec.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(fec.headers.get('content-disposition')).toBe('attachment; filename="732829320FEC20261231.txt"');
    const V = '20270105';
    expect(await fec.text()).toBe(
      [
        'JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise',
        `AC|Achats|2|20260110|606|Achats non stockés de matière et fournitures|||A1|20260110|Achat|300,00|0,00|||${V}||`,
        `AC|Achats|2|20260110|512|Banques|||A1|20260110|Achat|0,00|300,00|||${V}||`,
        `VE|Ventes|1|20260201|411|Clients|${partner.id}|Partner SA|F1|20260201|Facture 1|1200,50|0,00|||${V}||`,
        `VE|Ventes|1|20260201|706|Prestations de services|||F1|20260201|Presta|0,00|1000,50|||${V}||`,
        `VE|Ventes|1|20260201|44571|TVA collectée|||F1|20260201|Facture 1|0,00|200,00|||${V}||`,
        `CL|Clôture|3|20261231|606|Achats non stockés de matière et fournitures|||CL2026|20261231|Clôture 2026|0,00|300,00|||${V}||`,
        `CL|Clôture|3|20261231|706|Prestations de services|||CL2026|20261231|Clôture 2026|1000,50|0,00|||${V}||`,
        `CL|Clôture|3|20261231|120|Résultat de l'exercice (bénéfice)|||CL2026|20261231|Clôture 2026|0,00|700,50|||${V}||`,
      ].join('\r\n') + '\r\n',
    );
    // reversal in open year
    const rv = await ts.api('POST', `${E}/entries/${e2.body.id}/reverse`, { date: '2027-01-02' }, h.token);
    expect(rv.status).toBe(201);
    expect(rv.body).toMatchObject({ number: 1, label: 'Extourne 2', pieceRef: 'A1', journal: 'AC', reversalOf: e2.body.id, lines: [L('606', 0, 30000, { label: 'Achat', partnerId: null }), L('512', 30000, 0, { label: 'Achat', partnerId: null })] });
    expect((await ts.api('POST', `${E}/entries/${e2.body.id}/reverse`, { date: '2027-01-03' }, h.token)).body.error.code).toBe('ALREADY_REVERSED');
    // 2027: reversal (606 −30000) + 613 5000 → profit 25000
    await ts.api('POST', `${E}/entries`, { date: '2027-03-01', journal: 'AC', label: 'L', pieceRef: 'L', lines: [L('613', 5000, 0), L('512', 0, 5000)] }, h.token);
    const cl2 = await ts.api('POST', `${E}/close-year`, { year: 2027 }, h.token);
    expect(cl2.body.entries[0].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['606', 30000, 0], ['613', 0, 5000], ['120', 0, 25000]]);
  });

  it('ru: close-year two entries, VAT, income statement, PREVIOUS_YEAR_OPEN, FEC unsupported, chart', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2027-01-05T10:00:00Z' });
    const h = await setupHousehold(ts, 'RUB');
    const ent = (await ts.api('POST', `${h.H}/entities`, { name: 'OOO', type: 'llc' }, h.token)).body;
    const E = `${h.H}/entities/${ent.id}`;
    expect((await ts.api('PUT', `${E}/books`, { framework: 'ru', currency: 'RUB' }, h.token)).body).toEqual({ entityId: ent.id, framework: 'ru', currency: 'RUB', closedYears: [] });
    const chart = (await ts.api('GET', `${E}/chart`, undefined, h.token)).body;
    expect(chart).toHaveLength(26); // + 02 (CHANGE.md §2)
    expect(chart[0]).toEqual({ code: '01', name: 'Основные средства', custom: false });
    expect((await ts.api('POST', `${E}/chart`, { code: '51.1', name: 'x' }, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${E}/chart`, { code: '68.02.01', name: 'НДС к уплате' }, h.token)).status).toBe(201);
    expect((await ts.api('POST', `${E}/chart`, { code: '51.01', name: 'a|b' }, h.token)).status).toBe(400);
    const post = (date: string, lines: any[]) => ts.api('POST', `${E}/entries`, { date, journal: 'OD', label: 'op', pieceRef: 'p', lines }, h.token);
    expect((await post('2026-01-01', [L('68.02', 1, 0), L('51', 0, 1)])).status).toBe(400); // non-leaf
    await post('2025-06-01', [L('51', 1000, 0), L('80', 0, 1000)]);
    expect((await post('2026-02-01', [L('62', 120000, 0), L('90.01', 0, 120000)])).status).toBe(201);
    await post('2026-02-01', [L('90.03', 20000, 0), L('68.02.01', 0, 20000)]);
    await post('2026-02-02', [L('90.02', 50000, 0), L('41', 0, 50000)]);
    await post('2026-02-03', [L('91.02', 10000, 0), L('51', 0, 10000)]);
    await post('2026-02-04', [L('19', 5000, 0), L('60', 0, 5000)]);
    await post('2026-02-05', [L('68.02.01', 5000, 0), L('19', 0, 5000)]);
    expect((await ts.api('GET', `${E}/vat?from=2026-01-01&to=2026-12-31`, undefined, h.token)).body).toEqual({ collected: 20000, deductible: 5000, net: 15000 });
    expect((await ts.api('GET', `${E}/income-statement?year=2026`, undefined, h.token)).body).toEqual({ year: 2026, revenue: 100000, expenses: 60000, result: 40000 });
    expect((await ts.api('POST', `${E}/close-year`, { year: 2026 }, h.token)).body.error.code).toBe('PREVIOUS_YEAR_OPEN');
    const c25 = await ts.api('POST', `${E}/close-year`, { year: 2025 }, h.token);
    expect(c25.body).toEqual({ year: 2025, entries: [] });
    const cl = await ts.api('POST', `${E}/close-year`, { year: 2026 }, h.token);
    expect(cl.body.entries).toHaveLength(2);
    const [a, b] = cl.body.entries;
    expect(a).toMatchObject({ journal: 'CL', date: '2026-12-31', label: 'Закрытие 2026', pieceRef: 'CL2026' });
    expect(a.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([
      ['90.01', 120000, 0], ['90.02', 0, 50000], ['90.03', 0, 20000], ['91.02', 0, 10000], ['99', 0, 40000],
    ]);
    expect(b.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['99', 40000, 0], ['84', 0, 40000]]);
    expect(b.number).toBe(a.number + 1);
    expect((await ts.api('GET', `${E}/income-statement?year=2026`, undefined, h.token)).body.result).toBe(40000);
    expect((await ts.api('GET', `${E}/fec?year=2026`, undefined, h.token)).body.error.code).toBe('UNSUPPORTED');
    expect((await ts.api('PUT', `${E}/books`, { framework: 'ru', currency: 'USD' }, h.token)).body.error.code).toBe('IN_USE');
  });

  it('consolidation: perimeter fixed point, interest, elimination, intercompany, minority, mismatch; entity access', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2027-01-05T10:00:00Z' });
    const h = await setupHousehold(ts, 'RUB');
    const mkE = async (name: string) => (await ts.api('POST', `${h.H}/entities`, { name, type: 'llc' }, h.token)).body;
    const P = await mkE('P');
    const S1 = await mkE('S1');
    const S2 = await mkE('S2');
    const S3 = await mkE('S3');
    const own = async (o: any, d: any, percent: string) => {
      const r = await ts.api('POST', `${h.H}/ownerships`, { ownerId: o.id, ownedId: d.id, percent, from: '2020-01-01', to: null }, h.token);
      expect(r.status).toBe(201);
    };
    await own(P, S1, '60');
    await own(P, S2, '30');
    await own(S1, S2, '30');
    await own(P, S3, '40');
    for (const e of [P, S1]) await ts.api('PUT', `${h.H}/entities/${e.id}/books`, { framework: 'ru', currency: 'RUB' }, h.token);
    const cons = () => ts.api('GET', `${h.H}/consolidation?parentId=${P.id}&year=2026`, undefined, h.token);
    const mm = await cons();
    expect([mm.status, mm.body.error?.code, mm.body.error?.entityId]).toEqual([422, 'CONSOLIDATION_MISMATCH', S2.id]);
    await ts.api('PUT', `${h.H}/entities/${S2.id}/books`, { framework: 'ru', currency: 'RUB' }, h.token);
    const post = (e: any, date: string, lines: any[]) => ts.api('POST', `${h.H}/entities/${e.id}/entries`, { date, journal: 'OD', label: 'op', pieceRef: 'p', lines }, h.token);
    await post(P, '2026-01-01', [L('51', 100000, 0), L('80', 0, 100000)]);
    await post(P, '2026-02-01', [L('58', 20000, 0, { partnerId: S1.id }), L('51', 0, 20000)]);
    await post(S1, '2026-01-01', [L('51', 50000, 0), L('80', 0, 50000)]);
    await post(S1, '2026-02-01', [L('51', 19000, 0), L('66', 0, 19000, { partnerId: P.id })]);
    await post(S2, '2026-01-01', [L('51', 10000, 0), L('80', 0, 10000)]);
    await post(S2, '2027-01-01', [L('51', 777, 0), L('80', 0, 777)]); // after year end
    const r = await cons();
    expect(r.status).toBe(200);
    const subs = [S1.id, S2.id].sort();
    const [a, b] = [P.id, S1.id].sort();
    expect(r.body).toEqual({
      currency: 'RUB', translation: [], totalTranslation: 0, associates: [], totalAssociates: 0, // CHANGE2 §5
      parentId: P.id,
      year: 2026,
      perimeter: [{ entityId: P.id, interest: '100.000000' }, ...subs.map((id) => ({ entityId: id, interest: id === S1.id ? '60.000000' : '48.000000' }))],
      accounts: [{ code: '51', balance: 159000 }, { code: '80', balance: -160000 }],
      intercompany: [{ a, b, difference: 1000 }],
      minorityInterests: subs.map((id) => ({ entityId: id, amount: id === S1.id ? 20000 : 5200 })),
      totalMinority: 25200,
    });

    // entity-scoped access
    const vw = await member(h, 'viewer');
    const acc = await ts.api('PUT', `${h.H}/members/${vw.user.id}/access`, { entities: [S1.id] }, h.token);
    expect(acc.status).toBe(200);
    expect(acc.body.entities).toEqual([S1.id]);
    const members = (await ts.api('GET', `${h.H}/members`, undefined, h.token)).body;
    expect(members.find((m: any) => m.userId === vw.user.id).entities).toEqual([S1.id]);
    expect((await ts.api('GET', `${h.H}/entities/${P.id}/books`, undefined, vw.token)).status).toBe(404);
    expect((await ts.api('GET', `${h.H}/entities/${P.id}/trial-balance?from=2026-01-01&to=2026-12-31`, undefined, vw.token)).status).toBe(404);
    expect((await ts.api('GET', `${h.H}/entities/${S1.id}/books`, undefined, vw.token)).status).toBe(200);
    expect((await ts.api('GET', `${h.H}/consolidation?parentId=${P.id}&year=2026`, undefined, vw.token)).status).toBe(403);
    expect((await ts.api('GET', `${h.H}/entities/${P.id}`, undefined, vw.token)).status).toBe(200);
    const dP = (await ts.api('POST', `${h.H}/documents`, { name: 'p', mime: 'text/plain', content: b64('p'), entityId: P.id }, h.token)).body;
    await ts.api('POST', `${h.H}/documents`, { name: 's', mime: 'text/plain', content: b64('s'), entityId: S1.id }, h.token);
    await ts.api('POST', `${h.H}/documents`, { name: 'n', mime: 'text/plain', content: b64('n') }, h.token);
    expect((await ts.api('GET', `${h.H}/documents`, undefined, vw.token)).body.map((x: any) => x.name)).toEqual(['n', 's']);
    expect((await ts.api('GET', `${h.H}/documents/${dP.id}`, undefined, vw.token)).status).toBe(404);
    expect((await ts.api('GET', `${h.H}/documents/${dP.id}/content`, undefined, vw.token)).status).toBe(404);
    expect((await ts.api('DELETE', `${h.H}/entities/${P.id}`, undefined, h.token)).status).toBe(409);
  });
});
