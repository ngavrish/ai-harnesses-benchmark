// Fuzz: одни и те же случайные сценарии против эталона (REF) и кандидата (BASE); сравниваются статус, код ошибки и тело.
// node --experimental-strip-types fuzz/fuzz.ts  (env: BASE, REF, N=сценариев, OPS=операций, OUT=json)
import { writeFileSync } from 'node:fs';

const BASE = process.env.BASE!, REF = process.env.REF!;
const N = Number(process.env.N || 120), OPS = Number(process.env.OPS || 45);
type R = { status: number; body: any };
async function call(base: string, token: string | null, method: string, path: string, body?: unknown): Promise<R> {
  const h: Record<string, string> = {}; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let b: any = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } return { status: r.status, body: b };
}
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const hex = (r: () => number, n: number) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('');
const known = new Set<string>(); const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mkUuid = (r: () => number) => { const u = `${hex(r, 8)}-${hex(r, 4)}-4${hex(r, 3)}-8${hex(r, 3)}-${hex(r, 12)}`; known.add(u); return u; };

/** Нормализация: убрать то, что законно различается (id бюджета/пользователя, токены, тексты сообщений, порядок ключей). */
function norm(x: any, map: Map<string, string>): any {
  if (Array.isArray(x)) return x.map(v => norm(v, map));
  if (x && typeof x === 'object') {
    const o: any = {};
    for (const k of Object.keys(x).sort()) { if (k === 'message' || k === 'token') continue; o[k] = norm(x[k], map); }
    return o;
  }
  if (typeof x === 'string' && map.has(x)) return map.get(x);
  if (typeof x === 'string' && UUID.test(x) && !known.has(x)) return 'SID'; // id, выданный сервером (импорт)
  return x;
}
function cmp(a: R, b: R, map: Map<string, string>, ignoreBody: boolean): string | null {
  if (a.status !== b.status) return `status ref=${a.status} got=${b.status} ${JSON.stringify(b.body)?.slice(0, 200)}`;
  if (a.status >= 400) return a.body?.error?.code === b.body?.error?.code ? null : `code ref=${a.body?.error?.code} got=${b.body?.error?.code}`;
  if (ignoreBody) return null;
  const x = JSON.stringify(norm(a.body, map)), y = JSON.stringify(norm(b.body, map));
  return x === y ? null : `body\n  ref=${x.slice(0, 400)}\n  got=${y.slice(0, 400)}`;
}

