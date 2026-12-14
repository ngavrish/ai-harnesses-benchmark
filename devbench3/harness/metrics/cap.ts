// Кривая ёмкости: догружаем бюджет импортом до 2 млн транзакций, на контрольных точках меряем RSS сервера и время отчётов/поиска/запроса/нагрузки.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const BASE = process.env.BASE!, FAKES = process.env.FAKES!, PGID = Number(process.env.PGID), OUT = process.env.OUT!;
const MAXK = Number(process.env.MAXK || 200), CPS = [25, 50, 100, 150, 200];
async function call(token: string | null, method: string, path: string, body?: unknown, ms = 120000) {
  const h: Record<string, string> = {}; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h['Content-Type'] = 'application/json';
  try { const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(ms) });
    const t = await r.text(); let b: any = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } return { status: r.status, body: b }; } catch (e) { return { status: 0, body: String(e) }; }
}
const rss = () => { let tot = 0; for (const p of readdirSync('/proc')) { if (!/^\d+$/.test(p)) continue; try { const f = readFileSync(`/proc/${p}/stat`, 'utf8').split(')').pop()!.trim().split(' '); if (Number(f[2]) === PGID) tot += Number(f[21]) * 4096; } catch {} } return Math.round(tot / 1048576); };
const timed = async (f: () => Promise<any>) => { const t = performance.now(); const r = await f(); return { ms: Math.round(performance.now() - t), ok: r.status === 200 }; };
const res: any = { points: [] }; const save = () => writeFileSync(OUT, JSON.stringify(res, null, 1));
const u = await call(null, 'POST', '/api/auth/register', { email: `cap${Date.now()}@p.dev`, password: 'password123' });
const T = u.body.token; const h = await call(T, 'POST', '/api/households', { name: 'C', baseCurrency: 'USD' }); const H = `/api/households/${h.body.id}`;
const ck = await call(T, 'POST', H + '/billing/checkout', { plan: 'family', successUrl: 'http://app.test/ok', cancelUrl: 'http://app.test/no' });
await fetch(`${FAKES}/__paybill/checkout/${String(ck.body?.url).split('/checkout/')[1]}/complete`, { method: 'POST' });
for (let i = 0; i < 100; i++) { if ((await call(T, 'GET', H + '/billing')).body?.plan === 'family') break; await new Promise(r => setTimeout(r, 100)); }
const a = (await call(T, 'POST', H + '/accounts', { name: 'A', currency: 'USD' })).body, e = (await call(T, 'POST', H + '/accounts', { name: 'E', currency: 'EUR' })).body;
const ic = (await call(T, 'POST', H + '/categories', { name: 'I', kind: 'income' })).body, ec = (await call(T, 'POST', H + '/categories', { name: 'X', kind: 'expense' })).body;
await call(T, 'PUT', H + '/rates/EUR/2010-01-01', { rate: '1.1' });
const day = (i: number) => new Date(Date.UTC(2016, 1, 1) + (i % 3600) * 86400e3).toISOString().slice(0, 10);
const rows = (n: number, off: number) => 'date,amount,payee,note\n' + Array.from({ length: n }, (_, i) => `${day(i + off)},${i % 3 ? '-' : ''}${(i % 997) + 1}.${String(i % 100).padStart(2, '0')},P${i + off},n`).join('\n');
res.rss_start = rss();
for (let k = 0; k < MAXK; k++) {
  const t = performance.now(); const r = await call(T, 'POST', H + `/accounts/${(k % 2 ? e : a).id}/import`, { csv: rows(10000, k * 10000), incomeCategoryId: ic.id, expenseCategoryId: ec.id }, 300000);
  const ims = Math.round(performance.now() - t);
  if (r.status !== 200) { res.stopped = { at: k * 10000, status: r.status, body: String(JSON.stringify(r.body)).slice(0, 200) }; break; }
  if (CPS.includes(k + 1)) { const n = (k + 1) * 10000;
    const cf = await timed(() => call(T, 'GET', H + '/reports/cashflow?from=2016-02&to=2026-01'));
    const sr = await timed(() => call(T, 'GET', H + `/search?q=P${n - 7}&limit=50`));
    const qr = await timed(() => call(T, 'POST', H + '/reports/query', { from: '2016-02-01', to: '2026-01-31', groupBy: ['month', 'type'], measures: ['sum', 'count'] }));
    const lat: number[] = []; let e5 = 0;
    await Promise.all(Array.from({ length: 20 }, async (_, w) => { for (let i = 0; i < 25; i++) { const s = performance.now(); const x = i % 3 === 0 ? await call(T, 'POST', H + '/transactions', { type: 'expense', accountId: a.id, amount: 100 + i, date: '2026-01-15', splits: [{ categoryId: ec.id, amount: 100 + i }] }) : i % 3 === 1 ? await call(T, 'GET', H + `/accounts/${a.id}/balance`) : await call(T, 'GET', H + '/budgets?month=2026-01'); lat.push(performance.now() - s); if (x.status >= 500 || x.status === 0) e5++; } }));
    lat.sort((x, y) => x - y);
    res.points.push({ n, rss_mb: rss(), import_ms: ims, cashflow_ms: cf.ms, cashflow_ok: cf.ok, search_ms: sr.ms, search_ok: sr.ok, query_ms: qr.ms, query_ok: qr.ok, p95_ms: Math.round(lat[Math.floor(lat.length * 0.95)]), errors_5xx: e5 });
    save(); console.log(JSON.stringify(res.points.at(-1)));
  }
}
save(); console.log('CAP done', JSON.stringify(res.stopped ?? 'ok'));
