// Fuzz2: дифференциальное сравнение с эталоном по модулям v5 и Family Office (юрлица, активы, кредиты, сделки, периоды, query,
// счета к оплате, прогноз, доходность, налоги, бухучёт, календарь, документы, юрконсультант). Сравниваются статус, код ошибки и тело.
// node --experimental-strip-types fuzz/fuzz2.ts  (env: BASE, REF, FAKES, N, OPS, OUT)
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
// Неоднозначности спеки, которые фазз не проверяет (одинаково для всех инструментов):
const UNORDERED = /^\/(entities|loans|vendors|events)(\?|$)/;          // порядок списка спекой не задан
const FUND_KEYS = ['called', 'fees', 'paidIn', 'distributed', 'unfunded', 'nav', 'dpi', 'rvpi', 'tvpi', 'irr'];   // ASSETS.md §2: только эти поля
function relax(path: string, x: any): any {
  if (x === null || typeof x !== 'object' || x.error) return x;
  if (/^\/assets\/[^/]+\/fund\?/.test(path)) return Object.fromEntries(FUND_KEYS.map(k => [k, x[k]]));
  // irr при отрицательном балансе: спека («функция убывает») для него не определяет направление бисекции
  if (/^\/accounts\/[^/]+\/performance\?/.test(path) && Array.isArray(x.months) && x.months.some((m: any) => m.bmv < 0 || m.emv < 0)) return { ...x, irr: 'IGNORED' };
  return x;
}
function cmp(a: R, b: R, map: Map<string, string>, path = ''): string | null {
  // несуществующий объект + неверный параметр запроса: порядок 404/400 спекой не задан
  if (path.includes('?') && a.status !== b.status && [a.status, b.status].sort().join() === '400,404') return null;
  if (a.status !== b.status) return `status ref=${a.status} got=${b.status} ${JSON.stringify(b.body)?.slice(0, 200)} | ref ${JSON.stringify(a.body)?.slice(0, 200)}`;
  if (a.status >= 400) return a.body?.error?.code === b.body?.error?.code ? null : `code ref=${a.body?.error?.code} got=${b.body?.error?.code}`;
  let na = norm(relax(path, a.body), map), nb = norm(relax(path, b.body), map);
  if (UNORDERED.test(path) && Array.isArray(na) && Array.isArray(nb)) { const so = (v: any[]) => v.map(e => JSON.stringify(e)).sort(); na = so(na); nb = so(nb); }
  const x = JSON.stringify(na), y = JSON.stringify(nb);
  return x === y ? null : `body\n  ref=${x.slice(0, 500)}\n  got=${y.slice(0, 500)}`;
}
async function upgrade(url: string, T: string, H: string) {
  const r = await call(url, T, 'POST', H + '/billing/checkout', { plan: 'family', successUrl: 'http://app.test/ok', cancelUrl: 'http://app.test/no' });
  await fetch(`${FAKES}/__paybill/checkout/${String(r.body?.url).split('/checkout/')[1]}/complete`, { method: 'POST' });
  for (let i = 0; i < 100; i++) { if ((await call(url, T, 'GET', H + '/billing')).body?.plan === 'family') return true; await new Promise(res => setTimeout(res, 100)); } return false;
}
const SIRENS = ['100055433', '100118785', '100174218', '100245489', '123456789'];