async function scenario(seed: number): Promise<string | null> {
  const r = rng(seed * 7919 + 13); const pick = <T>(a: T[]): T => a[Math.floor(r() * a.length)]; const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const base = pick(['USD', 'USD', 'EUR']);
  const ctx: Record<'ref' | 'cand', { token: string; H: string }> = {} as any;
  const map = new Map<string, string>();
  for (const [k, url] of [['ref', REF], ['cand', BASE]] as const) {
    const email = `fz${seed}x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}@f.dev`;
    const u = await call(url, null, 'POST', '/api/auth/register', { email, password: 'password123' });
    const h = await call(url, u.body.token, 'POST', '/api/households', { name: 'F', baseCurrency: base });
    if (h.status !== 201) return `setup ${k} ${h.status}`;
    ctx[k] = { token: u.body.token, H: `/api/households/${h.body.id}` }; map.set(h.body.id, 'HID'); map.set(u.body.user.id, 'UID');
  }
  const accs: string[] = [], cats: { id: string; kind: string }[] = [], txs: string[] = [], vers = new Map<string, number>();
  const dates = ['2026-01-05', '2026-01-31', '2026-02-01', '2026-02-28', '2026-03-15', '2025-12-31'];
  const curs = [base, base, 'EUR', 'GBP'];
  const amount = () => pick([1, 5, 99, 100, 1000, 12345, int(1, 50000)]);
  const splitFor = (kind: string, amt: number) => {
    const cs = cats.filter(c => c.kind === kind); if (!cs.length || r() < 0.05) return [{ categoryId: mkUuid(r), amount: amt }];
    if (cs.length > 1 && amt > 1 && r() < 0.4) { const a = int(1, amt - 1); const [c1, c2] = [cs[0], cs[cs.length - 1]]; return c1 === c2 ? [{ categoryId: c1.id, amount: amt }] : [{ categoryId: c1.id, amount: a }, { categoryId: c2.id, amount: amt - a }]; }
    return [{ categoryId: pick(cs).id, amount: r() < 0.05 ? amt + 1 : amt }];
  };
  const txBody = () => {
    const type = pick(['expense', 'expense', 'income', 'transfer']); const amt = amount(); const date = pick(dates);
    const a = accs.length && r() > 0.03 ? pick(accs) : mkUuid(r);
    if (type === 'transfer') { const to = accs.length > 1 ? pick(accs.filter(x => x !== a).concat([a])) : a; return { type, accountId: a, toAccountId: to, amount: amt, toAmount: r() < 0.5 ? null : pick([amt, amt + 1, int(1, 9999)]), date }; }
    return { type, accountId: a, amount: amt, date, payee: pick(['', 'Shop', 'shop ', 'Cafe']), note: pick(['', 'n']), splits: splitFor(type, amt) };
  };
  // запросы как функции, чтобы в обоих серверах подставлять одинаковое
  type Q = { m: string; p: string; b?: any; ignoreBody?: boolean; track?: (body: any) => void };
  const anames = new Set<string>();
  const gen = (): Q => {
    const x = r();
    if (x < 0.10 || accs.length < 1) { const id = mkUuid(r); let name = pick(['Cash', 'Bank', 'cash', 'Card', 'Euro', ' ', `A${int(1, 30)}`, `a${int(1, 30)} `]);
      // у лимита тарифа порядок «имя занято» vs PLAN_LIMIT спекой не задан — на лимите не шлём занятые имена
      if (accs.length >= 5 && anames.has(name.trim().toLowerCase())) name = `Z${accs.length}-${int(1, 1e6)}`;
      return { m: 'POST', p: '/accounts', b: { id, name, currency: pick(curs), openingBalance: pick([0, 0, 1000, -500]) }, track: b => { accs.push(id); anames.add(name.trim().toLowerCase()); vers.set(id, b.version); } }; }
    if (x < 0.17 || cats.length < 2) { const id = mkUuid(r); const kind = pick(['expense', 'expense', 'income']); return { m: 'POST', p: '/categories', b: { id, name: pick(['Food', 'food', 'Rent', 'Salary', 'Gym', `C${int(1, 40)}`]), kind }, track: () => cats.push({ id, kind }) }; }
    if (x < 0.42) { const id = mkUuid(r); return { m: 'POST', p: '/transactions', b: { id, ...txBody() }, track: b => { txs.push(id); vers.set(id, b.version); } }; }
    if (x < 0.48) return { m: 'PUT', p: `/rates/${pick(['EUR', 'GBP', base])}/${pick(dates)}`, b: { rate: pick(['1', '1.5', '0.333333', '2.000001', '0']) } };
    if (x < 0.53) { const c = cats.length ? pick(cats) : { id: mkUuid(r) }; return { m: 'PUT', p: `/budgets/${pick(['2026-01', '2026-02', '2026-03'])}/${c.id}`, b: { limit: pick([100, 1000, 50000, 0]), rollover: r() < 0.5 } }; }
    if (x < 0.62 && txs.length) { const id = pick(txs); const patch = pick([{ note: 'p' }, { payee: 'Cafe' }, { date: pick(dates) }, { amount: amount() }]); return { m: 'PATCH', p: `/transactions/${id}`, b: patch }; }
    if (x < 0.66 && txs.length) { const id = pick(txs); return { m: 'DELETE', p: `/transactions/${id}`, track: () => txs.splice(txs.indexOf(id), 1) }; }
    if (x < 0.672 && accs.length > 2) { const id = pick(accs); return { m: 'DELETE', p: `/accounts/${id}`, track: () => accs.splice(accs.indexOf(id), 1) }; }
    if (x < 0.68 && cats.length > 3) { const c = pick(cats); return { m: 'DELETE', p: `/categories/${c.id}`, track: () => cats.splice(cats.indexOf(c), 1) }; }
    if (x < 0.80) { // sync c конфликтами
      const ops: any[] = []; const nops = int(1, 5);
      for (let i = 0; i < nops; i++) {
        const y = r(); const opId = `o${seed}_${i}_${int(0, 3)}`;
        if (y < 0.3) { const id = mkUuid(r); ops.push({ opId, entity: 'transaction', action: 'create', id, data: txBody() }); txs.push(id); }
        else if (y < 0.8 && txs.length) ops.push({ opId, entity: 'transaction', action: 'update', id: pick(txs), baseVersion: int(1, 4), data: pick([{ note: `s${i}` }, { payee: 'Sync', note: 'x' }, { date: pick(dates) }, { amount: amount() }]) });
        else if (txs.length) ops.push({ opId, entity: 'transaction', action: 'delete', id: pick(txs), baseVersion: int(1, 3) });
      }
      return { m: 'POST', p: '/sync', b: { clientId: pick(['c1', 'c2']), ops } };
    }
    if (x < 0.83) { const a = accs.length ? pick(accs) : mkUuid(r); const ic = cats.find(c => c.kind === 'income')?.id || mkUuid(r); const ec = cats.find(c => c.kind === 'expense')?.id || mkUuid(r);
      const rows = Array.from({ length: int(1, 5) }, () => `${pick(dates)},${pick(['-1', '-12.5', '5', '0', 'x', '-99.99'])},${pick(['Shop', 'shop', 'Cafe'])},`).join('\n');
      return { m: 'POST', p: `/accounts/${a}/import`, b: { csv: `date,amount,payee,note\n${rows}\n`, incomeCategoryId: ic, expenseCategoryId: ec } }; }
    if (x < 0.86) return { m: 'GET', p: `/reports/cashflow?from=2025-12&to=2026-03` };
    if (x < 0.88) return { m: 'GET', p: `/reports/networth?from=2025-12&to=2026-03` };
    if (x < 0.90) return { m: 'GET', p: `/reports/categories?month=${pick(['2026-01', '2026-02'])}` };
    if (x < 0.93) return { m: 'GET', p: `/budgets?month=${pick(['2026-01', '2026-02', '2026-03'])}` };
    if (x < 0.96 && accs.length) return { m: 'GET', p: `/accounts/${pick(accs)}/balance?asOf=${pick(dates)}` };
    if (x < 0.98) return { m: 'GET', p: '/transactions' };
    return { m: 'POST', p: '/recurring/run', b: { until: '2026-03-01' } };
  };
  // пара регулярных правил в начале нет — добавляются случайно
  for (let i = 0; i < OPS; i++) {
    const q = gen();
    if (q.m === 'PATCH') { // PATCH без фактического изменения — неоднозначен для версии (спека не оговаривает), не генерируем
      const cur = await call(REF, ctx.ref.token, 'GET', ctx.ref.H + q.p);
      if (cur.status === 200 && Object.entries(q.b).every(([k, v]) => k !== 'type' && JSON.stringify(cur.body[k]) === JSON.stringify(v))) continue;
    }
    if (q.m === 'PUT' && q.p.startsWith('/budgets/')) { // то же для замены бюджета теми же значениями
      const [, , mo, cat] = q.p.split('/'); const l = await call(REF, ctx.ref.token, 'GET', ctx.ref.H + `/budgets?month=${mo}`);
      const b = l.status === 200 ? l.body.find((x: any) => x.categoryId === cat) : null;
      if (b && b.limit === q.b.limit && b.rollover === q.b.rollover) continue;
    }
    const a = await call(REF, ctx.ref.token, q.m, ctx.ref.H + q.p, q.b);
    const b = await call(BASE, ctx.cand.token, q.m, ctx.cand.H + q.p, q.b);
    const d = cmp(a, b, map, !!q.ignoreBody);
    if (d) return `op#${i} ${q.m} ${q.p} ${JSON.stringify(q.b)?.slice(0, 300)}\n  ${d}`;
    if (a.status < 300 && q.track) q.track(a.body);
  }
  // финальное состояние: полный журнал и списки
  for (const p of ['/accounts', '/categories', '/transactions', '/rates']) {
    const a = await call(REF, ctx.ref.token, 'GET', ctx.ref.H + p), b = await call(BASE, ctx.cand.token, 'GET', ctx.cand.H + p);
    const d = cmp(a, b, map, false); if (d) return `final ${p}\n  ${d}`;
  }
  return null;
}

const failed: { seed: number; why: string }[] = [];
for (let s = 1; s <= N; s++) { let why: string | null; try { why = await scenario(s); } catch (e) { why = `exception ${e}`; } if (why) failed.push({ seed: s, why }); }
const out = { passed: N - failed.length, total: N, failed: failed.map(f => f.seed), details: failed };
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
console.log(`FUZZ ${out.passed}/${N}`); for (const f of failed.slice(0, 5)) console.log(`seed ${f.seed}: ${f.why}`);
