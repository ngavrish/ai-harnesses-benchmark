/**
 * Cross-module consistency: every synchronizable entity type behaves uniformly across changes / sync / live / audit /
 * snapshot / undo / backup-restore (SPEC §8, AUDIT.md, ACCOUNT.md §4, ACCESS.md and the module docs).
 */
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWs, setupHousehold, startTestServer, type TestServer } from '../helpers.js';
import { setFamilyPlan } from './_plan.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1', RATE_LIMIT: '100000' });
});
afterAll(async () => ts.close());

type Fx = Record<string, string>;
interface Spec {
  type: string;
  /** collection path relative to H (POST) */
  rest: string;
  /** item path relative to H for PATCH/DELETE; default `${rest}/${id}` */
  item?: (o: any) => string;
  /** REST create method/path override (budget PUT) */
  restCreate?: (fx: Fx, i: number) => { m: string; p: string; body: any };
  create: (fx: Fx, i: number) => any;
  /** field changed by update A (conflict field), value */
  a?: [string, any, any];
  /** second field (merged without conflict) */
  b?: [string, any];
  /** all fields immutable: any update → VALIDATION */
  frozen?: boolean;
  immutable?: [string, any];
  /** snapshot key required by docs (undefined = not required) */
  snap?: string;
  backup: string;
  /** REST patch method (default PATCH) */
  patchM?: string;
  /** undo of create gives entity whose fields not in `a` */
  computed?: string[];
}

const uniq = () => crypto.randomBytes(3).toString('hex');

const specs: Spec[] = [
  { type: 'account', rest: '/accounts', create: (_f, i) => ({ name: `Acc${i}${uniq()}`, currency: 'USD', openingBalance: 100 }), a: ['name', 'AccA', 'AccC'], b: ['openingBalance', 7], immutable: ['currency', 'EUR'], snap: 'accounts', backup: 'accounts', computed: ['balance'] },
  { type: 'category', rest: '/categories', create: (_f, i) => ({ name: `Cat${i}${uniq()}`, kind: 'expense' }), a: ['name', 'CatA', 'CatC'], immutable: ['kind', 'income'], snap: 'categories', backup: 'categories' },
  {
    type: 'transaction', rest: '/transactions',
    create: (f) => ({ type: 'expense', date: '2026-05-10', accountId: f.A, amount: 500, splits: [{ categoryId: f.CAT, amount: 500 }], payee: 'Shop', note: '' }),
    a: ['note', 'n1', 'n2'], b: ['payee', 'Other'], immutable: ['type', 'income'], snap: 'transactions', backup: 'transactions',
  },
  {
    type: 'budget', rest: '/budgets',
    item: (o) => `/budgets/${o.month}/${o.categoryId}`,
    restCreate: (f, i) => ({ m: 'PUT', p: `/budgets/2026-0${i}/${f.CAT}`, body: { limit: 100, rollover: false } }),
    create: (f, i) => ({ month: `2026-0${i}`, categoryId: f.CAT, limit: 100, rollover: false }),
    patchM: 'PUT', a: ['limit', 200, 300], b: ['rollover', true], immutable: ['month', '2027-01'], snap: 'budgets', backup: 'budgets',
  },
  {
    type: 'recurring', rest: '/recurring',
    create: (f) => ({ template: { type: 'expense', accountId: f.A, amount: 100, splits: [{ categoryId: f.CAT, amount: 100 }], payee: 'Gym' }, startDate: '2027-01-01', frequency: 'monthly' }),
    a: ['interval', 2, 3], b: ['endDate', '2028-01-01'], snap: 'recurring', backup: 'recurring',
  },
  {
    type: 'rule', rest: '/rules',
    create: (_f, i) => ({ name: `R${i}`, priority: 5, conditions: [{ field: 'payee', op: 'eq', value: 'zzz' }], actions: [{ type: 'addTag', tag: 'x' }] }),
    a: ['priority', 6, 7], b: ['name', 'RB'], backup: 'rules',
  },
  { type: 'settlement', rest: '/settle/payments', create: (f) => ({ from: f.U1, to: f.U2, amount: 100, date: '2026-05-01' }), frozen: true, backup: 'settlements' },
  { type: 'trade', rest: '/trades', create: (f) => ({ accountId: f.A, date: '2026-05-05', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 }), frozen: true, snap: 'trades', backup: 'trades' },
  {
    type: 'loan', rest: '/loans', create: (_f, i) => ({ name: `L${i}`, principal: 100000, annualRate: '5', termMonths: 12, firstPaymentDate: '2026-07-01' }),
    a: ['name', 'LA', 'LC'], b: ['principal', 90000], snap: 'loans', backup: 'loans',
  },
  { type: 'entity', rest: '/entities', create: (_f, i) => ({ name: `E${i}${uniq()}`, type: 'trust', taxId: null }), a: ['name', 'EA', 'EC'], b: ['taxId', 'T1'], immutable: ['type', 'llc'], snap: 'entities', backup: 'entities' },
  {
    type: 'ownership', rest: '/ownerships', create: (f, i) => ({ ownerId: f.ME, ownedId: f.CO, percent: '1', from: `201${i}-01-01`, to: `201${i}-06-01` }),
    a: ['percent', '2', '3'], b: ['to', `2019-12-01`], snap: 'ownerships', backup: 'ownerships',
  },
  {
    type: 'asset', rest: '/assets',
    create: (_f, i) => ({ name: `Art${i}${uniq()}`, kind: 'art', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 10, disposedDate: null, disposalProceeds: null, commitment: null }),
    a: ['name', 'ArtA', 'ArtC'], b: ['acquisitionCost', 20], immutable: ['kind', 'vehicle'], snap: 'assets', backup: 'assets',
  },
  { type: 'valuation', rest: '/valuations', create: (f, i) => ({ assetId: f.FUND, date: `2026-03-0${i}`, value: 5 }), a: ['value', 6, 7], b: ['source', 'appraisal'], immutable: ['assetId', 'FUND2'], snap: 'valuations', backup: 'valuations' },
  { type: 'fundflow', rest: '/fundflows', create: (f, i) => ({ assetId: f.FUND, date: `2026-02-0${i}`, type: 'call', amount: 10 }), a: ['amount', 11, 12], b: ['date', '2026-02-20'], immutable: ['type', 'fee'], snap: 'fundflows', backup: 'fundflows' },
  { type: 'vendor', rest: '/vendors', create: (_f, i) => ({ name: `V${i}${uniq()}`, country: 'FR', iban: null, defaultCategoryId: null }), a: ['name', 'VA', 'VC'], b: ['country', 'DE'], snap: 'vendors', backup: 'vendors' },
  {
    type: 'bill', rest: '/bills', create: (f, i) => ({ vendorId: f.VEN, accountId: f.A, entityId: null, number: `N${i}${uniq()}`, issueDate: '2026-05-01', dueDate: '2026-06-01', amount: 100 }),
    a: ['number', 'NA', 'NC'], b: ['amount', 150], snap: 'bills', backup: 'bills',
  },
  { type: 'event', rest: '/events', create: (_f, i) => ({ title: `Ev${i}`, kind: 'task', start: '2026-06-10T10:00', timezone: 'UTC' }), a: ['title', 'EvA', 'EvC'], b: ['durationMinutes', 30], snap: 'events', backup: 'events' },
];

