// Матрица прав: каждый эндпоинт × {без токена, не участник, viewer, editor, owner}. Ресурсы для каждой клетки — свежие.
import { describe, it, expect, beforeAll } from 'vitest';
import { ok, hh, member, user, req, uniq } from './h';

type Need = 'any' | 'writer' | 'owner';
type Cell = { m: string; p: string; b?: unknown };
let H: any, ed: any, vw: any, out: any, shared: any; let slot = 0;
const mk = async (p: string, b: unknown) => ok(await H.c('POST', p, b), 201);
const ent = (type = 'llc') => mk('/entities', { name: uniq('e'), type });
const books = async (fw = 'ru') => { const e = await ent(); ok(await H.c('PUT', `/entities/${e.id}/books`, { framework: fw, currency: 'RUB' })); return e; };
const doc = () => mk('/documents', { name: uniq('d'), mime: 'text/plain', content: Buffer.from('x').toString('base64') });
const nextSlot = () => { const d = new Date(Date.UTC(2027, 0, 4) + Math.floor(slot / 16) * 7 * 86400e3); const k = slot++ % 16; return new Date(d.getTime() + Math.floor(k / 8) * 86400e3 + (8 * 60 + (k % 8) * 30) * 60e3).toISOString(); };
const E: [string, Need, () => Promise<Cell>][] = [
  ['GET accounts', 'any', async () => ({ m: 'GET', p: '/accounts' })],
  ['POST accounts', 'writer', async () => ({ m: 'POST', p: '/accounts', b: { name: uniq('a'), currency: 'EUR' } })],
  ['PATCH account', 'writer', async () => ({ m: 'PATCH', p: `/accounts/${(await H.acc(uniq('a'), 'EUR')).id}`, b: { name: uniq('a') } })],
  ['DELETE account', 'writer', async () => ({ m: 'DELETE', p: `/accounts/${(await H.acc(uniq('a'), 'EUR')).id}` })],
  ['POST transactions', 'writer', async () => ({ m: 'POST', p: '/transactions', b: { type: 'expense', accountId: shared.acc.id, amount: 1, date: '2026-01-02', splits: [{ categoryId: shared.cat.id, amount: 1 }] } })],
  ['POST recurring', 'writer', async () => ({ m: 'POST', p: '/recurring', b: { template: { type: 'expense', accountId: shared.acc.id, amount: 1, splits: [{ categoryId: shared.cat.id, amount: 1 }] }, startDate: '2026-01-01', frequency: 'monthly' } })],
  ['GET cashflow', 'any', async () => ({ m: 'GET', p: '/reports/cashflow?from=2026-01&to=2026-02' })],
  ['GET changes', 'any', async () => ({ m: 'GET', p: '/changes?since=0' })],
  ['PUT period', 'owner', async () => ({ m: 'PUT', p: '/period', b: { closedThrough: '2000-01' } })],
  ['POST members', 'owner', async () => ({ m: 'POST', p: '/members', b: { email: (await user()).email, role: 'viewer' } })],
  ['PUT member access', 'owner', async () => ({ m: 'PUT', p: `/members/${ed.id}/access`, b: { accounts: 'all' } })],
  ['PATCH household', 'owner', async () => ({ m: 'PATCH', p: '', b: { name: uniq('h') } })],
  ['POST entities', 'writer', async () => ({ m: 'POST', p: '/entities', b: { name: uniq('e'), type: 'llc' } })],
  ['POST ownerships', 'writer', async () => ({ m: 'POST', p: '/ownerships', b: { ownerId: (await ent('individual')).id, ownedId: (await ent()).id, percent: '10', from: '2026-01-01' } })],
  ['GET structure', 'any', async () => ({ m: 'GET', p: '/structure?asOf=2026-01-01' })],
  ['POST assets', 'writer', async () => ({ m: 'POST', p: '/assets', b: { name: uniq('as'), kind: 'art', currency: 'EUR', acquiredDate: '2026-01-01', acquisitionCost: 1 } })],
  ['POST valuations', 'writer', async () => ({ m: 'POST', p: '/valuations', b: { assetId: shared.asset.id, date: new Date(Date.UTC(2026, 1, 1) + (slot++) * 86400e3).toISOString().slice(0, 10), value: 2 } })],
  ['GET asset value', 'any', async () => ({ m: 'GET', p: `/assets/${shared.asset.id}/value?asOf=2026-06-01` })],
  ['GET performance', 'any', async () => ({ m: 'GET', p: `/accounts/${shared.acc.id}/performance?from=2026-01&to=2026-02` })],
  ['GET forecast', 'any', async () => ({ m: 'GET', p: `/accounts/${shared.acc.id}/forecast?from=2026-01-01&to=2026-01-31` })],
  ['POST vendors', 'writer', async () => ({ m: 'POST', p: '/vendors', b: { name: uniq('v'), country: 'FR' } })],
  ['POST bills', 'writer', async () => ({ m: 'POST', p: '/bills', b: { vendorId: shared.ven.id, accountId: shared.acc.id, number: uniq('n'), issueDate: '2026-01-01', dueDate: '2026-01-31', amount: 5 } })],
  ['POST bill submit', 'writer', async () => ({ m: 'POST', p: `/bills/${(await mk('/bills', { vendorId: shared.ven.id, accountId: shared.acc.id, number: uniq('n'), issueDate: '2026-01-01', dueDate: '2026-01-31', amount: 5 })).id}/submit`, b: {} })],
  ['GET bills', 'any', async () => ({ m: 'GET', p: '/bills' })],
  ['PUT approval-policy', 'owner', async () => ({ m: 'PUT', p: '/approval-policy', b: { rules: [] } })],
  ['POST tax ndfl', 'any', async () => ({ m: 'POST', p: '/tax/ru/ndfl', b: { year: 2026, resident: true, main: 100, investment: 0 } })],
  ['POST tax ifi', 'any', async () => ({ m: 'POST', p: '/tax/fr/ifi', b: { year: 2026, assets: [], debts: 0 } })],
  ['PUT books', 'owner', async () => ({ m: 'PUT', p: `/entities/${(await ent()).id}/books`, b: { framework: 'ru', currency: 'RUB' } })],
  ['POST entries', 'writer', async () => ({ m: 'POST', p: `/entities/${shared.books.id}/entries`, b: { date: '2026-03-01', journal: 'OD', label: 'x', pieceRef: 'p', lines: [{ account: '51', debit: 1, credit: 0 }, { account: '80', debit: 0, credit: 1 }] } })],
  ['POST chart', 'writer', async () => ({ m: 'POST', p: `/entities/${(await books()).id}/chart`, b: { code: '50.01', name: 'Касса 1' } })],
  ['GET trial-balance', 'any', async () => ({ m: 'GET', p: `/entities/${shared.books.id}/trial-balance?from=2026-01-01&to=2026-12-31` })],
  ['POST close-year', 'owner', async () => ({ m: 'POST', p: `/entities/${(await books()).id}/close-year`, b: { year: 2020 } })],
  ['GET consolidation', 'any', async () => ({ m: 'GET', p: `/consolidation?parentId=${shared.books.id}&year=2026` })],
  ['POST documents', 'writer', async () => ({ m: 'POST', p: '/documents', b: { name: uniq('d'), mime: 'text/plain', content: Buffer.from('y').toString('base64') } })],
  ['DELETE document', 'writer', async () => ({ m: 'DELETE', p: `/documents/${(await doc()).id}` })],
  ['PATCH document legalHold', 'owner', async () => ({ m: 'PATCH', p: `/documents/${(await doc()).id}`, b: { legalHold: true } })],
  ['GET documents', 'any', async () => ({ m: 'GET', p: '/documents' })],
  ['POST events', 'writer', async () => ({ m: 'POST', p: '/events', b: { title: 'x', kind: 'task', start: '2026-05-01T10:00', timezone: 'UTC' } })],
  ['POST event complete', 'writer', async () => ({ m: 'POST', p: `/events/${(await mk('/events', { title: 'x', kind: 'task', start: '2026-05-01T10:00', timezone: 'UTC' })).id}/complete`, b: { occurrence: 0 } })],
  ['GET calendar', 'any', async () => ({ m: 'GET', p: '/calendar?from=2026-01-01T00:00:00Z&to=2026-02-01T00:00:00Z' })],
  ['POST legal consultation', 'any', async () => ({ m: 'POST', p: '/legal/consultations', b: { question: 'Как уклониться от налогов в России?' } })],
  ['POST legal booking', 'any', async () => ({ m: 'POST', p: '/legal/bookings', b: { lawyerId: 'moscow-1', start: nextSlot(), durationMinutes: 30 } })],
  ['GET lawyers', 'any', async () => ({ m: 'GET', p: '/legal/lawyers' })],
];
const allowed = (need: Need, role: string) => role === 'owner' || need === 'any' || (need === 'writer' && role === 'editor');

