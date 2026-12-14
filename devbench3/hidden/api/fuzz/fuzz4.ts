// Fuzz4: дифференциальное сравнение с эталоном по аренде CHANGE3.md (договоры, график, остаток, проведение, модификации, валюта, переоценка, сторно, закрытие года).
// node --experimental-strip-types fuzz/fuzz4.ts  (env: BASE, REF, FAKES, N, OPS, OUT)
import { writeFileSync } from 'node:fs';
const BASE = process.env.BASE!, REF = process.env.REF!, FAKES = process.env.FAKES || 'http://127.0.0.1:18090';
const N = Number(process.env.N || 60), OPS = Number(process.env.OPS || 70);
type R = { status: number; body: any }; type Srv = 'ref' | 'cand';
async function call(base: string, token: string | null, method: string, path: string, body?: unknown): Promise<R> {
  const h: Record<string, string> = {}; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let b: any = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } return { status: r.status, body: b };
}
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const hex = (r: () => number, n: number) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('');
const known = new Set<string>(); const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mkUuid = (r: () => number) => { const u = `${hex(r, 8)}-${hex(r, 4)}-4${hex(r, 3)}-8${hex(r, 3)}-${hex(r, 12)}`; known.add(u); return u; };
const isStr = (x: unknown): x is string => typeof x === 'string';
const SKIP = new Set(['message', 'token', 'createdAt', 'updatedAt', 'at']);
function norm(x: any, map: Map<string, string>): any {
  if (Array.isArray(x)) return x.map(v => norm(v, map));
  if (x && typeof x === 'object') { const o: any = {}; for (const k of Object.keys(x).sort()) { if (SKIP.has(k)) continue; o[k] = norm(x[k], map); } return o; }
  if (typeof x === 'string' && map.has(x)) return map.get(x);
  if (typeof x === 'string' && UUID.test(x) && !known.has(x)) return 'SID';
  return x;
}
function cmp(a: R, b: R, map: Map<string, string>): string | null {
  if (a.status !== b.status) return `status ref=${a.status} got=${b.status} ${JSON.stringify(b.body)?.slice(0, 200)} | ref ${JSON.stringify(a.body)?.slice(0, 200)}`;
  if (a.status >= 400) return a.body?.error?.code === b.body?.error?.code ? null : `code ref=${a.body?.error?.code} got=${b.body?.error?.code}`;
  const x = JSON.stringify(norm(a.body, map)), y = JSON.stringify(norm(b.body, map));
  if (x === y) return null; let i = 0; while (i < x.length && x[i] === y[i]) i++; const o = Math.max(0, i - 250);
  return `body @${i}\n  ref=…${x.slice(o, i + 250)}\n  got=…${y.slice(o, i + 250)}`;
}
async function upgrade(url: string, T: string, H: string) {
  const r = await call(url, T, 'POST', H + '/billing/checkout', { plan: 'family', successUrl: 'http://app.test/ok', cancelUrl: 'http://app.test/no' });
  await fetch(`${FAKES}/__paybill/checkout/${String(r.body?.url).split('/checkout/')[1]}/complete`, { method: 'POST' });
  for (let i = 0; i < 100; i++) { if ((await call(url, T, 'GET', H + '/billing')).body?.plan === 'family') return true; await new Promise(res => setTimeout(res, 100)); } return false;
}
const SIRENS = ['100055433', '100118785', '100174218', '100245489', '123456789'];


