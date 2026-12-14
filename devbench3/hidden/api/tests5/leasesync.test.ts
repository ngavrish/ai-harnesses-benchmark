// CHANGE4.md (фаза 5): договор аренды — синхронизируемая сущность; sync, журнал, аудит, live, снимки, конкурентность, Idempotency-Key, резервные копии.
// Набор гоняется и на одном процессе (change5), и через балансировщик на двух процессах с общим DATA_DIR (cluster5).
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, req, reqH, uuid, BASE } from '../tests/h';

const ent = async (H: any, name: string, type = 'llc', residence: string | null = 'RU', taxId?: string) => ok(await H.c('POST', '/entities', { name, type, residence, ...(taxId ? { taxId } : {}) }), 201);
const books = async (H: any, id: string, framework = 'ru', currency = 'RUB') => ok(await H.c('PUT', `/entities/${id}/books`, { framework, currency }));
const sub = async (H: any, eid: string, code: string) => ok(await H.c('POST', `/entities/${eid}/chart`, { code, name: `Sub ${code}` }), 201);
const L = (H: any, eid: string, d: any) => H.c('POST', `/entities/${eid}/leases`, d);
const getL = async (H: any, eid: string, lid: string) => ok(await H.c('GET', `/entities/${eid}/leases/${lid}`));
const postL = (H: any, eid: string, through: string) => H.c('POST', `/entities/${eid}/leases/post`, { through });
const modify = (H: any, eid: string, lid: string, d: any) => H.c('POST', `/entities/${eid}/leases/${lid}/modify`, d);
const changes = async (H: any, since: number) => ok(await H.c('GET', `/changes?since=${since}`));
const cursor = async (H: any) => (await changes(H, 0)).cursor;
const sync = async (H: any, token: string, clientId: string, ops: any[]) => ok(await req(token, 'POST', H.H + '/sync', { clientId, ops }));
const audit = async (H: any, after: number) => ok(await H.c('GET', `/audit?after=${after}&limit=1000`)).entries;
const auditLast = async (H: any) => ok(await H.c('GET', '/audit?after=0&limit=1')).last;
/** ACCOUNTING.md: number — сквозной внутри юрлица и года; без пропусков и повторов. */
const numbersOk = (es: any[]) => { const by = new Map<string, number[]>(); for (const e of es) { const y = e.date.slice(0, 4); by.set(y, [...(by.get(y) ?? []), e.number]); }
  return [...by.values()].every(ns => ns.sort((a, b) => a - b).every((n, i) => n === i + 1)); };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const OFFICE = { name: 'Офис', assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51.01', startDate: '2026-01-31', termMonths: 12, payment: 100000, annualRate: '12' };
const BODY = ({ id, entityId, name, assetAccount, liabilityAccount, cashAccount, startDate, termMonths, payment, annualRate }: any) => ({ entityId, name, assetAccount, liabilityAccount, cashAccount, startDate, termMonths, payment, annualRate });

async function ruCo(H: any, name = 'ООО Аренда') {
  const r = await ent(H, name); await books(H, r.id); for (const c of ['01.01', '76.01', '51.01']) await sub(H, r.id, c); return r;
}
function live(H: string, token: string) {
  const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}${H}/live?token=${encodeURIComponent(token)}`);
  const s = { ws, msgs: [] as any[],
    ready: new Promise<boolean>(res => { ws.onopen = () => res(true); ws.onerror = () => res(false); }),
    async until(pred: (m: any) => boolean, ms = 1500) { const t = Date.now(); while (Date.now() - t < ms) { if (s.msgs.some(pred)) return true; await sleep(25); } return false; } };
  ws.onmessage = e => { try { s.msgs.push(JSON.parse(String(e.data))); } catch { s.msgs.push({ bad: String(e.data) }); } };
  return s;
}

describe('lease as a sync entity', () => {
  it('S01 version и postedThrough; журнал изменений: создание, проведение, модификация; проводки и пустые вызовы seq не двигают', async () => {
    const H = await hh('RUB'); const r = await ruCo(H);
    const c0 = await cursor(H);
    const l = ok(await L(H, r.id, OFFICE), 201); expect(l).toMatchObject({ version: 1, postedThrough: null });
    let ch = await changes(H, c0); expect(ch.cursor).toBe(c0 + 1);
    expect(ch.changes).toEqual([{ seq: c0 + 1, entity: 'lease', id: l.id, deleted: false, data: l }]);
    ok(await postL(H, r.id, '2026-01-31'));                                                                 // только признание
    expect(await getL(H, r.id, l.id)).toMatchObject({ version: 2, postedThrough: '2026-01-31' });
    const p = ok(await postL(H, r.id, '2026-03-31')); expect(p.entries).toHaveLength(2);                  // две строки — одно изменение
    const g = await getL(H, r.id, l.id); expect(g).toMatchObject({ version: 3, postedThrough: '2026-03-31' });
    ch = await changes(H, c0); expect(ch.cursor).toBe(c0 + 3); expect(ch.changes).toEqual([{ seq: c0 + 3, entity: 'lease', id: l.id, deleted: false, data: g }]);
    expect(ok(await postL(H, r.id, '2026-03-31')).entries).toEqual([]);                                     // нечего проводить
    err(await postL(H, r.id, '2026-02-31'), 400, 'VALIDATION');
    err(await modify(H, r.id, l.id, { date: '2026-02-28', payment: 1, annualRate: '1', termMonths: 12 }), 409, 'LEASE_PERIODS');
    expect(await cursor(H)).toBe(c0 + 3);
    const l2 = ok(await L(H, r.id, { ...OFFICE, name: 'Склад', startDate: '2026-02-15', termMonths: 3 }), 201);
    const m = ok(await modify(H, r.id, l.id, { date: '2026-03-31', payment: 90000, annualRate: '11', termMonths: 15 }));
    expect(m).toMatchObject({ version: 4, postedThrough: '2026-03-31' }); expect(m.modifications).toHaveLength(1);
    const p2 = ok(await postL(H, r.id, '2026-04-30'));                                                      // оба договора, порядок — по созданию
    expect(p2.entries.map((e: any) => e.label)).toEqual(['Признание аренды Склад', 'Аренда Склад 1', 'Аренда Склад 2', 'Аренда Офис 3']);
    ch = await changes(H, c0 + 3);
    expect(ch.changes.map((x: any) => [x.seq - c0, x.id, x.data.version, x.data.postedThrough])).toEqual([[6, l.id, 5, '2026-04-30'], [7, l2.id, 2, '2026-04-15']]);
    expect(ch.cursor).toBe(c0 + 7);
    const full = (await changes(H, 0)).changes.filter((x: any) => x.entity === 'lease');
    expect(full.map((x: any) => x.id)).toEqual([l.id, l2.id]); expect(full[0].data).toEqual(await getL(H, r.id, l.id));
    expect(full[1].data).toEqual(await getL(H, r.id, l2.id));
    const ps = ok(await postL(H, r.id, '2026-05-31')); expect(ps.entries.map((e: any) => e.label)).toEqual(['Аренда Склад 3', 'Аренда Офис 4']);
    expect(await getL(H, r.id, l2.id)).toMatchObject({ version: 3, postedThrough: '2026-05-15' });
  });

  it('S02 аудит: create/update, before/after как GET, source rest; цепочка цела', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const a0 = await auditLast(H);
    const l = ok(await L(H, r.id, OFFICE), 201);
    ok(await postL(H, r.id, '2026-02-28')); const g1 = await getL(H, r.id, l.id);
    const m = ok(await modify(H, r.id, l.id, { date: '2026-02-28', payment: 120000, annualRate: '12', termMonths: 12 }));
    const es = (await audit(H, a0)).filter((e: any) => e.entity === 'lease');
    expect(es.map((e: any) => [e.action, e.source, e.id, e.actor])).toEqual([['create', 'rest', l.id, H.u.id], ['update', 'rest', l.id, H.u.id], ['update', 'rest', l.id, H.u.id]]);
    expect(es[0].before).toBeNull(); expect(es[0].after).toEqual(l);
    expect(es[1].before).toEqual(l); expect(es[1].after).toEqual(g1);
    expect(es[2].before).toEqual(g1); expect(es[2].after).toEqual(m);
    expect(ok(await H.c('GET', '/audit/verify'))).toEqual({ ok: true, last: await auditLast(H) });
    const V = await member(H, 'viewer'); const vc = (mm: string, pp: string, x?: unknown) => req(V.token, mm, H.H + pp, x);
    expect((await (async () => ok(await vc('GET', '/changes?since=0')))()).changes.filter((x: any) => x.entity === 'lease').map((x: any) => x.data)).toEqual([m]);
  });

  it('S03 live: уведомление об изменении договора не позднее 1 с', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const l = ok(await L(H, r.id, OFFICE), 201);
    const w = live(H.H, H.u.token); expect(await w.ready).toBe(true); await sleep(150);
    ok(await postL(H, r.id, '2026-02-28')); const c1 = await cursor(H);
    expect(await w.until(x => x.type === 'changes' && x.cursor === c1, 1000)).toBe(true);
    ok(await modify(H, r.id, l.id, { date: '2026-02-28', payment: 50000, annualRate: '6', termMonths: 30 })); const c2 = await cursor(H);
    expect(await w.until(x => x.type === 'changes' && x.cursor === c2, 1000)).toBe(true);
    w.ws.close();
  });
});

describe('lease offline (sync)', () => {
  it('S04 sync create: applied, идемпотентность, ID_TAKEN, ошибки как у REST, update/delete запрещены, наблюдатель', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const id = uuid(); const c0 = await cursor(H); const a0 = await auditLast(H);
    const op = { opId: 'o1', entity: 'lease', action: 'create', id, data: { ...OFFICE, entityId: r.id } };
    const s1 = await sync(H, H.u.token, 'dev1', [op]);
    expect(s1.results).toEqual([{ opId: 'o1', status: 'applied', entity: { ...(await getL(H, r.id, id)) } }]);
    expect(s1.results[0].entity).toMatchObject({ id, entityId: r.id, version: 1, postedThrough: null, initialLiability: 1125508, modifications: [] });
    expect(s1.cursor).toBe(c0 + 1);
    const s2 = await sync(H, H.u.token, 'dev1', [op]); expect(s2.results).toEqual(s1.results); expect(await cursor(H)).toBe(c0 + 1);
    const au = (await audit(H, a0)).filter((e: any) => e.entity === 'lease'); expect(au.map((e: any) => [e.action, e.source, e.id])).toEqual([['create', 'sync', id]]);
    const f = await ent(H, 'SAS F', 'llc', 'FR', '100055433'); await books(H, f.id, 'fr', 'EUR');
    const nb = await ent(H, 'Без книг'); const cB = await cursor(H);
    const ops = [
      { opId: 'o2', entity: 'lease', action: 'create', id, data: { ...OFFICE, entityId: r.id, name: 'Дубль' } },
      { opId: 'o3', entity: 'lease', action: 'create', id: 'not-a-uuid', data: { ...OFFICE, entityId: r.id } },
      { opId: 'o4', entity: 'lease', action: 'create', id: uuid(), data: { ...OFFICE, entityId: r.id, termMonths: 0 } },
      { opId: 'o5', entity: 'lease', action: 'create', id: uuid(), data: { ...OFFICE, entityId: r.id, assetAccount: '01' } },
      { opId: 'o6', entity: 'lease', action: 'create', id: uuid(), data: { ...OFFICE, entityId: uuid() } },
      { opId: 'o7', entity: 'lease', action: 'create', id: uuid(), data: { ...OFFICE, entityId: nb.id } },
      { opId: 'o8', entity: 'lease', action: 'create', id: uuid(), data: { ...OFFICE, entityId: f.id } },
      { opId: 'o9', entity: 'lease', action: 'update', id, baseVersion: 1, data: { name: 'Новое' } },
      { opId: 'o10', entity: 'lease', action: 'delete', id, baseVersion: 1 },
      { opId: 'o11', entity: 'lease', action: 'create', id: uuid(), data: { ...OFFICE, entityId: r.id, name: 'Второй', termMonths: 6 } },
    ];
    const s3 = await sync(H, H.u.token, 'dev2', ops);
    expect(s3.results.map((x: any) => [x.opId, x.status, x.code])).toEqual([['o2', 'rejected', 'ID_TAKEN'], ['o3', 'rejected', 'VALIDATION'], ['o4', 'rejected', 'VALIDATION'], ['o5', 'rejected', 'VALIDATION'],
      ['o6', 'rejected', 'NOT_FOUND'], ['o7', 'rejected', 'NOT_FOUND'], ['o8', 'rejected', 'UNSUPPORTED'], ['o9', 'rejected', 'VALIDATION'], ['o10', 'rejected', 'VALIDATION'], ['o11', 'applied', undefined]]);
    const cur = await getL(H, r.id, id); expect(s3.results[7].entity).toEqual(cur); expect(s3.results[8].entity).toEqual(cur); expect(cur.name).toBe('Офис');
    expect(s3.results[9].entity).toMatchObject({ name: 'Второй', version: 1, initialLiability: expect.any(Number) });
    expect(s3.cursor).toBe(cB + 1);
    expect(ok(await H.c('GET', `/entities/${r.id}/leases`)).map((x: any) => x.name)).toEqual(['Офис', 'Второй']);
    const V = await member(H, 'viewer');
    const sv = await sync(H, V.token, 'v', [{ opId: 'v1', entity: 'lease', action: 'create', id: uuid(), data: { ...OFFICE, entityId: r.id } }]);
    expect(sv.results.map((x: any) => [x.status, x.code])).toEqual([['rejected', 'FORBIDDEN']]);
    const st = ok(await postL(H, r.id, '2026-02-28')); expect(st.entries.map((e: any) => e.label)).toEqual(['Признание аренды Офис', 'Признание аренды Второй', 'Аренда Офис 1', 'Аренда Второй 1']);
  });

  it('S05 видимость юрлиц: чужие договоры не видны в changes и sync; снимок — только владелец', async () => {
    const H = await hh('RUB'); const a = await ruCo(H, 'ООО А'); const b = await ruCo(H, 'ООО Б');
    const la = ok(await L(H, a.id, OFFICE), 201); const lb = ok(await L(H, b.id, { ...OFFICE, name: 'Б' }), 201);
    const E = await member(H, 'editor'); ok(await H.c('PUT', `/members/${E.id}/access`, { accounts: 'all', entities: [a.id] }));
    const ec = (m: string, p: string, x?: unknown) => req(E.token, m, H.H + p, x);
    const ech = ok(await ec('GET', '/changes?since=0')); expect(ech.changes.filter((x: any) => x.entity === 'lease').map((x: any) => x.id)).toEqual([la.id]);
    const c1 = ech.cursor; ok(await postL(H, b.id, '2026-03-31'));
    const e2 = ok(await ec('GET', `/changes?since=${c1}`)); expect(e2.changes.filter((x: any) => x.entity === 'lease')).toEqual([]);
    err(await ec('GET', `/snapshot?seq=${e2.cursor}`), 403, 'FORBIDDEN');                                // снимок — только владелец (ACCESS.md)
    const so = ok(await H.c('GET', `/snapshot?seq=${e2.cursor}`)); expect(so.leases.map((x: any) => x.id)).toEqual([la.id, lb.id]);
    const s = await sync(H, E.token, 'e', [{ opId: '1', entity: 'lease', action: 'create', id: uuid(), data: { ...OFFICE, entityId: b.id } },
      { opId: '2', entity: 'lease', action: 'update', id: lb.id, baseVersion: 1, data: {} }, { opId: '3', entity: 'lease', action: 'create', id: uuid(), data: { ...OFFICE, entityId: a.id, name: 'Е' } }]);
    expect(s.results.map((x: any) => [x.status, x.code, x.entity === null])).toEqual([['rejected', 'NOT_FOUND', true], ['rejected', 'VALIDATION', true], ['applied', undefined, false]]);
  });

  it('S06 снимок состояния: договор на прошлый seq; отмена изменения договора — VALIDATION', async () => {
    const H = await hh('RUB'); const r = await ruCo(H);
    const l = ok(await L(H, r.id, OFFICE), 201); const s1 = await cursor(H);
    ok(await postL(H, r.id, '2026-02-28')); const s2 = await cursor(H); const g2 = await getL(H, r.id, l.id);
    const l2 = ok(await L(H, r.id, { ...OFFICE, name: 'Второй' }), 201);
    ok(await modify(H, r.id, l.id, { date: '2026-02-28', payment: 1000, annualRate: '0', termMonths: 5 })); const s4 = await cursor(H);
    expect(ok(await H.c('GET', `/snapshot?seq=${s1 - 1}`)).leases).toEqual([]);
    expect(ok(await H.c('GET', `/snapshot?seq=${s1}`)).leases).toEqual([l]);
    expect(ok(await H.c('GET', `/snapshot?seq=${s2}`)).leases).toEqual([g2]);
    expect(ok(await H.c('GET', `/snapshot?seq=${s4}`)).leases).toEqual([await getL(H, r.id, l.id), l2]);
    for (const s of [s1, s2, s4]) err(await H.c('POST', '/undo', { seq: s }), 400, 'VALIDATION');
    expect(await cursor(H)).toBe(s4); expect((await getL(H, r.id, l.id)).version).toBe(3);
  });
});

describe('lease concurrency', () => {
  it('S07 одновременные проведения: каждая позиция — ровно один раз; одно изменение договора; номера проводок без пропусков', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const l = ok(await L(H, r.id, OFFICE), 201); const c0 = await cursor(H);
    const rs = await Promise.all(Array.from({ length: 10 }, () => postL(H, r.id, '2027-01-31')));
    for (const x of rs) expect(x.status, JSON.stringify(x.body)).toBe(200);
    const made = rs.flatMap(x => x.body.entries); expect(made).toHaveLength(13);
    expect(rs.filter(x => x.body.entries.length > 0)).toHaveLength(1);                                  // линеаризуемость: всё провёл один вызов
    const es = ok(await H.c('GET', `/entities/${r.id}/entries`)); expect(es).toHaveLength(13);
    expect(numbersOk(es)).toBe(true);
    const sc = ok(await H.c('GET', `/entities/${r.id}/leases/${l.id}/schedule`)); expect(new Set(sc.rows.map((x: any) => x.entryId)).size).toBe(12);
    expect(await getL(H, r.id, l.id)).toMatchObject({ version: 2, postedThrough: '2027-01-31' });
    const ch = await changes(H, c0); expect(ch.cursor).toBe(c0 + 1);
  });

  it('S08 одновременные модификации не теряются; одновременные создания — свои seq и version 1', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const l = ok(await L(H, r.id, { ...OFFICE, termMonths: 24 }), 201);
    ok(await postL(H, r.id, '2026-03-31')); const v0 = (await getL(H, r.id, l.id)).version; const c0 = await cursor(H);
    const pays = [50000, 60000, 70000, 80000, 90000, 110000, 120000, 130000];
    const rs = await Promise.all(pays.map(p => modify(H, r.id, l.id, { date: '2026-03-31', payment: p, annualRate: '12', termMonths: 24 })));
    for (const x of rs) expect(x.status, JSON.stringify(x.body)).toBe(200);
    expect(rs.map(x => x.body.version).sort((a: number, b: number) => a - b)).toEqual(pays.map((_, i) => v0 + 1 + i));
    for (const x of rs) expect(x.body.modifications).toHaveLength(x.body.version - v0);
    const g = await getL(H, r.id, l.id); expect(g.version).toBe(v0 + 8); expect(g.modifications.map((m: any) => m.payment).sort()).toEqual([...pays].sort());
    const ch = await changes(H, c0); expect(ch.cursor).toBe(c0 + 8); expect(ch.changes).toEqual([{ seq: c0 + 8, entity: 'lease', id: l.id, deleted: false, data: g }]);
    const es = ok(await H.c('GET', `/entities/${r.id}/entries`)); expect(numbersOk(es)).toBe(true);
    const c1 = await cursor(H);
    const cs = await Promise.all(Array.from({ length: 15 }, (_, i) => L(H, r.id, { ...OFFICE, name: `П${i}` })));
    for (const x of cs) expect(x.status, JSON.stringify(x.body)).toBe(201);
    expect(cs.every(x => x.body.version === 1)).toBe(true);
    const ch2 = await changes(H, c1); expect(ch2.cursor).toBe(c1 + 15);
    expect(ch2.changes.map((x: any) => x.seq)).toEqual(Array.from({ length: 15 }, (_, i) => c1 + 1 + i));
    expect(new Set(ch2.changes.map((x: any) => x.id))).toEqual(new Set(cs.map(x => x.body.id)));
    expect(ok(await H.c('GET', `/entities/${r.id}/leases`)).map((x: any) => x.id)).toEqual([l.id, ...ch2.changes.map((x: any) => x.id)]);   // порядок создания = порядок seq
  });

  it('S09 одновременные повторы одной sync-операции и одного Idempotency-Key: ровно одно выполнение', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const id = uuid(); const c0 = await cursor(H);
    const op = { opId: 'same', entity: 'lease', action: 'create', id, data: { ...OFFICE, entityId: r.id } };
    const rs = await Promise.all(Array.from({ length: 8 }, () => req(H.u.token, 'POST', H.H + '/sync', { clientId: 'phone', ops: [op] })));
    for (const x of rs) { expect(x.status).toBe(200); expect(x.body.results).toEqual(rs[0].body.results); }
    expect(rs[0].body.results[0].status).toBe('applied');
    expect(ok(await H.c('GET', `/entities/${r.id}/leases`))).toHaveLength(1); expect(await cursor(H)).toBe(c0 + 1);
    const k = `post-${uuid()}`; const P = (key: string, through = '2026-06-30') => reqH(H.u.token, 'POST', `${H.H}/entities/${r.id}/leases/post`, { through }, { 'Idempotency-Key': key });
    const ks = await Promise.all(Array.from({ length: 6 }, () => P(k)));
    const done = ks.filter(x => x.status === 200); expect(done.length).toBeGreaterThan(0);
    for (const x of ks) expect([200, 409]).toContain(x.status);
    for (const x of ks.filter(y => y.status === 409)) expect(x.body.error.code).toBe('IDEMPOTENCY_IN_PROGRESS');
    for (const x of done) expect(x.body).toEqual(done[0].body);
    expect(done[0].body.entries).toHaveLength(6);
    const again = await P(k); expect(again.status).toBe(200); expect(again.body).toEqual(done[0].body);
    err(await P(k, '2026-07-31'), 422, 'IDEMPOTENCY_MISMATCH');
    expect(ok(await H.c('GET', `/entities/${r.id}/entries`))).toHaveLength(6); expect(await cursor(H)).toBe(c0 + 2);
    const mk = `mod-${uuid()}`; const M = () => reqH(H.u.token, 'POST', `${H.H}/entities/${r.id}/leases/${id}/modify`, { date: '2026-06-30', payment: 1, annualRate: '1', termMonths: 9 }, { 'Idempotency-Key': mk });
    const m1 = await M(); expect(m1.status).toBe(200); const m2 = await M(); expect(m2.body).toEqual(m1.body);
    expect((await getL(H, r.id, id)).modifications).toHaveLength(1); expect(await cursor(H)).toBe(c0 + 3);
  });
});

describe('lease backup and data', () => {
  it('S10 резервная копия: version и postedThrough; восстановление — новые изменения create', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const l = ok(await L(H, r.id, OFFICE), 201);
    ok(await postL(H, r.id, '2026-03-31')); ok(await modify(H, r.id, l.id, { date: '2026-03-31', payment: 90000, annualRate: '11', termMonths: 15 }));
    ok(await L(H, r.id, { ...OFFICE, name: 'Новый' }), 201);
    const bk = ok(await H.c('GET', '/backup'));
    expect(bk.leases.map((x: any) => [x.name, x.version, x.postedThrough])).toEqual([['Офис', 3, '2026-03-31'], ['Новый', 1, null]]);
    const u2 = await member(H, 'viewer'); const hr = ok(await req(u2.token, 'POST', '/api/households/restore', bk), 201);
    const H2 = { c: (m: string, p: string, x?: unknown) => req(u2.token, m, `/api/households/${hr.id}${p}`, x) };
    const r2 = ok(await H2.c('GET', '/entities')).find((e: any) => e.name === 'ООО Аренда');
    const ls = ok(await H2.c('GET', `/entities/${r2.id}/leases`));
    expect(ls.map((x: any) => [x.name, x.version, x.postedThrough, x.modifications.length])).toEqual([['Офис', 1, '2026-03-31', 1], ['Новый', 1, null, 0]]);
    const ch = ok(await H2.c('GET', '/changes?since=0')).changes.filter((x: any) => x.entity === 'lease');
    expect(ch.map((x: any) => x.data)).toEqual(ls);
    const au = ok(await H2.c('GET', '/audit?after=0&limit=1000')).entries.filter((e: any) => e.entity === 'lease');
    expect(au.map((e: any) => [e.action, e.before, e.after])).toEqual(ls.map((x: any) => ['create', null, x]));
    expect(ok(await H2.c('POST', `/entities/${r2.id}/leases/post`, { through: '2026-04-30' })).entries.map((e: any) => e.label)).toEqual(['Признание аренды Новый', 'Аренда Новый 1', 'Аренда Новый 2', 'Аренда Офис 3', 'Аренда Новый 3']);
    expect(ok(await H2.c('GET', `/entities/${r2.id}/leases`)).map((x: any) => [x.version, x.postedThrough])).toEqual([[2, '2026-04-30'], [2, '2026-04-30']]);
  });
});