beforeAll(async () => {
  H = await hh('EUR', 'family'); ed = await member(H, 'editor'); vw = await member(H, 'viewer'); out = await user();
  const cat = await H.cat('Shared'); shared = { acc: await H.acc('Shared', 'EUR', 1000), cat, asset: await mk('/assets', { name: 'SharedAsset', kind: 'art', currency: 'EUR', acquiredDate: '2026-01-01', acquisitionCost: 1 }),
    ven: await mk('/vendors', { name: 'SharedVendor', country: 'FR', defaultCategoryId: cat.id }), books: await books() };
}, 60000);

describe('authz matrix', () => {
  for (const [name, need, cell] of E) it(`Z ${name} [${need}]`, async () => {
    const bad: string[] = [];
    const no = await cell(); const r0 = await req(null, no.m, H.H + no.p, no.b); if (r0.status !== 401 || r0.body?.error?.code !== 'UNAUTHORIZED') bad.push(`anon ${r0.status}`);
    const nm = await cell(); const r1 = await req(out.token, nm.m, H.H + nm.p, nm.b); if (r1.status !== 404 || r1.body?.error?.code !== 'NOT_FOUND') bad.push(`outsider ${r1.status}`);
    for (const [role, tok] of [['viewer', vw.token], ['editor', ed.token], ['owner', H.u.token]] as const) {
      const c = await cell(); const r = await req(tok, c.m, H.H + c.p, c.b);
      if (allowed(need, role)) { if (r.status < 200 || r.status > 299) bad.push(`${role} ${r.status} ${JSON.stringify(r.body?.error ?? '')}`); }
      else if (r.status !== 403 || r.body?.error?.code !== 'FORBIDDEN') bad.push(`${role} ${r.status} (want 403)`);
    }
    expect(bad).toEqual([]);
  });
});