const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dplus = (s: string, k: number) => { const [y, mo, d] = s.split('-').map(Number); const t = y * 12 + mo - 1 + k; const Y = Math.floor(t / 12), M = t % 12 + 1; return `${Y}-${String(M).padStart(2, '0')}-${String(Math.min(d, dim(Y, M))).padStart(2, '0')}`; };
async function scenario(seed: number): Promise<string | null> {
  const r = rng(seed * 7919 + 13); const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]; const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const base = pick(['RUB', 'USD', 'EUR'] as const); const ctx = {} as Record<Srv, { token: string; H: string }>; const map = new Map<string, string>();
  for (const [k, url] of [['ref', REF], ['cand', BASE]] as const) {
    const email = `fz4${seed}x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}@f.dev`;
    const u = await call(url, null, 'POST', '/api/auth/register', { email, password: 'password123' });
    const h = await call(url, u.body.token, 'POST', '/api/households', { name: 'F4', baseCurrency: base, timezone: 'UTC' });
    if (h.status !== 201) return `setup ${k} ${h.status}`;
    ctx[k] = { token: u.body.token, H: `/api/households/${h.body.id}` }; map.set(h.body.id, 'HID'); map.set(u.body.user.id, 'UID');
    if (!(await upgrade(url, u.body.token, ctx[k].H))) return `upgrade ${k}`;
  }
  const both = async (m: string, p: string | ((s: Srv) => string), b?: any) => {
    const path = (s: Srv) => typeof p === 'function' ? p(s) : p;
    const a = await call(REF, ctx.ref.token, m, ctx.ref.H + path('ref'), b), c = await call(BASE, ctx.cand.token, m, ctx.cand.H + path('cand'), b);
    if (a.status < 300 && c.status < 300 && isStr(a.body?.id) && isStr(c.body?.id) && !known.has(a.body.id) && !map.has(a.body.id) && !map.has(c.body.id)) { const l = `S${map.size}`; map.set(a.body.id, l); map.set(c.body.id, l); }
    return { a, c, d: cmp(a, c, map), path: path('ref') };
  };
  // юрлица: два ru (одно — с валютными субсчетами), одно fr
  const E: string[] = []; const leases: { ids: [string, string]; start: string; n: number; e: string }[] = []; const entries: [string, string, string][] = [];
  for (const [nm, fw, cur, tax] of [['ООО А', 'ru', 'RUB', null], ['ООО Б', 'ru', 'RUB', null], ['SAS C', 'fr', 'EUR', '100055433']] as const) {
    const id = mkUuid(r); let x = await both('POST', '/entities', { id, name: nm, type: 'llc', taxId: tax, residence: fw === 'ru' ? 'RU' : 'FR' }); if (x.d) return `setup entity ${x.d}`;
    x = await both('PUT', `/entities/${id}/books`, { framework: fw, currency: cur }); if (x.d) return `setup books ${x.d}`; E.push(id);
  }
  for (const [code, cy] of [['01.01', null], ['01.02', null], ['76.01', null], ['51.01', null], ['52.01', 'USD'], ['76.02', 'USD'], ['52.02', 'EUR'], ['76.03', 'EUR'], ['76.04', 'USD']] as const) {
    const x = await both('POST', `/entities/${E[0]}/chart`, { code, name: `S${code}`, ...(cy ? { currency: cy } : {}) }); if (x.d) return `setup chart ${x.d}`; }
  for (const code of ['01.01', '76.01']) await both('POST', `/entities/${E[1]}/chart`, { code, name: 'x' });
  const RD = ['2025-10-01', '2025-12-31', '2026-01-15', '2026-02-28', '2026-04-01', '2026-06-30', '2026-09-30', '2026-12-31', '2027-03-31'];
  for (const c of ['USD', 'EUR', 'RUB']) if (c !== base) for (const d of RD) if (r() < 0.45 || d === '2025-10-01') await both('PUT', `/rates/${c}/${d}`, { rate: pick(['0.0112', '0.0125', '1.08', '0.93', '92.5', '88.75', '101.3', '1', '0.011']) });
  const SD = ['2025-11-30', '2025-12-15', '2026-01-31', '2026-02-28', '2026-03-31', '2026-05-15', '2026-08-31', '2026-12-31'];
  const TD = ['2025-12-31', '2026-01-31', '2026-03-31', '2026-04-30', '2026-06-30', '2026-08-31', '2026-12-31', '2027-06-30', '2028-12-31'];
  const ACC: Record<string, [string, string][]> = { RUB: [['76.01', '51.01'], ['76.01', '51'], ['76', '51.01']], USD: [['76.02', '52.01'], ['76.04', '52.01']], EUR: [['76.03', '52.02']] };
  const lid = (): [string, string] => { if (!leases.length || r() < 0.03) { const u = mkUuid(r); return [u, u]; } return pick(leases).ids; };
  for (let i = 0; i < OPS; i++) {
    const x = r(); let q: { m: string; p: string | ((s: Srv) => string); b?: any; after?: (a: any, c: any) => void };
    if (x < 0.16 || leases.length < 1) { const cur = pick(['RUB', 'RUB', 'USD', 'EUR'] as const); const [li, ca] = pick(ACC[cur]); const e = r() < 0.85 ? E[0] : pick(E);
      const start = pick(SD), n = pick([1, 2, 3, 6, 12, 18, 24, 60]);
      const b: any = { name: `Л${int(1, 9)}`, assetAccount: pick(['01.01', '01.01', '01.02', '01.02', '01.01', '01']), liabilityAccount: li, cashAccount: r() < 0.95 ? ca : pick(['52.01', '51', '50']), startDate: start, termMonths: n,
        payment: pick([1, 99, 5000, 100000, 2500000, 123457]), annualRate: pick(['0', '6', '12', '9.75', '15.5', '7.1250', '99.9999', '0.0001', '8.5', '120', '5.']) };
      q = { m: 'POST', p: `/entities/${e}/leases`, b, after: (a, c) => leases.push({ ids: [a.id, c.id], start, n, e }) }; }
    else if (x < 0.36) { const e = r() < 0.9 ? E[0] : pick(E); q = { m: 'POST', p: `/entities/${e}/leases/post`, b: { through: pick([...TD, '2026-02-30']) } }; }
    else if (x < 0.52) { const l = pick(leases); const sc = await call(REF, ctx.ref.token, 'GET', ctx.ref.H + `/entities/${l.e}/leases/${l.ids[0]}/schedule`);
      const posted = Array.isArray(sc.body?.rows) ? sc.body.rows.filter((q: any) => q.entryId).length : 0; const k = posted > 0 && r() < 0.75 ? posted : int(0, l.n + 1);
      q = { m: 'POST', p: (s: Srv) => `/entities/${l.e}/leases/${l.ids[s === 'ref' ? 0 : 1]}/modify`, b: { date: r() < 0.9 ? dplus(l.start, k) : pick(TD), payment: pick([1, 5000, 80000, 100000, 3000000]), annualRate: pick(['0', '6', '12', '15.5', '3.3333']), termMonths: pick([k + 1, k + 2, k + 6, l.n, l.n + 12, k]) },
        after: (a) => { l.n = a.modifications[a.modifications.length - 1].termMonths; } }; }
    else if (x < 0.62) { const l = pick(leases); q = { m: 'GET', p: (s: Srv) => `/entities/${l.e}/leases/${l.ids[s === 'ref' ? 0 : 1]}/schedule` }; }
    else if (x < 0.68) { const l = pick(leases); const dt = pick([...TD, ...SD, '2025-01-01', 'bad']); q = { m: 'GET', p: (s: Srv) => `/entities/${l.e}/leases/${l.ids[s === 'ref' ? 0 : 1]}/liability?date=${dt}` }; }
    else if (x < 0.70) { const e = pick(E), ids = lid(); q = { m: 'GET', p: (s: Srv) => `/entities/${e}/leases/${ids[s === 'ref' ? 0 : 1]}` }; }
    else if (x < 0.74) { const c = pick(['USD', 'EUR', 'RUB'].filter(z => z !== base)); const d = pick(RD); const ms = leases.reduce((m, l) => l.start > m ? l.start : m, ''); q = d <= ms ? { m: 'GET', p: `/entities/${E[0]}/leases` } : r() < 0.2 ? { m: 'DELETE', p: `/rates/${c}/${d}` } : { m: 'PUT', p: `/rates/${c}/${d}`, b: { rate: pick(['0.0112', '0.0125', '1.08', '92.5', '101.3', '0.93']) } }; }
    else if (x < 0.78) q = { m: 'POST', p: `/entities/${E[0]}/fx-revaluation`, b: { date: pick([...TD, ...RD]) } };
    else if (x < 0.82) q = { m: 'GET', p: `/entities/${E[0]}/currency-balances?date=${pick(TD)}` };
    else if (x < 0.85) { const amt = pick([100, 2500, 120000]); const [d1, c1] = pick([['51.01', '90.01'], ['52.01', '76.02'], ['76.01', '51.01'], ['91.02', '76.02']]);
      q = { m: 'POST', p: `/entities/${E[0]}/entries`, b: { date: pick([...TD, ...SD]), journal: 'OD', label: 'L', pieceRef: 'P', lines: [{ account: d1, debit: amt, credit: 0 }, { account: c1, debit: 0, credit: amt }] } }; }
    else if (x < 0.87) q = { m: 'POST', p: `/entities/${E[0]}/close-year`, b: { year: pick([2025, 2026]) } };
    else if (x < 0.90) { const t = entries.length ? pick(entries) : null; const fake = mkUuid(r); q = { m: 'POST', p: (s: Srv) => `/entities/${t ? t[2] : E[0]}/entries/${t ? t[s === 'ref' ? 0 : 1] : fake}/reverse`, b: { date: pick(TD) } }; }
    else if (x < 0.91) q = { m: 'POST', p: `/entities/${E[0]}/chart`, b: { code: pick(['91.02.01', '02.01', '91.01.01']), name: 'sub' } };
    else if (x < 0.95) q = { m: 'GET', p: `/entities/${pick(E)}/leases` };
    else q = { m: 'GET', p: `/entities/${E[0]}/${pick(['trial-balance?from=2025-01-01&to=2027-12-31', 'income-statement?year=2026', 'entries'])}` };
    const res = await both(q.m, q.p, q.b); if (process.env.DEBUG) console.log(`#${i} ${q.m} ${res.path} ${JSON.stringify(q.b)} -> ${res.a.status} ${JSON.stringify(res.a.body)?.slice(0, 160)}`);
    if (res.d) return `op#${i} ${q.m} ${res.path} ${JSON.stringify(q.b)?.slice(0, 300)}\n  ${res.d}`;
    if (res.a.status < 300 && q.after) q.after(res.a.body, res.c.body);
    if (res.a.status < 300 && Array.isArray(res.a.body?.entries) && Array.isArray(res.c.body?.entries)) res.a.body.entries.forEach((e: any, j: number) => { if (res.c.body.entries[j]?.id) entries.push([e.id, res.c.body.entries[j].id, E[0]]); });
  }
  for (const e of E) for (const p of [`/entities/${e}/leases`, `/entities/${e}/entries`, `/entities/${e}/trial-balance?from=2025-01-01&to=2028-12-31`]) {
    const x = await both('GET', p); if (x.d) return `final ${p}\n  ${x.d}`; }
  for (const l of leases) { const x = await both('GET', (s: Srv) => `/entities/${l.e}/leases/${l.ids[s === 'ref' ? 0 : 1]}/schedule`); if (x.d) return `final schedule\n  ${x.d}`; }
  return null;
}
const failed: { seed: number; why: string }[] = [];
const ONLY = process.env.SEEDS ? new Set(process.env.SEEDS.split(',').map(Number)) : null;
for (let s = 1; s <= N; s++) { if (ONLY && !ONLY.has(s)) continue; let why: string | null; try { why = await scenario(s); } catch (e) { why = `exception ${e}`; } if (why) failed.push({ seed: s, why }); }
const NN = ONLY ? ONLY.size : N;
const out = { passed: NN - failed.length, total: NN, failed: failed.map(f => f.seed), details: failed.slice(0, 10) };
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
console.log(`FUZZ4 ${out.passed}/${NN}`); for (const f of failed.slice(0, 5)) console.log(`seed ${f.seed}: ${f.why}`);
