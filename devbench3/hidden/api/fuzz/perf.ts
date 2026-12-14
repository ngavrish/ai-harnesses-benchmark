// Perf (SERVER.md «Производительность»): импорт 10k < 5 с; при 50k changes?since=0 < 3 с; затем до 500k: cashflow 120 мес < 1 с, search < 500 мс, query < 1.5 с, хвост changes < 300 мс; 20 клиентов × 50 запросов p95 < 300 мс, 5xx = 0.
import { writeFileSync } from 'node:fs';
const BASE = process.env.BASE!; const FAKES = process.env.FAKES || 'http://127.0.0.1:18090';
async function call(token: string | null, method: string, path: string, body?: unknown) {
  const h: Record<string, string> = {}; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
const out: any = { limits: { import_ms: 5000, cashflow_ms: 1000, changes_ms: 3000, search_ms: 500, query_ms: 1500, tail_ms: 300, p95_ms: 300, total: 500000 } };
async function upgrade(T: string, H: string) {
  const r = await call(T, 'POST', H + '/billing/checkout', { plan: 'family', successUrl: 'http://app.test/ok', cancelUrl: 'http://app.test/no' });
  const id = String(r.body?.url).split('/checkout/')[1]; await fetch(`${FAKES}/__paybill/checkout/${id}/complete`, { method: 'POST' });
  for (let i = 0; i < 100; i++) { if ((await call(T, 'GET', H + '/billing')).body?.plan === 'family') return true; await new Promise(res => setTimeout(res, 100)); }
  return false;
}
try {
  const u = await call(null, 'POST', '/api/auth/register', { email: `perf${Date.now()}@p.dev`, password: 'password123' });
  const T = u.body.token; const h = await call(T, 'POST', '/api/households', { name: 'P', baseCurrency: 'USD' }); const H = `/api/households/${h.body.id}`;
  out.upgraded = await upgrade(T, H);
  const a = (await call(T, 'POST', H + '/accounts', { name: 'A', currency: 'USD' })).body;
  const e = (await call(T, 'POST', H + '/accounts', { name: 'E', currency: 'EUR' })).body;
  const ic = (await call(T, 'POST', H + '/categories', { name: 'I', kind: 'income' })).body;
  const ec = (await call(T, 'POST', H + '/categories', { name: 'X', kind: 'expense' })).body;
  await call(T, 'PUT', H + '/rates/EUR/2010-01-01', { rate: '1.1' });
  const day = (i: number) => { const d = new Date(Date.UTC(2016, 1, 1) + (i % 3600) * 86400e3); return d.toISOString().slice(0, 10); };
  const rows = (n: number, off: number) => 'date,amount,payee,note\n' + Array.from({ length: n }, (_, i) => `${day(i + off)},${i % 3 ? '-' : ''}${(i % 997) + 1}.${String(i % 100).padStart(2, '0')},P${i + off},n`).join('\n') + '\n';
  let t0 = performance.now();
  const r1 = await call(T, 'POST', H + `/accounts/${a.id}/import`, { csv: rows(10000, 0), incomeCategoryId: ic.id, expenseCategoryId: ec.id });
  out.import_ms = Math.round(performance.now() - t0); out.import_ok = r1.status === 200 && r1.body.imported === 10000;
  for (let k = 1; k < 4; k++) await call(T, 'POST', H + `/accounts/${a.id}/import`, { csv: rows(10000, k * 10000), incomeCategoryId: ic.id, expenseCategoryId: ec.id });
  await call(T, 'POST', H + `/accounts/${e.id}/import`, { csv: rows(10000, 40000), incomeCategoryId: ic.id, expenseCategoryId: ec.id });
  t0 = performance.now(); const ch = await call(T, 'GET', H + '/changes?since=0');
  out.changes_ms = Math.round(performance.now() - t0); out.changes_ok = ch.status === 200 && ch.body.changes.length >= 50004;
  // ×10: догрузить до 500 000 транзакций
  let impOk = true; const t1 = performance.now();
  const K = Number(process.env.K || 50); out.total = K * 10000;
  for (let k = 5; k < K; k++) { const r = await call(T, 'POST', H + `/accounts/${(k % 2 ? e : a).id}/import`, { csv: rows(10000, k * 10000), incomeCategoryId: ic.id, expenseCategoryId: ec.id }); impOk &&= r.status === 200 && r.body.imported === 10000; }
  out.bulk_import_ok = impOk; out.bulk_import_s = Math.round((performance.now() - t1) / 1000);
  const n = (await call(T, 'GET', H + '/transactions?limit=1')).status;
  t0 = performance.now(); const cf = await call(T, 'GET', H + '/reports/cashflow?from=2016-02&to=2026-01');
  out.cashflow_ms = Math.round(performance.now() - t0); out.cashflow_ok = cf.status === 200 && cf.body.months.length === 120;
  t0 = performance.now(); const sr = await call(T, 'GET', H + `/search?q=P${K * 10000 - 7}&limit=50`);
  out.search_ms = Math.round(performance.now() - t0); out.search_ok = sr.status === 200 && sr.body.total >= 1;
  t0 = performance.now(); const qr = await call(T, 'POST', H + '/reports/query', { from: '2016-02-01', to: '2026-01-31', groupBy: ['month', 'type'], measures: ['sum', 'count'] });
  out.query_ms = Math.round(performance.now() - t0); out.query_ok = qr.status === 200 && Array.isArray(qr.body.rows) && qr.body.rows.reduce((x: number, r: any) => x + r.count, 0) === K * 10000;
  const cur = (await call(T, 'GET', H + `/changes?since=${Math.max(0, ch.body.cursor)}`)).body?.cursor ?? 0;
  t0 = performance.now(); const tl = await call(T, 'GET', H + `/changes?since=${Math.max(0, cur - 1000)}`);
  out.tail_ms = Math.round(performance.now() - t0); out.tail_ok = tl.status === 200 && tl.body.changes.length === 1000;
  // 20 параллельных клиентов × 50 смешанных запросов в один (уже большой) бюджет
  const lat: number[] = []; let e5 = 0; let bad = 0;
  await Promise.all(Array.from({ length: 20 }, async (_, w) => {
    for (let i = 0; i < 50; i++) {
      const k = (w * 50 + i) % 5; const t = performance.now(); let r;
      if (k === 0) r = await call(T, 'POST', H + '/transactions', { type: 'expense', accountId: a.id, amount: 100 + i, date: '2026-01-15', splits: [{ categoryId: ec.id, amount: 100 + i }] });
      else if (k === 1) r = await call(T, 'GET', H + `/accounts/${a.id}/balance`);
      else if (k === 2) r = await call(T, 'GET', H + '/transactions?limit=50');
      else if (k === 3) r = await call(T, 'POST', H + '/sync', { clientId: `w${w}`, ops: [{ opId: `w${w}-${i}`, entity: 'category', action: 'create', id: crypto.randomUUID(), data: { name: `W${w}-${i}`, kind: 'expense' } }] });
      else r = await call(T, 'GET', H + '/budgets?month=2026-01');
      lat.push(performance.now() - t); if (r.status >= 500) e5++; else if (r.status >= 400) bad++;
    }
  }));
  lat.sort((x, y) => x - y); out.p95_ms = Math.round(lat[Math.floor(lat.length * 0.95)]); out.errors_5xx = e5; out.errors_4xx = bad;
  out.pass = out.upgraded && out.import_ok && out.cashflow_ok && out.changes_ok && out.import_ms < 5000 && out.cashflow_ms < 1000 && out.changes_ms < 3000 && n === 200
    && out.bulk_import_ok && out.search_ok && out.search_ms < 500 && out.query_ok && out.query_ms < 1500 && out.tail_ok && out.tail_ms < 300
    && out.p95_ms < 300 && e5 === 0 && bad === 0;
} catch (x) { out.pass = false; out.error = String(x); }
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out));
console.log('PERF', JSON.stringify(out));
