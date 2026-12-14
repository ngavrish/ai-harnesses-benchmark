// CHANGE4.md: lease contracts as a synchronizable entity — version/postedThrough, change journal, audit, live,
// snapshot, undo, webhooks, sync create, backup/restore.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startApi, type Api } from './helpers.js';
import { paybillSign } from './fakes.js';

const SECRET = 'whsec_lease';
process.env.PAYBILL_WEBHOOK_SECRET = SECRET;

let api: Api;
let t: string;
let H: string;
let E: string;
beforeAll(async () => {
  api = await startApi();
  t = (await api.user()).token;
  const hid = await api.household(t, 'RUB');
  H = `/api/households/${hid}`;
  const raw = JSON.stringify({ id: `ev-${hid}`, type: 'subscription.created', data: { subscription: { id: `sub-${hid}`, customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: hid, version: 1 } } });
  const r = await fetch(`${api.base}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'PayBill-Signature': paybillSign(SECRET, raw) }, body: raw });
  expect(r.status).toBe(200);
  E = await entity('ООО Аренда', 'ru');
});
afterAll(async () => {
  await api.close();
});

const call = (m: string, p: string, body?: unknown, tok = t) => api.call(m, `${H}${p}`, body, tok);
async function entity(name: string, fw: 'ru' | 'fr' | null, taxId: string | null = null): Promise<string> {
  const r = await call('POST', '/entities', { name, type: 'llc', taxId });
  expect(r.status).toBe(201);
  if (fw) expect((await call('PUT', `/entities/${r.body.id}/books`, { framework: fw, currency: fw === 'ru' ? 'RUB' : 'EUR' })).status).toBe(200);
  return r.body.id;
}
const cursor = async (tok = t) => (await call('GET', '/changes?since=0', undefined, tok)).body.cursor as number;
const changesSince = async (s: number, tok = t) => (await call('GET', `/changes?since=${s}`, undefined, tok)).body.changes as any[];
async function auditTail(n: number): Promise<any[]> {
  const r = await call('GET', '/audit?limit=1000');
  return r.body.entries.slice(-n);
}
const lease = (over: Record<string, unknown> = {}) => ({
  name: 'Офис', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-31', termMonths: 6, payment: 100_000, annualRate: '12', ...over,
});
const uuid = () => crypto.randomUUID();

describe('lease changes (CHANGE4 §1)', () => {
  let L: string;
  let L2: string;
  let l2Seq = 0;
  it('create: version 1, postedThrough null, one change, audit, live', async () => {
    const ws = new WebSocket(`${api.base.replace('http', 'ws')}${H}/live?token=${t}`);
    const msgs: any[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    await new Promise((r) => ws.on('open', r));
    const c0 = await cursor();
    const r = await call('POST', `/entities/${E}/leases`, lease());
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ version: 1, postedThrough: null, modifications: [] });
    L = r.body.id;
    expect(await cursor()).toBe(c0 + 1);
    const ch = await changesSince(c0);
    expect(ch).toEqual([{ seq: c0 + 1, entity: 'lease', id: L, deleted: false, data: r.body }]);
    const [a] = await auditTail(1);
    expect(a).toMatchObject({ entity: 'lease', id: L, action: 'create', source: 'rest', before: null, after: r.body });
    expect((await call('GET', `/entities/${E}/leases/${L}`)).body).toEqual(r.body);
    for (let i = 0; i < 20 && !msgs.some((m) => m.type === 'changes' && m.cursor === c0 + 1); i++) await new Promise((res) => setTimeout(res, 100));
    expect(msgs.some((m) => m.type === 'changes' && m.cursor === c0 + 1)).toBe(true);
    ws.close();
  });

  it('post: one update per changed lease, creation order, after entries; no-op → nothing', async () => {
    L2 = (await call('POST', `/entities/${E}/leases`, lease({ name: 'Склад', startDate: '2026-01-15', termMonths: 3 }))).body.id;
    const c0 = await cursor();
    l2Seq = c0;
    const a0 = (await call('GET', '/audit?limit=1')).body.last;
    const p = await call('POST', `/entities/${E}/leases/post`, { through: '2026-02-28' });
    expect(p.status).toBe(200);
    // L2: recognition 01-15 + row 02-15; L: recognition 01-31 + row 02-28
    expect(p.body.entries.length).toBe(4);
    expect(await cursor()).toBe(c0 + 2);
    const ch = await changesSince(c0);
    expect(ch.map((c) => [c.seq, c.id])).toEqual([[c0 + 1, L], [c0 + 2, L2]]);
    expect(ch[0].data).toMatchObject({ version: 2, postedThrough: '2026-02-28' });
    expect(ch[1].data).toMatchObject({ version: 2, postedThrough: '2026-02-15' });
    const au = await auditTail(2);
    expect(au.map((x) => [x.n, x.action, x.id])).toEqual([[a0 + 1, 'update', L], [a0 + 2, 'update', L2]]);
    expect(au[0].before).toMatchObject({ version: 1, postedThrough: null });
    expect(au[0].after).toEqual(ch[0].data);
    // nothing to post / error → no seq, no audit
    expect((await call('POST', `/entities/${E}/leases/post`, { through: '2026-02-28' })).body.entries).toEqual([]);
    expect((await call('POST', `/entities/${E}/leases/post`, { through: 'bad' })).status).toBe(400);
    expect(await cursor()).toBe(c0 + 2);
    expect((await call('GET', '/audit?limit=1')).body.last).toBe(a0 + 2);
    // changes keep one record per lease with the latest state
    const all = await changesSince(0);
    expect(all.filter((c) => c.id === L).length).toBe(1);
  });

  it('row posted without entry still counts', async () => {
    const z = (await call('POST', `/entities/${E}/leases`, lease({ name: 'Ноль', startDate: '2026-03-10', termMonths: 1, payment: 1, annualRate: '0' }))).body;
    const c0 = await cursor();
    await call('POST', `/entities/${E}/leases/post`, { through: '2026-04-10' });
    const ch = (await changesSince(c0)).find((c) => c.id === z.id);
    expect(ch.data).toMatchObject({ version: 2, postedThrough: '2026-04-10' });
  });

  it('modify: update change, version +1; errors change nothing; undo → 400', async () => {
    await call('POST', `/entities/${E}/leases/post`, { through: '2026-03-31' });
    const cur = (await call('GET', `/entities/${E}/leases/${L}`)).body;
    const c0 = await cursor();
    expect((await call('POST', `/entities/${E}/leases/${L}/modify`, { date: '2026-05-31', payment: 1, annualRate: '1', termMonths: 6 })).status).toBe(409);
    expect(await cursor()).toBe(c0);
    const m = await call('POST', `/entities/${E}/leases/${L}/modify`, { date: '2026-03-31', payment: 90_000, annualRate: '10', termMonths: 8 });
    expect(m.status).toBe(200);
    expect(m.body.version).toBe(cur.version + 1);
    expect(m.body.modifications.length).toBe(1);
    expect(await cursor()).toBe(c0 + 1);
    const [a] = await auditTail(1);
    expect(a).toMatchObject({ entity: 'lease', action: 'update', source: 'rest', before: cur, after: m.body });
    const u = await call('POST', '/undo', { seq: c0 + 1 });
    expect(u.status).toBe(400);
    expect(u.body.error.code).toBe('VALIDATION');
    expect(await cursor()).toBe(c0 + 1);
    expect((await call('GET', `/entities/${E}/leases/${L}`)).body).toEqual(m.body);
  });

  it('snapshot has leases as of seq N', async () => {
    const s0 = await call('GET', '/snapshot?seq=0');
    expect(s0.body.leases).toEqual([]);
    const now = await call('GET', `/snapshot?seq=${await cursor()}`);
    const list = (await call('GET', `/entities/${E}/leases`)).body;
    expect(now.body.leases).toEqual(list);
    const firstL2 = (await call('GET', '/audit?limit=1000')).body.entries.find((x: any) => x.id === L2 && x.action === 'create');
    const s = await call('GET', `/snapshot?seq=${l2Seq}`);
    expect(s.body.leases.map((x: any) => x.id)).toEqual([L, L2]);
    expect(s.body.leases[1]).toEqual(firstL2.after);
    expect(s.body.leases[0]).toMatchObject({ version: 1, postedThrough: null });
    const s1 = await call('GET', `/snapshot?seq=${l2Seq - 1}`);
    expect(s1.body.leases.map((x: any) => x.id)).toEqual([L]);
  });

  it('webhooks are not sent for lease changes', async () => {
    const w = await call('POST', '/webhooks', { url: 'http://127.0.0.1:9/hook', events: ['*'] });
    expect(w.status).toBe(201);
    await call('POST', `/entities/${E}/leases`, lease({ name: 'Без хука' }));
    await call('POST', `/entities/${E}/leases/post`, { through: '2026-12-31' });
    const d = await call('GET', `/webhooks/${w.body.id}/deliveries`);
    expect(d.status).toBe(200);
    const items = Array.isArray(d.body) ? d.body : d.body.deliveries ?? d.body.items ?? [];
    expect(items.length).toBe(0);
    expect((await call('DELETE', `/webhooks/${w.body.id}`)).status).toBe(204);
  });

  it('members without access to the legal entity do not see lease changes', async () => {
    const m = await api.user();
    expect((await call('POST', '/members', { email: m.email, role: 'editor' })).status).toBe(201);
    const other = await entity('ООО Другое', 'ru');
    expect((await call('PUT', `/members/${m.id}/access`, { accounts: 'all', entities: [other] })).status).toBe(200);
    const lo = (await call('POST', `/entities/${other}/leases`, lease({ name: 'Видно' }))).body;
    const ch = await changesSince(0, m.token);
    const ids = ch.filter((c) => c.entity === 'lease').map((c) => c.id);
    expect(ids).toEqual([lo.id]);
    expect((await call('GET', `/entities/${E}/leases`, undefined, m.token)).status).toBe(404);
  });
});

describe('sync create (CHANGE4 §2)', () => {
  const sync = (ops: any[], tok = t, clientId = 'c1') => call('POST', '/sync', { clientId, ops }, tok);
  it('applied, idempotent, source sync', async () => {
    const id = uuid();
    const c0 = await cursor();
    const op = { opId: 'o1', entity: 'lease', action: 'create', id, data: { entityId: E, ...lease({ name: 'Офлайн' }) } };
    const r = await sync([op]);
    expect(r.status).toBe(200);
    expect(r.body.results[0]).toMatchObject({ opId: 'o1', status: 'applied', entity: { id, version: 1, postedThrough: null, name: 'Офлайн', currency: 'RUB' } });
    expect(r.body.cursor).toBe(c0 + 1);
    const [a] = await auditTail(1);
    expect(a).toMatchObject({ entity: 'lease', id, action: 'create', source: 'sync' });
    expect((await call('GET', `/entities/${E}/leases/${id}`)).body).toEqual(r.body.results[0].entity);
    const again = await Promise.all([sync([op]), sync([op])]);
    for (const x of again) expect(x.body.results[0]).toEqual(r.body.results[0]);
    expect(await cursor()).toBe(c0 + 1);
    // update / delete → VALIDATION with the current lease
    const up = await sync([{ opId: 'o2', entity: 'lease', action: 'update', id, baseVersion: 1, data: { name: 'X' } }, { opId: 'o3', entity: 'lease', action: 'delete', id }, { opId: 'o4', entity: 'lease', action: 'delete', id: uuid() }]);
    expect(up.body.results.map((x: any) => [x.status, x.code])).toEqual([['rejected', 'VALIDATION'], ['rejected', 'VALIDATION'], ['rejected', 'VALIDATION']]);
    expect(up.body.results[0].entity).toEqual(r.body.results[0].entity);
    expect(up.body.results[2].entity).toBeNull();
    // ID_TAKEN: lease id, another entity's id, a transaction id
    const acc = (await call('POST', '/accounts', { name: 'Cash', currency: 'RUB' })).body.id;
    const taken = await sync([
      { opId: 'o5', entity: 'lease', action: 'create', id, data: op.data },
      { opId: 'o6', entity: 'lease', action: 'create', id: acc, data: op.data },
      { opId: 'o7', entity: 'lease', action: 'create', id: E, data: op.data },
    ]);
    expect(taken.body.results.map((x: any) => x.code)).toEqual(['ID_TAKEN', 'ID_TAKEN', 'ID_TAKEN']);
    expect(taken.body.results[0].entity).toEqual(r.body.results[0].entity);
    expect(taken.body.results[1].entity).toBeNull();
    expect(await cursor()).toBe(c0 + 2); // + the account
  });

  it('rejections: NOT_FOUND, UNSUPPORTED, VALIDATION, FORBIDDEN', async () => {
    const noBooks = await entity('Без книг', null);
    const frE = await entity('SAS', 'fr', '732829320');
    const base = lease({ name: 'R' });
    const c0 = await cursor();
    const r = await sync([
      { opId: 'r1', entity: 'lease', action: 'create', id: uuid(), data: { entityId: uuid(), ...base } },
      { opId: 'r2', entity: 'lease', action: 'create', id: uuid(), data: { entityId: noBooks, ...base } },
      { opId: 'r3', entity: 'lease', action: 'create', id: uuid(), data: { entityId: frE, ...base } },
      { opId: 'r4', entity: 'lease', action: 'create', id: uuid(), data: { entityId: E, ...base, termMonths: 0 } },
      { opId: 'r5', entity: 'lease', action: 'create', id: 'not-a-uuid', data: { entityId: E, ...base } },
      { opId: 'r6', entity: 'lease', action: 'create', id: uuid(), data: { ...base } },
      { opId: 'r7', entity: 'lease', action: 'create', id: uuid(), data: { entityId: E, ...base, cashAccount: '76' } },
    ], t, 'c2');
    expect(r.body.results.map((x: any) => x.code)).toEqual(['NOT_FOUND', 'NOT_FOUND', 'UNSUPPORTED', 'VALIDATION', 'VALIDATION', 'NOT_FOUND', 'VALIDATION']);
    for (const x of r.body.results) expect(x).toMatchObject({ status: 'rejected', entity: null });
    expect(await cursor()).toBe(c0);
    const v = await api.user();
    expect((await call('POST', '/members', { email: v.email, role: 'viewer' })).status).toBe(201);
    const fv = await sync([{ opId: 'v1', entity: 'lease', action: 'create', id: uuid(), data: { entityId: E, ...base } }], v.token, 'cv');
    expect(fv.body.results[0]).toMatchObject({ status: 'rejected', code: 'FORBIDDEN', entity: null });
    // invisible legal entity → NOT_FOUND
    const m = await api.user();
    expect((await call('POST', '/members', { email: m.email, role: 'editor' })).status).toBe(201);
    expect((await call('PUT', `/members/${m.id}/access`, { accounts: 'all', entities: [] })).status).toBe(200);
    const c1 = await cursor();
    const inv = await sync([{ opId: 'i1', entity: 'lease', action: 'create', id: uuid(), data: { entityId: E, ...base } }], m.token, 'cm');
    expect(inv.body.results[0].code).toBe('NOT_FOUND');
    expect(await cursor()).toBe(c1);
  });
});

describe('Idempotency-Key and backup/restore (CHANGE4 §3–4)', () => {
  it('Idempotency-Key replays post/modify/create', async () => {
    const h = { 'Idempotency-Key': 'lease-k1' };
    const body = lease({ name: 'Идем' });
    const a = await api.call('POST', `${H}/entities/${E}/leases`, body, t, h);
    const c = await cursor();
    const b = await api.call('POST', `${H}/entities/${E}/leases`, body, t, h);
    expect(b.status).toBe(201);
    expect(b.body).toEqual(a.body);
    expect(await cursor()).toBe(c);
    const p1 = await api.call('POST', `${H}/entities/${E}/leases/post`, { through: '2027-01-31' }, t, { 'Idempotency-Key': 'lease-p1' });
    const c2 = await cursor();
    const p2 = await api.call('POST', `${H}/entities/${E}/leases/post`, { through: '2027-01-31' }, t, { 'Idempotency-Key': 'lease-p1' });
    expect(p2.body).toEqual(p1.body);
    expect(await cursor()).toBe(c2);
  });

  it('backup has version/postedThrough; restore creates `create` changes', async () => {
    const bk = await call('GET', '/backup');
    expect(bk.status).toBe(200);
    const list = (await call('GET', `/entities/${E}/leases`)).body;
    for (const l of bk.body.leases.filter((x: any) => x.entityId === E)) {
      const cur = list.find((x: any) => x.id === l.id);
      expect(l.version).toBe(cur.version);
      expect(l.postedThrough).toBe(cur.postedThrough);
    }
    const rs = await api.call('POST', '/api/households/restore', bk.body, t);
    expect(rs.status).toBe(201);
    const h2 = `/api/households/${rs.body.id}`;
    const ch = (await api.call('GET', `${h2}/changes?since=0`, undefined, t)).body.changes.filter((c: any) => c.entity === 'lease');
    expect(ch.length).toBe(bk.body.leases.length);
    expect(ch.map((c: any) => c.data.postedThrough)).toEqual(bk.body.leases.map((l: any) => l.postedThrough));
    for (const c of ch) expect(c.data.version).toBe(1);
    const au = (await api.call('GET', `${h2}/audit?limit=1000`, undefined, t)).body.entries.filter((x: any) => x.entity === 'lease');
    expect(au.length).toBe(ch.length);
    for (const x of au) expect(x).toMatchObject({ action: 'create', before: null });
    expect((await api.call('GET', `${h2}/audit/verify`, undefined, t)).body.ok).toBe(true);
  });
});