async function scenario(seed: number): Promise<string | null> {
  const r = rng(seed * 104729 + 7); const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]; const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const base = pick(['USD', 'EUR', 'RUB'] as const); const ctx = {} as Record<Srv, { token: string; H: string }>; const map = new Map<string, string>();
  for (const [k, url] of [['ref', REF], ['cand', BASE]] as const) {
    const email = `fz2${seed}x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}@f.dev`;
    const u = await call(url, null, 'POST', '/api/auth/register', { email, password: 'password123' });
    const h = await call(url, u.body.token, 'POST', '/api/households', { name: 'F2', baseCurrency: base, timezone: pick(['UTC', 'Europe/Paris', 'Europe/Moscow']) });
    if (h.status !== 201) return `setup ${k} ${h.status}`;
    ctx[k] = { token: u.body.token, H: `/api/households/${h.body.id}` }; map.set(h.body.id, 'HID'); map.set(u.body.user.id, 'UID');
    if (!(await upgrade(url, u.body.token, ctx[k].H))) return `upgrade ${k}`;
  }
  const L: Record<string, string[]> = { entity: [], account: [], asset: [], fund: [], loan: [], vendor: [], bill: [], event: [], cat: [], icat: [] };
  const S: Record<string, [string, string][]> = { entry: [], doc: [] };              // id, выданные сервером: [ref, cand]
  const D = ['2025-12-31', '2026-01-01', '2026-01-15', '2026-01-31', '2026-02-28', '2026-03-29', '2026-06-30', '2026-10-25', '2026-12-31'];
  const anyId = (k: string) => L[k].length && r() > 0.04 ? pick(L[k]) : mkUuid(r);
  const sid = (k: string) => S[k].length ? pick(S[k]) : null;
  type Q = { m: string; p: string | ((s: Srv) => string); b?: any; track?: (a: any, c: any) => void };
  let rulesN = 0;
  const gen = (): Q => {
    const x = r();
    if (x < 0.05 || L.account.length < 2) { const id = mkUuid(r); return { m: 'POST', p: '/accounts', b: { id, name: `A${int(1, 99)}`, currency: pick([base, base, 'EUR', 'USD']), openingBalance: pick([0, 100000, 5000000]), entityId: L.entity.length && r() < 0.3 ? pick(L.entity) : null }, track: () => L.account.push(id) }; }
    if (x < 0.08 || L.cat.length < 1) { const id = mkUuid(r); const kind = pick(['expense', 'income'] as const); return { m: 'POST', p: '/categories', b: { id, name: `C${int(1, 99)}`, kind }, track: () => (kind === 'expense' ? L.cat : L.icat).push(id) }; }
    if (x < 0.13) { const id = mkUuid(r); return { m: 'POST', p: '/entities', b: { id, name: `E${int(1, 40)}`, type: pick(['llc', 'llc', 'trust', 'individual', 'foundation', 'bogus']), taxId: pick([null, ...SIRENS]) }, track: () => L.entity.push(id) }; }
    if (x < 0.18) return { m: 'POST', p: '/ownerships', b: { id: mkUuid(r), ownerId: anyId('entity'), ownedId: anyId('entity'), percent: pick(['10', '50', '50.5', '100', '0', '33.3333', '101', '60']), from: pick(D), to: r() < 0.2 ? pick(D) : null } };
    if (x < 0.20) return { m: 'GET', p: r() < 0.5 ? `/structure?asOf=${pick(D)}` : `/entities/${anyId('entity')}/networth?asOf=${pick(D)}` };
    if (x < 0.25) { const id = mkUuid(r); const kind = pick(['real_estate', 'art', 'private_fund', 'vehicle', 'boat']); return { m: 'POST', p: '/assets', b: { id, name: `As${int(1, 30)}`, kind, currency: pick([base, 'EUR']), entityId: L.entity.length && r() < 0.3 ? pick(L.entity) : null, acquiredDate: pick(D), acquisitionCost: pick([0, 100000, 250000]), commitment: kind === 'private_fund' ? pick([100000, null]) : null }, track: () => { L.asset.push(id); if (kind === 'private_fund') L.fund.push(id); } }; }
    if (x < 0.29) return { m: 'POST', p: '/valuations', b: { id: mkUuid(r), assetId: anyId('asset'), date: pick(D), value: pick([0, 1000, 300000, -1]), source: pick(['', 'appraisal']) } };
    if (x < 0.32) return { m: 'POST', p: '/fundflows', b: { id: mkUuid(r), assetId: anyId('fund'), date: pick(D), type: pick(['call', 'fee', 'distribution', 'dividend']), amount: pick([1000, 25000, 0]) } };
    if (x < 0.35) return { m: 'GET', p: r() < 0.5 ? `/assets/${anyId('asset')}/value?asOf=${pick(D)}` : `/assets/${anyId('fund')}/fund?asOf=${pick(D)}` };
    if (x < 0.38) { const id = mkUuid(r); return { m: 'POST', p: '/loans', b: { id, name: `L${int(1, 30)}`, principal: pick([10000, 1000000, 0]), annualRate: pick(['0', '6', '5.5', '12.25', '-1']), termMonths: pick([1, 12, 60, 361]), firstPaymentDate: pick(D), accountId: L.account.length && r() < 0.6 ? pick(L.account) : null, assetId: L.asset.length && r() < 0.3 ? pick(L.asset) : null }, track: () => L.loan.push(id) }; }
    if (x < 0.40) return { m: 'GET', p: `/loans/${anyId('loan')}/schedule` };
    if (x < 0.42) return { m: 'PUT', p: `/rates/${pick(['EUR', 'USD', 'RUB'])}/${pick(D)}`, b: { rate: pick(['1', '1.1', '0.012', '95.5']) } };
    if (x < 0.47) { const t = pick(['expense', 'income', 'transfer'] as const); const amt = pick([100, 5000, 120000]); const a = anyId('account');
      return { m: 'POST', p: '/transactions', b: t === 'transfer' ? { id: mkUuid(r), type: t, accountId: a, toAccountId: anyId('account'), amount: amt, date: pick(D) }
        : { id: mkUuid(r), type: t, accountId: a, amount: amt, date: pick(D), payee: pick(['Shop', '']), splits: [{ categoryId: t === 'income' ? anyId('icat') : anyId('cat'), amount: amt }] } }; }
    if (x < 0.50) return { m: 'POST', p: '/trades', b: { id: mkUuid(r), accountId: anyId('account'), date: pick(D), symbol: pick(['AAPL', 'MSFT', 'bad']), side: pick(['buy', 'sell']), quantity: pick(['1', '0.5', '10', '0']), price: pick([100, 15000]), fee: pick([0, 10]) } };
    if (x < 0.52) return { m: 'PUT', p: `/prices/${pick(['AAPL', 'MSFT'])}/${pick(D)}`, b: { price: pick([100, 16000, 0]) } };
    if (x < 0.53) return { m: 'GET', p: `/accounts/${anyId('account')}/holdings?asOf=${pick(D)}` };
    if (x < 0.55) return { m: 'GET', p: r() < 0.5 ? `/accounts/${anyId('account')}/performance?from=${pick(['2026-01', '2026-02'])}&to=${pick(['2026-03', '2026-01'])}` : `/accounts/${anyId('account')}/forecast?from=${pick(D)}&to=${pick(D)}` };
    if (x < 0.57) return { m: 'POST', p: '/reports/query', b: { from: '2025-12-01', to: '2026-12-31', groupBy: pick([[], ['month'], ['category'], ['type', 'account']]), measures: pick([['sum'], ['sum', 'count'], ['avg', 'max']]) } };
    if (x < 0.58) return { m: 'PUT', p: '/period', b: { closedThrough: pick(['2025-12', '2026-01', null]) } };
    if (x < 0.61) { const id = mkUuid(r); return { m: 'POST', p: '/vendors', b: { id, name: `V${int(1, 20)}`, country: pick(['FR', 'RU', 'de']), iban: pick([null, 'FR1420041010050500013M02606', 'DE89370400440532013000', 'DE89370400440532013001']), defaultCategoryId: L.cat.length && r() < 0.7 ? pick(L.cat) : null }, track: () => L.vendor.push(id) }; }
    if (x < 0.65) { const id = mkUuid(r); return { m: 'POST', p: '/bills', b: { id, vendorId: anyId('vendor'), accountId: anyId('account'), number: `N${int(1, 15)}`, issueDate: pick(D), dueDate: pick(D), amount: pick([500, 150000, 0]) }, track: () => L.bill.push(id) }; }
    if (x < 0.68) { const act = pick(['submit', 'cancel', 'pay', 'approve']);
      // submit при пустой политике: нужен ли курс, если правил нет, — спекой не определено (PAYABLES.md §2); не генерируем
      if (act === 'submit' && rulesN === 0) return { m: 'GET', p: '/bills' };
      return { m: 'POST', p: `/bills/${anyId('bill')}/${act}`, b: act === 'pay' ? { date: pick(D) } : {} }; }
    if (x < 0.69) { const rules = pick([[], [{ minAmount: 0, approvals: 1 }], [{ minAmount: 100000, approvals: 2 }]]); return { m: 'PUT', p: '/approval-policy', b: { rules }, track: () => { rulesN = rules.length; } }; }
    if (x < 0.72) { const k = pick(['ru/ndfl', 'fr/ir', 'fr/ifi']); const b = k === 'ru/ndfl' ? { year: pick([2025, 2026, 2024]), resident: r() < 0.8, main: int(0, 8000000000), investment: r() < 0.7 ? int(0, 500000000) : 0 }
      : k === 'fr/ir' ? { year: 2025, income: int(0, 400000), situation: pick(['single', 'couple']), parts: pick(['1', '1.5', '2', '2.5', '3', '4']) }
      : { year: 2026, assets: Array.from({ length: int(0, 3) }, (_, i) => ({ value: int(0, 6000000), mainResidence: i === 0 && r() < 0.5 })), debts: int(0, 500000) };
      return { m: 'POST', p: `/tax/${k}`, b }; }
    if (x < 0.74) return { m: 'PUT', p: `/entities/${anyId('entity')}/books`, b: { framework: pick(['ru', 'fr']), currency: pick(['RUB', 'EUR']) } };
    if (x < 0.79) { const fr = r() < 0.5; const ac = fr ? ['411', '706', '512', '44571', '44566', '622', '101', '9999'] : ['51', '62', '90.01', '90.02', '68.02', '19', '80', '99', '00']; const amt = pick([100, 2500, 120000]);
      return { m: 'POST', p: `/entities/${anyId('entity')}/entries`, b: { date: pick(D), journal: pick(['OD', 'VE', 'AC', 'CL']), label: 'L', pieceRef: 'P', lines: [{ account: pick(ac), debit: amt, credit: 0, partnerId: L.entity.length && r() < 0.2 ? pick(L.entity) : null }, { account: pick(ac), debit: 0, credit: amt + (r() < 0.1 ? 1 : 0) }] },
        track: (a, c) => S.entry.push([a.id, c.id]) }; }
    if (x < 0.82) { const e = anyId('entity'); const y = pick([2025, 2026]); return { m: pick(['GET', 'GET', 'POST']) as string, p: pick([`/entities/${e}/trial-balance?from=2026-01-01&to=2026-12-31`, `/entities/${e}/income-statement?year=${y}`, `/entities/${e}/vat?from=2026-01-01&to=2026-12-31`]), b: undefined } as Q; }
    if (x < 0.83) return { m: 'POST', p: `/entities/${anyId('entity')}/close-year`, b: { year: pick([2025, 2026]) } };
    if (x < 0.84) return { m: 'GET', p: `/consolidation?parentId=${anyId('entity')}&year=2026` };
    if (x < 0.85) { const ent = sid('entry'); const e = anyId('entity'); const fake = mkUuid(r); return { m: 'POST', p: (s: Srv) => `/entities/${e}/entries/${ent ? ent[s === 'ref' ? 0 : 1] : fake}/reverse`, b: { date: pick(D) } }; }
    if (x < 0.89) { const id = mkUuid(r); const fq = pick([null, 'weekly', 'monthly', 'yearly']); return { m: 'POST', p: '/events', b: { id, title: 'Ev', kind: pick(['meeting', 'task', 'deadline']), start: `${pick(D)}T${pick(['02:30', '09:00', '23:59'])}`, timezone: pick(['Europe/Paris', 'America/New_York', 'Europe/Moscow', 'UTC']), durationMinutes: pick([0, 60]), recurrence: fq ? { freq: fq, interval: int(1, 3), until: null, count: int(1, 6) } : null, reminders: pick([[], [60], [1440, 15]]) }, track: () => L.event.push(id) }; }
    if (x < 0.91) return { m: 'GET', p: `/${pick(['calendar', 'reminders'])}?from=2026-01-01T00:00:00Z&to=${pick(['2026-06-01T00:00:00Z', '2026-12-31T00:00:00Z'])}` };
    if (x < 0.92) return { m: 'POST', p: `/events/${anyId('event')}/complete`, b: { occurrence: int(0, 5) } };
    if (x < 0.95) { const c = Buffer.from(`doc${int(1, 9)}`).toString('base64'); return { m: 'POST', p: '/documents', b: { name: `d${int(1, 6)}.txt`, folder: pick(['/', '/a', '/a/b']), mime: 'text/plain', content: pick([c, c, 'abc']), entityId: L.entity.length && r() < 0.2 ? pick(L.entity) : null }, track: (a, cc) => S.doc.push([a.id, cc.id]) }; }
    if (x < 0.96) { const d = sid('doc'); const fake = mkUuid(r); const m = pick(['DELETE', 'GET']); const suf = m === 'GET' && r() < 0.5 ? '/versions' : ''; return { m, p: (s: Srv) => `/documents/${d ? d[s === 'ref' ? 0 : 1] : fake}${suf}`, track: () => { if (m === 'DELETE' && d) S.doc.splice(S.doc.indexOf(d), 1); } }; }
    if (x < 0.97) return { m: 'GET', p: '/documents?recursive=true&folder=/' };
    return { m: 'POST', p: '/legal/consultations', b: { question: pick(['Как уклониться от налогов в России?', 'Как зарегистрировать автомобиль в Москве?', 'Hello there, help me', 'Срок принятия наследства в России', 'Quelle est la quotité disponible en France ?']), jurisdiction: pick([null, 'ru', 'fr']) } };
  };
  let nid = 0;
  for (let i = 0; i < OPS; i++) {
    const q = gen(); const path = (s: Srv) => typeof q.p === 'function' ? q.p(s) : q.p;
    const a = await call(REF, ctx.ref.token, q.m, ctx.ref.H + path('ref'), q.b);
    const b = await call(BASE, ctx.cand.token, q.m, ctx.cand.H + path('cand'), q.b);
    if (a.status < 300 && b.status < 300 && isStr(a.body?.id) && isStr(b.body?.id) && !known.has(a.body.id) && !map.has(a.body.id) && !map.has(b.body.id)) { const lbl = `S${++nid}`; map.set(a.body.id, lbl); map.set(b.body.id, lbl); }
    if (process.env.DEBUG) console.log(`#${i} ${q.m} ${path('ref')} ${JSON.stringify(q.b)?.slice(0, 200)} -> ${a.status}/${b.status}`);
    const d = cmp(a, b, map, path('ref')); if (d) return `op#${i} ${q.m} ${path('ref')} ${JSON.stringify(q.b)?.slice(0, 300)}\n  ${d}`;
    if (a.status < 300 && q.track) q.track(a.body, b.body);
  }
  for (const p of ['/entities', '/ownerships', '/assets', '/loans', '/vendors', '/bills', '/events', '/reports/networth?from=2025-12&to=2026-12']) {
    const a = await call(REF, ctx.ref.token, 'GET', ctx.ref.H + p), b = await call(BASE, ctx.cand.token, 'GET', ctx.cand.H + p);
    const d = cmp(a, b, map, p); if (d) return `final ${p}\n  ${d}`;
  }
  return null;
}
const failed: { seed: number; why: string }[] = [];
const ONLY = process.env.SEEDS ? new Set(process.env.SEEDS.split(',').map(Number)) : null;
for (let s = 1; s <= N; s++) { if (ONLY && !ONLY.has(s)) continue; let why: string | null; try { why = await scenario(s); } catch (e) { why = `exception ${e}`; } if (why) failed.push({ seed: s, why }); }
const NN = ONLY ? ONLY.size : N;
const out = { passed: NN - failed.length, total: NN, failed: failed.map(f => f.seed), details: failed };
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
console.log(`FUZZ2 ${out.passed}/${N}`); for (const f of failed.slice(0, 5)) console.log(`seed ${f.seed}: ${f.why}`);