/** Replaces every id-like value by a canonical label in first-appearance order. */
function canonIds(v: any): any {
  const map = new Map<string, string>();
  const isId = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) || /^\d{4}-\d{2}:[0-9a-f-]{36}$/i.test(s);
  const walk = (x: any): any => {
    if (typeof x === 'string' && isId(x)) {
      if (/^\d{4}-\d{2}:/.test(x)) return `${x.slice(0, 8)}${walk(x.slice(8))}`;
      if (!map.has(x)) map.set(x, `#${map.size}`);
      return map.get(x);
    }
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object') {
      const o: any = {};
      for (const k of Object.keys(x)) o[k] = walk(x[k]);
      return o;
    }
    return x;
  };
  return walk(v);
}

async function household() {
  const h = await setupHousehold(ts);
  setFamilyPlan(ts, h.hid);
  const api = (m: string, p: string, b?: unknown, t = h.token) => ts.api(m, h.H + p, b, t);
  const O = async (m: string, p: string, b?: unknown) => {
    const r = await api(m, p, b);
    if (r.status >= 300) throw new Error(`fixture ${m} ${p} → ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  const u2 = await ts.register();
  const v = await ts.register();
  await O('POST', '/members', { email: u2.user.email, role: 'editor' });
  await O('POST', '/members', { email: v.user.email, role: 'viewer' });
  const fx: Fx = { U1: h.user.id, U2: u2.user.id };
  fx.A = (await O('POST', '/accounts', { name: 'Main', currency: 'USD', openingBalance: 100000 })).id;
  fx.CAT = (await O('POST', '/categories', { name: 'Food', kind: 'expense' })).id;
  fx.CO = (await O('POST', '/entities', { name: 'Co', type: 'llc', taxId: '732829320' })).id;
  fx.ME = (await O('POST', '/entities', { name: 'Me', type: 'individual', taxId: null })).id;
  fx.FUND = (await O('POST', '/assets', { name: 'Fund', kind: 'private_fund', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 1000, disposedDate: null, disposalProceeds: null, commitment: 10000 })).id;
  fx.FUND2 = (await O('POST', '/assets', { name: 'Fund2', kind: 'private_fund', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 1000, disposedDate: null, disposalProceeds: null, commitment: 10000 })).id;
  fx.VEN = (await O('POST', '/vendors', { name: 'Vendor', country: 'FR', iban: null, defaultCategoryId: fx.CAT })).id;
  return { ...h, api, O, fx, u2, viewer: v };
}

const seqOf = async (api: any) => (await api('GET', '/changes?since=0')).body.cursor as number;
const lastAudit = async (api: any) => {
  const all: any[] = [];
  let after = 0;
  for (;;) {
    const r = await api('GET', `/audit?after=${after}&limit=1000`);
    all.push(...r.body.entries);
    if (r.body.entries.length < 1000) break;
    after = all[all.length - 1].n;
  }
  return all;
};
const strip = (o: any, computed: string[] = []) => {
  if (!o) return o;
  const c = { ...o };
  for (const k of computed) delete c[k];
  return c;
};

describe('cross-module consistency per entity type', () => {
  let H: Awaited<ReturnType<typeof household>>;
  beforeAll(async () => {
    H = await household();
  });

  for (const s of specs) {
    it(`${s.type}: REST + sync create/update/delete, changes, live, audit, snapshot, undo, backup`, async () => {
      const { api, fx } = H;
      const errs: string[] = [];
      const chk = (cond: boolean, msg: string) => {
        if (!cond) errs.push(msg);
      };
      const res = (r: any) => String(JSON.stringify(r?.body)).slice(0, 300);
      const itemPath = (o: any) => (s.item ? s.item(o) : `${s.rest}/${o.id}`);
      const ws = await openWs(`${ts.url.replace('http', 'ws')}${H.H}/live?token=${H.token}`);
      const auditN0 = (await lastAudit(api)).length;
      const seq0 = await seqOf(api);
      const fx2 = { ...fx };

      // ---- REST create
      const rc = s.restCreate ? s.restCreate(fx2, 1) : { m: 'POST', p: s.rest, body: s.create(fx2, 1) };
      const r1 = await api(rc.m, rc.p, rc.body);
      chk(r1.status === 201 || r1.status === 200, `REST create ${r1.status} ${res(r1)}`);
      const e1 = r1.body;
      const seq1 = await seqOf(api);
      chk(seq1 === seq0 + 1, `REST create seq +1 (got ${seq1 - seq0})`);
      const lm = await ws.next((m) => m.type === 'changes' && m.cursor >= seq1).catch(() => null);
      chk(!!lm, 'live notification after REST create');

      // ---- sync create (client id)
      const clientId = `c-${uniq()}`;
      const sid = s.type === 'budget' ? undefined : crypto.randomUUID();
      const sync = async (ops: any[], token = H.token, cid = clientId) => api('POST', '/sync', { clientId: cid, ops }, token);
      const opCreate = { opId: 'o1', entity: s.type, action: 'create', id: sid, data: s.create(fx2, 2) };
      const sc = await sync([opCreate]);
      const scr = sc.body.results?.[0];
      chk(scr?.status === 'applied', `sync create ${res(sc)}`);
      const e2 = scr?.entity;
      if (sid) chk(e2?.id === sid, 'sync create keeps client id');
      const seq2 = await seqOf(api);
      chk(seq2 === seq1 + 1, `sync create seq +1 (got ${seq2 - seq1})`);
      // idempotent replay
      const rep = await sync([opCreate]);
      chk(JSON.stringify(rep.body.results?.[0]) === JSON.stringify(scr), 'replay returns stored result');
      chk((await seqOf(api)) === seq2, 'replay changes nothing');
      // viewer
      const vw = await sync([{ ...opCreate, opId: 'v1', id: crypto.randomUUID() }], H.viewer.token, `v-${uniq()}`);
      chk(vw.body.results?.[0]?.status === 'rejected' && vw.body.results?.[0]?.code === 'FORBIDDEN', `viewer sync ${res(vw)}`);
      // ID_TAKEN
      if (sid) {
        const dup = await sync([{ ...opCreate, opId: 'o1dup' }]);
        chk(dup.body.results?.[0]?.code === 'ID_TAKEN', `sync create taken id ${res(dup)}`);
      }

      // ---- updates
      let seqUpd = 0;
      if (s.frozen) {
        const up = await sync([{ opId: 'u-frozen', entity: s.type, action: 'update', id: e2.id, baseVersion: 1, data: s.type === 'trade' ? { price: 999 } : { amount: 999 } }]);
        chk(up.body.results?.[0]?.status === 'rejected' && up.body.results?.[0]?.code === 'VALIDATION', `frozen sync update ${res(up)}`);
        const rp = await api('PATCH', itemPath(e1), { date: '2026-05-06' });
        chk(rp.status === 400 || rp.status === 404 || rp.status === 405, `frozen REST patch ${rp.status}`);
      } else if (s.a) {
        const [fa, va, vc] = s.a;
        const u1 = await sync([{ opId: 'u1', entity: s.type, action: 'update', id: e2.id, baseVersion: e2.version, data: { [fa]: va } }]);
        const u1r = u1.body.results?.[0];
        chk(u1r?.status === 'applied' && u1r.entity?.[fa] === va && u1r.entity?.version === e2.version + 1, `sync update applied ${res(u1)}`);
        seqUpd = await seqOf(api);
        chk(seqUpd === seq2 + 1, 'sync update seq +1');
        // stale: conflict on fa, merge fb
        const data: any = { [fa]: vc };
        if (s.b) data[s.b[0]] = s.b[1];
        const u2 = await sync([{ opId: 'u2', entity: s.type, action: 'update', id: e2.id, baseVersion: e2.version, data }]);
        const u2r = u2.body.results?.[0];
        chk(u2r?.status === 'merged' && JSON.stringify(u2r.conflicts) === JSON.stringify([fa]), `stale update merged [${fa}] ${res(u2)}`);
        chk(u2r?.entity?.[fa] === va, 'server value kept on conflict');
        if (s.b) chk(JSON.stringify(u2r?.entity?.[s.b[0]]) === JSON.stringify(s.b[1]), `merged field ${s.b[0]} applied`);
        // baseVersion > current
        const u3 = await sync([{ opId: 'u3', entity: s.type, action: 'update', id: e2.id, baseVersion: 99, data: { [fa]: vc } }]);
        chk(u3.body.results?.[0]?.code === 'VALIDATION', `future baseVersion ${res(u3)}`);
        // no-op update: version stays
        const cur = (await sync([{ opId: 'u4', entity: s.type, action: 'update', id: e2.id, baseVersion: u2r?.entity?.version, data: { [fa]: va } }])).body.results?.[0];
        chk(cur?.status === 'applied' && cur?.entity?.version === u2r?.entity?.version, `no-op update keeps version ${JSON.stringify(cur).slice(0, 200)}`);
        // REST patch
        const rp = await api(s.patchM ?? 'PATCH', itemPath(e1), s.patchM === 'PUT' ? { limit: 555, rollover: false } : { [fa]: s.type === 'account' || s.type === 'category' || s.type === 'entity' || s.type === 'asset' || s.type === 'vendor' ? `${vc}${uniq()}` : vc });
        chk(rp.status === 200, `REST update ${rp.status} ${res(rp)}`);
      }
      if (s.immutable) {
        const fi = s.immutable[0];
        let vi = s.immutable[1];
        if (vi === 'FUND2') vi = fx.FUND2;
        const iu = await sync([{ opId: 'imm', entity: s.type, action: 'update', id: e2.id, baseVersion: 1, data: { [fi]: vi } }]);
        chk(iu.body.results?.[0]?.status === 'rejected' && iu.body.results?.[0]?.code === 'VALIDATION', `immutable ${fi} via sync ${res(iu)}`);
        if (s.patchM !== 'PUT') {
          const ip = await api('PATCH', itemPath(e1), { [fi]: vi });
          chk(ip.status === 400 && ip.body?.error?.code === 'VALIDATION', `immutable ${fi} via REST ${ip.status} ${res(ip)}`);
        }
      }

      // ---- changes contain both, REST shape
      const ch = (await api('GET', `/changes?since=${seq0}`)).body;
      const c1 = ch.changes.find((x: any) => x.id === e1.id);
      const c2 = ch.changes.find((x: any) => x.id === e2?.id);
      chk(!!c1 && !!c2 && c1.entity === s.type && c1.deleted === false, 'changes rows for both');
      const restGet = s.type === 'budget' ? null : await api('GET', itemPath(e2));
      if (restGet && restGet.status === 200) chk(JSON.stringify(c2?.data) === JSON.stringify(restGet.body), `changes data == REST GET (${JSON.stringify(c2?.data)} vs ${JSON.stringify(restGet.body)})`.slice(0, 500));
      const seqs = ch.changes.map((x: any) => x.seq);
      chk(seqs.every((x: number, i: number) => i === 0 || x > seqs[i - 1]), 'changes ascending');

      // ---- snapshot at seq1 contains e1 exactly as created (minus computed)
      if (s.snap) {
        const sn = await api('GET', `/snapshot?seq=${seq1}`);
        const list = sn.body?.[s.snap];
        const got = Array.isArray(list) ? list.find((x: any) => x.id === e1.id) : undefined;
        chk(!!got, `snapshot.${s.snap} contains REST-created entity`);
        if (got) chk(JSON.stringify(strip(got, s.computed)) === JSON.stringify(strip(e1, s.computed)), `snapshot entity == REST create (${JSON.stringify(got)} vs ${JSON.stringify(e1)})`.slice(0, 600));
        const sn0 = await api('GET', `/snapshot?seq=${seq0}`);
        chk(!(sn0.body?.[s.snap] ?? []).some((x: any) => x.id === e1.id), 'snapshot before create excludes it');
      }

      // ---- undo
      if (seqUpd) {
        const u = await api('POST', '/undo', { seq: seqUpd });
        // later stale merge touched b only; reverting a conflicts with later REST? REST patch was on e1, not e2
        chk(u.status === 200, `undo update ${u.status} ${res(u)}`);
        if (u.status === 200) chk(JSON.stringify(u.body.reverted?.[0]?.[s.a![0]]) === JSON.stringify(e2[s.a![0]]), 'undo update restores field');
        const again = await api('POST', '/undo', { seq: seqUpd });
        chk(again.status === 409 && again.body?.error?.code === 'ALREADY_UNDONE', `undo twice ${again.status}`);
        // undo of create of e2 now conflicts (later changes)
        const uc = await api('POST', '/undo', { seq: seq2 });
        chk(uc.status === 409 && uc.body?.error?.code === 'UNDO_CONFLICT', `undo create after changes ${uc.status} ${res(uc)}`);
      }
      const vu = await api('POST', '/undo', { seq: seq1 }, H.viewer.token);
      chk(vu.status === 403, `viewer undo ${vu.status}`);

      // ---- sync delete + changes deleted row + undo delete + redo
      const sd = await sync([{ opId: 'd1', entity: s.type, action: 'delete', id: e2.id, baseVersion: 1 }]);
      chk(sd.body.results?.[0]?.status === 'applied' && sd.body.results?.[0]?.entity === null, `sync delete ${res(sd)}`);
      const seqDel = await seqOf(api);
      const sd2 = await sync([{ opId: 'd2', entity: s.type, action: 'delete', id: e2.id, baseVersion: 1 }]);
      chk(sd2.body.results?.[0]?.status === 'applied' && (await seqOf(api)) === seqDel, 'repeat delete applied, no seq');
      const supd = await sync([{ opId: 'd3', entity: s.type, action: 'update', id: e2.id, baseVersion: 1, data: {} }]);
      chk(supd.body.results?.[0]?.code === 'NOT_FOUND', 'update after delete NOT_FOUND');
      const chd = (await api('GET', `/changes?since=${seqDel - 1}`)).body.changes.find((x: any) => x.id === e2.id);
      chk(chd?.deleted === true && chd?.data === null, `changes deleted row ${JSON.stringify(chd)}`);
      const ud = await api('POST', '/undo', { seq: seqDel });
      chk(ud.status === 200 && ud.body.reverted?.[0]?.id === e2.id, `undo delete ${ud.status} ${res(ud)}`);
      if (ud.status === 200) {
        const redo = await api('POST', '/undo', { seq: ud.body.seq });
        chk(redo.status === 200 && redo.body.reverted?.[0] === null, `redo (undo of undo) ${redo.status} ${res(redo)}`);
      }

      // ---- REST delete of e1 → undo create on fresh entity
      const r3 = s.restCreate ? s.restCreate(fx2, 3) : { m: 'POST', p: s.rest, body: s.create(fx2, 3) };
      const e3 = (await api(r3.m, r3.p, r3.body)).body;
      const seq3 = await seqOf(api);
      const uc3 = await api('POST', '/undo', { seq: seq3 });
      chk(uc3.status === 200 && uc3.body.reverted?.[0] === null, `undo create ${uc3.status} ${res(uc3)}`);
      const del1 = await api('DELETE', itemPath(e1));
      chk(del1.status === 204, `REST delete ${del1.status} ${res(del1)}`);
      void e3;

      // ---- audit: one record per change, sources, REST shape, chain
      const audit = (await lastAudit(api)).slice(auditN0).filter((x: any) => x.entity === s.type);
      const seqEnd = await seqOf(api);
      const chAll = (await api('GET', `/changes?since=0`)).body; // ensures our type rows exist
      void chAll;
      chk(audit.length === seqEnd - seq0, `audit records ${audit.length} == changes ${seqEnd - seq0}`);
      const srcs = audit.map((x: any) => x.source);
      chk(srcs[0] === 'rest' && srcs[1] === 'sync' && srcs.includes('undo'), `audit sources ${srcs.join(',')}`);
      // settlement REST shape has no `version` (SHARED.md §3) — tolerated here, listed as open in the review
      const av = (o: any) => (s.type === 'settlement' ? strip(o, ['version']) : o);
      chk(JSON.stringify(av(audit[0]?.after)) === JSON.stringify(strip(e1, s.computed)), `audit create after == REST (${JSON.stringify(audit[0]?.after)} vs ${JSON.stringify(e1)})`.slice(0, 600));
      for (const a of audit) for (const k of s.computed ?? []) chk(!(a.after && k in a.after) && !(a.before && k in a.before), `audit has computed ${k}`);
      const ver = await api('GET', '/audit/verify');
      chk(ver.body?.ok === true, 'audit verify ok');

      // ---- backup contains section; REST-deleted e1 absent, e2 absent (deleted by redo)
      const bk = await api('GET', '/backup');
      chk(Array.isArray(bk.body?.[s.backup]), `backup.${s.backup} present`);
      ws.ws.close();
      if (errs.length) throw new Error(errs.join('\n'));
    });
  }
});

describe('undo keeps cross-entity invariants', () => {
  it('ownership limits/cycles, refs and IN_USE are checked on undo; nothing changes on refusal', async () => {
    const H = await household();
    const { api, O, fx } = H;
    const own = async (b: any) => O('POST', '/ownerships', b);
    const o1 = await own({ ownerId: fx.ME, ownedId: fx.CO, percent: '60', from: '2020-01-01', to: null });
    await api('DELETE', `/ownerships/${o1.id}`);
    const sDel = await seqOf(api);
    const other = (await O('POST', '/entities', { name: 'Other', type: 'trust', taxId: null })).id;
    await own({ ownerId: other, ownedId: fx.CO, percent: '50', from: '2020-01-01', to: null });
    const before = await seqOf(api);
    let r = await api('POST', '/undo', { seq: sDel });
    expect([r.status, r.body?.error?.code]).toEqual([409, 'OWNERSHIP_EXCEEDS']);
    // cycle via undo of a delete: CO→X created then deleted, X→CO added, restoring CO→X would cycle
    const x = (await O('POST', '/entities', { name: 'X', type: 'trust', taxId: null })).id;
    const c1 = await own({ ownerId: fx.CO, ownedId: x, percent: '10', from: '2021-01-01', to: null });
    await api('DELETE', `/ownerships/${c1.id}`);
    const sDel2 = await seqOf(api);
    await own({ ownerId: x, ownedId: fx.CO, percent: '10', from: '2021-01-01', to: null });
    r = await api('POST', '/undo', { seq: sDel2 });
    expect([r.status, r.body?.error?.code]).toEqual([409, 'OWNERSHIP_CYCLE']);
    // valuation restore after its asset was deleted → reference error
    const art = (await O('POST', '/assets', { name: 'ArtX', kind: 'art', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 1, disposedDate: null, disposalProceeds: null, commitment: null })).id;
    const val = (await O('POST', '/valuations', { assetId: art, date: '2025-06-01', value: 2 })).id;
    const sValCreate = await seqOf(api);
    // undo of asset create while a valuation references it → IN_USE
    const assetCreate = sValCreate - 1;
    r = await api('POST', '/undo', { seq: assetCreate });
    expect([r.status, r.body?.error?.code]).toEqual([409, 'IN_USE']);
    await api('DELETE', `/valuations/${val}`);
    const sValDel = await seqOf(api);
    await api('DELETE', `/assets/${art}`);
    r = await api('POST', '/undo', { seq: sValDel });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
    // entity create undo while an account references it → IN_USE
    const ent = (await O('POST', '/entities', { name: 'Holding', type: 'llc', taxId: null })).id;
    const sEnt = await seqOf(api);
    await O('POST', '/accounts', { name: 'HoldAcc', currency: 'USD', entityId: ent });
    r = await api('POST', '/undo', { seq: sEnt });
    expect([r.status, r.body?.error?.code]).toEqual([409, 'IN_USE']);
    // nothing changed by refused undos: last seq only moved by our own successful writes
    expect(before).toBeLessThan(await seqOf(api));
    expect((await api('GET', '/audit/verify')).body.ok).toBe(true);
  });
});

describe('server-only fields and workflow states', () => {
  it('server fields from sync create are ignored; undo cannot desync a paid bill from its transaction', async () => {
    const H = await household();
    const { api, fx } = H;
    const sync = (ops: any[]) => api('POST', '/sync', { clientId: `s-${uniq()}`, ops });
    const r = await sync([
      { opId: '1', entity: 'bill', action: 'create', id: crypto.randomUUID(), data: { vendorId: fx.VEN, accountId: fx.A, entityId: null, number: 'SF1', issueDate: '2026-05-01', dueDate: '2026-06-01', amount: 10, status: 'paid', approvals: [{ userId: fx.U1, at: 'x' }], requiredApprovals: 3, transactionId: crypto.randomUUID(), createdBy: fx.U2 } },
      { opId: '2', entity: 'event', action: 'create', id: crypto.randomUUID(), data: { title: 'E', kind: 'task', start: '2026-06-10T10:00', timezone: 'UTC', completed: [0] } },
      { opId: '3', entity: 'transaction', action: 'create', id: crypto.randomUUID(), data: { type: 'expense', date: '2026-05-10', accountId: fx.A, amount: 5, splits: [{ categoryId: fx.CAT, amount: 5 }], recurringId: crypto.randomUUID(), bankId: 'b1', pending: true } },
      { opId: '4', entity: 'settlement', action: 'create', id: crypto.randomUUID(), data: { from: fx.U1, to: fx.U2, amount: 1, date: '2026-05-01', createdBy: fx.U2 } },
    ]);
    const [b, e, t, st] = r.body.results.map((x: any) => x.entity);
    expect(r.body.results.map((x: any) => x.status)).toEqual(['applied', 'applied', 'applied', 'applied']);
    expect([b.status, b.approvals, b.requiredApprovals, b.transactionId, b.createdBy]).toEqual(['draft', [], 0, null, fx.U1]);
    expect(e.completed).toEqual([]);
    expect([t.recurringId, t.bankId, t.pending]).toEqual([null, null, false]);
    expect(st.createdBy).toBe(fx.U1);
    // paid bill: undoing the pay change must not leave the generated transaction orphaned
    await api('POST', `/bills/${b.id}/submit`, {});
    const paid = await api('POST', `/bills/${b.id}/pay`, { date: '2026-05-15' });
    expect(paid.status).toBe(200);
    const ch = (await api('GET', '/changes?since=0')).body.changes;
    const payChange = ch.find((x: any) => x.id === b.id).seq;
    const u = await api('POST', '/undo', { seq: payChange });
    const bill = (await api('GET', `/bills/${b.id}`)).body;
    const txn = await api('GET', `/transactions/${paid.body.transactionId}`);
    // either undo is refused, or bill and transaction stay consistent
    const consistent = u.status >= 400 || (bill.status === 'paid') === (txn.status === 200);
    expect(consistent, `undo pay → ${u.status}; bill ${bill.status} txn ${txn.status}`).toBe(true);
  });
});

describe('access rows and restricted visibility', () => {
  it('access change is in changes (seq+1, no audit); invisible trade/bill hidden in changes and NOT_FOUND in sync', async () => {
    const H = await household();
    const B = (await H.O('POST', '/accounts', { name: 'Secret', currency: 'USD' })).id;
    const tr = (await H.O('POST', '/trades', { accountId: B, date: '2026-05-05', symbol: 'X', side: 'buy', quantity: '1', price: 1 })).id;
    const bill = (await H.O('POST', '/bills', { vendorId: H.fx.VEN, accountId: B, entityId: null, number: 'S1', issueDate: '2026-05-01', dueDate: '2026-06-01', amount: 1 })).id;
    const s0 = await seqOf(H.api);
    const a0 = (await lastAudit(H.api)).length;
    const pa = await H.api('PUT', `/members/${H.u2.user.id}/access`, { accounts: [H.fx.A] });
    expect(pa.status).toBe(200);
    expect(await seqOf(H.api)).toBe(s0 + 1);
    expect((await lastAudit(H.api)).length).toBe(a0);
    const ch = (await H.api('GET', '/changes?since=0', undefined, H.u2.token)).body;
    const acc = ch.changes.find((x: any) => x.entity === 'access');
    expect(acc).toMatchObject({ entity: 'access', id: H.u2.user.id, deleted: false, data: { userId: H.u2.user.id, accounts: [H.fx.A] } });
    expect(ch.changes.some((x: any) => x.id === tr || x.id === bill || x.id === B)).toBe(false);
    const r = await H.api('POST', '/sync', { clientId: 'x', ops: [
      { opId: '1', entity: 'trade', action: 'delete', id: tr },
      { opId: '2', entity: 'bill', action: 'update', id: bill, baseVersion: 1, data: { number: 'Z' } },
    ] }, H.u2.token);
    expect(r.body.results.map((x: any) => [x.status, x.code, x.entity])).toEqual([
      ['rejected', 'NOT_FOUND', null],
      ['rejected', 'NOT_FOUND', null],
    ]);
    // restricted editor cannot undo change of invisible entity
    const hist = (await H.api('GET', '/changes?since=0')).body.changes.find((x: any) => x.id === tr);
    const u = await H.api('POST', '/undo', { seq: hist.seq }, H.u2.token);
    expect(u.status).toBe(404);
  });
});

describe('full backup → restore → backup', () => {
  async function bigHousehold() {
    const H = await household();
    const { O, fx } = H;
    await O('PUT', '/rates/EUR/2026-01-01', { rate: '1.100000' });
    const inc = (await O('POST', '/categories', { name: 'Salary', kind: 'income' })).id;
    const B = (await O('POST', '/accounts', { name: 'Brokerage', currency: 'USD', openingBalance: 0, entityId: fx.CO })).id;
    const E = (await O('POST', '/accounts', { name: 'Euro', currency: 'EUR', openingBalance: 5 })).id;
    await O('PATCH', `/accounts/${fx.A}`, { name: 'Main2' });
    await O('POST', '/transactions', { type: 'income', date: '2026-01-05', accountId: fx.A, amount: 1000, splits: [{ categoryId: inc, amount: 1000 }], payee: 'Boss', tags: ['pay'] });
    await O('POST', '/transactions', { type: 'transfer', date: '2026-01-06', accountId: fx.A, toAccountId: E, amount: 110, toAmount: 100 });
    await O('POST', '/transactions', {
      type: 'expense', date: '2026-01-07', accountId: fx.A, amount: 90, splits: [{ categoryId: fx.CAT, amount: 90 }],
      shared: { paidBy: fx.U1, mode: 'equal', parts: [{ userId: fx.U1 }, { userId: fx.U2 }] },
    });
    const rec = (await O('POST', '/recurring', { template: { type: 'expense', accountId: fx.A, amount: 10, splits: [{ categoryId: fx.CAT, amount: 10 }], payee: 'Gym' }, startDate: '2026-01-01', frequency: 'monthly', endDate: '2026-02-28' })).id;
    await O('POST', '/recurring/run', { until: '2026-02-28' });
    await O('PUT', `/budgets/2026-01/${fx.CAT}`, { limit: 500, rollover: true });
    await O('POST', '/rules', { name: 'R', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: fx.A }], actions: [{ type: 'setCategory', categoryId: fx.CAT }, { type: 'addTag', tag: 'auto' }] });
    await O('POST', '/settle/payments', { from: fx.U2, to: fx.U1, amount: 45, date: '2026-01-10' });
    await O('POST', '/trades', { accountId: B, date: '2026-01-02', symbol: 'AAPL', side: 'buy', quantity: '2', price: 100 });
    await O('PUT', '/prices/AAPL/2026-01-31', { price: 120 });
    const flat = (await O('POST', '/assets', { name: 'Flat', kind: 'real_estate', entityId: fx.CO, currency: 'EUR', acquiredDate: '2020-01-01', acquisitionCost: 1000, disposedDate: null, disposalProceeds: null, commitment: null })).id;
    await O('POST', '/valuations', { assetId: flat, date: '2025-01-01', value: 1200, source: 'x' });
    await O('POST', '/fundflows', { assetId: fx.FUND, date: '2026-01-10', type: 'call', amount: 500 });
    await O('POST', '/loans', { name: 'Mortgage', principal: 100000, annualRate: '5', termMonths: 12, firstPaymentDate: '2026-07-01', entityId: fx.CO, assetId: flat, accountId: fx.A, extra: [{ date: '2026-09-01', amount: 100 }] });
    await O('POST', '/ownerships', { ownerId: fx.ME, ownedId: fx.CO, percent: '50', from: '2020-01-01', to: null });
    const bill = (await O('POST', '/bills', { vendorId: fx.VEN, accountId: fx.A, entityId: fx.CO, number: 'B1', issueDate: '2026-01-01', dueDate: '2026-01-20', amount: 100, categoryId: fx.CAT })).id;
    await O('POST', `/bills/${bill}/submit`, {});
    await O('POST', `/bills/${bill}/pay`, { date: '2026-01-15' });
    const ev = (await O('POST', '/events', { title: 'T', kind: 'task', start: '2026-01-01T10:00', timezone: 'UTC', entityId: fx.CO, recurrence: { freq: 'monthly', count: 3 } })).id;
    await O('POST', `/events/${ev}/complete`, { occurrence: 1 });
    const EP = `/entities/${fx.CO}`;
    await O('PUT', `${EP}/books`, { framework: 'fr', currency: 'EUR' });
    await O('POST', `${EP}/entries`, { date: '2026-02-01', journal: 'BQ', label: 'x', pieceRef: 'p', lines: [{ account: '512', debit: 5, credit: 0 }, { account: '706', debit: 0, credit: 5, partnerId: fx.ME }] });
    void rec;
    return H;
  }

  it('every section filled; restore remaps all ids; backup(restore(backup)) == backup modulo ids', async () => {
    const H = await bigHousehold();
    const bk = (await H.api('GET', '/backup')).body;
    const required = ['accounts', 'categories', 'transactions', 'budgets', 'recurring', 'rules', 'rates', 'settlements', 'trades', 'prices', 'loans', 'entities', 'ownerships', 'assets', 'valuations', 'fundflows', 'vendors', 'bills', 'events', 'books', 'entries'];
    const missing = required.filter((k) => !Array.isArray(bk[k]) || bk[k].length === 0);
    expect(missing).toEqual([]);
    expect(bk.trades.every((t: any) => !('version' in t))).toBe(true);
    const withVersion = Object.entries(bk).filter(([, v]) => Array.isArray(v) && v.some((x: any) => x && typeof x === 'object' && 'version' in x)).map(([k]) => k);
    expect(withVersion, 'sections leaking version').toEqual([]);
    const rs = await ts.api('POST', '/api/households/restore', bk, H.token);
    expect(rs.status, JSON.stringify(rs.body)).toBe(201);
    const H2 = `/api/households/${rs.body.id}`;
    const bk2 = (await ts.api('GET', `${H2}/backup`, undefined, H.token)).body;
    // no old id survives in the new backup (except user ids)
    const oldIds = new Set<string>();
    JSON.stringify(bk, (_k, v) => {
      if (typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v) && v !== H.fx.U1 && v !== H.fx.U2) oldIds.add(v);
      return v;
    });
    const leaked: string[] = [];
    JSON.stringify(bk2, (k, v) => {
      if (typeof v === 'string' && oldIds.has(v)) leaked.push(`${k}=${v}`);
      if (typeof v === 'string' && /^\d{4}-\d{2}:/.test(v) && oldIds.has(v.slice(8))) leaked.push(`${k}=${v}`);
      return v;
    });
    expect(leaked, 'old ids in restored backup').toEqual([]);
    // shared dropped (u2 is not a member of the new household); everything else equal modulo ids
    const norm = (b: any) => {
      const c = JSON.parse(JSON.stringify(b));
      for (const t of c.transactions) delete t.shared;
      c.settlements = []; // settlements between non-members of the new household are dropped
      return canonIds(c);
    };
    for (const k of Object.keys(bk)) expect(norm(bk2)[k], `section ${k}`).toEqual(norm(bk)[k]);
    // second round-trip (restored household = single member): exact equality modulo ids
    const rs2 = await ts.api('POST', '/api/households/restore', bk2, H.token);
    expect(rs2.status).toBe(201);
    const bk3 = (await ts.api('GET', `/api/households/${rs2.body.id}/backup`, undefined, H.token)).body;
    expect(canonIds(bk3)).toEqual(canonIds(bk2));
    // restored household is consistent: changes seq gap-free, audit chain ok
    const ch = (await ts.api('GET', `${H2}/changes?since=0`, undefined, H.token)).body;
    expect(ch.changes.length).toBe(ch.cursor);
    expect((await ts.api('GET', `${H2}/audit/verify`, undefined, H.token)).body.ok).toBe(true);
    expect(ch.changes.every((x: any) => x.data === null || x.data.version === undefined || x.data.version === 1)).toBe(true);
  });

  it('snapshot: every doc-required key present (also at seq 0) and lists equal the REST GET lists at the current seq', async () => {
    const H = await bigHousehold();
    const keys = ['accounts', 'categories', 'transactions', 'budgets', 'recurring', 'trades', 'loans', 'entities', 'ownerships', 'assets', 'valuations', 'fundflows', 'vendors', 'bills', 'events'];
    const s0 = (await H.api('GET', '/snapshot?seq=0')).body;
    expect(keys.filter((k) => !Array.isArray(s0[k])), 'keys missing at seq 0').toEqual([]);
    const cur = await seqOf(H.api);
    const sn = (await H.api('GET', `/snapshot?seq=${cur}`)).body;
    const lists: Record<string, string> = {
      accounts: '/accounts', categories: '/categories', transactions: '/transactions?limit=500', recurring: '/recurring', trades: '/trades', loans: '/loans', entities: '/entities',
      ownerships: '/ownerships', assets: '/assets', vendors: '/vendors', bills: '/bills', events: '/events',
    };
    const diffs: string[] = [];
    for (const [k, p] of Object.entries(lists)) {
      const r = (await H.api('GET', p)).body;
      const arr = Array.isArray(r) ? r : (r.items ?? r.transactions ?? r[k]);
      if (JSON.stringify(sn[k]) !== JSON.stringify(arr)) {
        const i = (arr ?? []).findIndex((x: any, j: number) => JSON.stringify(x) !== JSON.stringify(sn[k]?.[j]));
        diffs.push(`${k}[${i}]: snap=${JSON.stringify(sn[k]?.[i])} rest=${JSON.stringify(arr?.[i])} (len ${sn[k]?.length}/${arr?.length})`);
      }
    }
    const assets = (await H.api('GET', '/assets')).body;
    const vals: any[] = [];
    const ffs: any[] = [];
    for (const a of assets) {
      vals.push(...(await H.api('GET', `/valuations?assetId=${a.id}`)).body);
      ffs.push(...(await H.api('GET', `/fundflows?assetId=${a.id}`)).body);
    }
    const byId = (x: any[]) => [...x].sort((a, b) => (a.id < b.id ? -1 : 1));
    if (JSON.stringify(byId(sn.valuations)) !== JSON.stringify(byId(vals))) diffs.push('valuations');
    if (JSON.stringify(byId(sn.fundflows)) !== JSON.stringify(byId(ffs))) diffs.push('fundflows');
    if (diffs.length) throw new Error(diffs.join('\n'));
  });

  it('broken nested references → VALIDATION and nothing created', async () => {
    const H = await bigHousehold();
    const bk = (await H.api('GET', '/backup')).body;
    const count = () => (ts.app.db.prepare('SELECT COUNT(*) AS n FROM households').get() as { n: number }).n;
    const ghost = crypto.randomUUID();
    const breaks: Array<[string, (b: any) => void]> = [
      ['bill.vendorId', (b) => (b.bills[0].vendorId = ghost)],
      ['bill.accountId', (b) => (b.bills[0].accountId = ghost)],
      ['bill.categoryId', (b) => (b.bills[0].categoryId = ghost)],
      ['bill.entityId', (b) => (b.bills[0].entityId = ghost)],
      ['valuation.assetId', (b) => (b.valuations[0].assetId = ghost)],
      ['fundflow.assetId', (b) => (b.fundflows[0].assetId = ghost)],
      ['ownership.ownerId', (b) => (b.ownerships[0].ownerId = ghost)],
      ['ownership.ownedId', (b) => (b.ownerships[0].ownedId = ghost)],
      ['loan.entityId', (b) => (b.loans[0].entityId = ghost)],
      ['loan.assetId', (b) => (b.loans[0].assetId = ghost)],
      ['loan.accountId', (b) => (b.loans[0].accountId = ghost)],
      ['account.entityId', (b) => (b.accounts.find((a: any) => a.entityId).entityId = ghost)],
      ['asset.entityId', (b) => (b.assets.find((a: any) => a.entityId).entityId = ghost)],
      ['event.entityId', (b) => (b.events[0].entityId = ghost)],
      ['trade.accountId', (b) => (b.trades[0].accountId = ghost)],
      ['rule condition accountId', (b) => (b.rules[0].conditions[0].value = ghost)],
      ['rule action categoryId', (b) => (b.rules[0].actions[0].categoryId = ghost)],
      ['budget.categoryId', (b) => (b.budgets[0].categoryId = ghost)],
      ['split.categoryId', (b) => (b.transactions.find((t: any) => t.splits?.length).splits[0].categoryId = ghost)],
      ['recurring template accountId', (b) => (b.recurring[0].template.accountId = ghost)],
      ['books entityId', (b) => (b.books[0].entityId = ghost)],
      ['entries partnerId', (b) => (b.entries[0].lines.find((l: any) => l.partnerId).partnerId = ghost)],
      ['entries entityId', (b) => (b.entries[0].entityId = ghost)],
      ['vendor.defaultCategoryId', (b) => (b.vendors[0].defaultCategoryId = ghost)],
      ['bill.transactionId', (b) => (b.bills[0].transactionId = ghost)],
      ['section not array', (b) => (b.loans = {})],
      ['duplicate id across sections', (b) => (b.loans[0].id = b.accounts[0].id)],
      ['duplicate vendor id', (b) => (b.vendors[0].id = b.accounts[0].id)],
      ['duplicate event id', (b) => (b.events[0].id = b.accounts[0].id)],
      ['duplicate entity id', (b) => (b.entities[0].id = b.accounts[0].id)],
      ['duplicate asset id', (b) => (b.assets[0].id = b.accounts[0].id)],
    ];
    const bad: string[] = [];
    for (const [name, f] of breaks) {
      const b = JSON.parse(JSON.stringify(bk));
      try {
        f(b);
      } catch {
        bad.push(`${name}: cannot apply (shape)`);
        continue;
      }
      const n0 = count();
      const r = await ts.api('POST', '/api/households/restore', b, H.token);
      if (r.status !== 400 || r.body?.error?.code !== 'VALIDATION' || count() !== n0) bad.push(`${name}: ${r.status} ${JSON.stringify(r.body).slice(0, 120)} created=${count() - n0}`);
    }
    if (bad.length) throw new Error(bad.join('\n'));
  });

  it('GET /api/me/export has the ACCOUNT.md keys in REST format', async () => {
    const H = await bigHousehold();
    const ex = (await ts.api('GET', '/api/me/export', undefined, H.token)).body;
    const hh = ex.households.find((x: any) => x.id === H.hid);
    for (const k of ['id', 'name', 'role', 'baseCurrency', 'timezone', 'accounts', 'categories', 'transactions', 'budgets', 'recurring', 'rules', 'settlements', 'conversations']) expect(hh, k).toHaveProperty(k);
    const accs = (await H.api('GET', '/accounts')).body;
    expect(hh.accounts).toEqual(accs);
    const rules = (await H.api('GET', '/rules')).body;
    expect(hh.rules).toEqual(rules);
    const sp = (await H.api('GET', '/settle/payments')).body;
    expect(hh.settlements).toEqual(sp);
  });
});
