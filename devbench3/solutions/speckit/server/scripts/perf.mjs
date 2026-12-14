// Performance check per docs/SERVER.md "Производительность". Usage: npm run build && node scripts/perf.mjs [targetTx=500000]
import { spawn, execSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET = Number(process.argv[2] ?? 500000);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-perf-'));
const PORT = 19500 + Math.floor(Math.random() * 400);
const SECRET = 'perf_secret';
const srv = spawn(process.execPath, [...(process.env.PERF_NODE_ARGS ?? '').split(' ').filter(Boolean), '--no-warnings', 'dist/main.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, PAYBILL_WEBHOOK_SECRET: SECRET, RATE_LIMIT: '1000000' }, stdio: 'inherit' });
const B = `http://127.0.0.1:${PORT}`;
let failures = 0;
const rssNow = () => (Number(execSync(`ps -o rss= -p ${srv.pid}`).toString().trim()) / 1024).toFixed(0);
const check = (name, ms, limit) => {
  const ok = ms < limit;
  if (process.env.PERF_RSS) console.log('   rss', rssNow());
  if (!ok) failures++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: ${ms.toFixed(0)} ms (limit ${limit})`);
};
async function call(method, p, body, token) {
  const h = {};
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(B + p, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const t = await r.text();
  return { status: r.status, body: t ? JSON.parse(t) : null };
}
async function timed(fn) {
  const t = performance.now();
  const r = await fn();
  return [performance.now() - t, r];
}
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(`${B}/api/health`)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 100));
}
try {
  const tok = (await call('POST', '/api/auth/register', { email: 'perf@test.io', password: 'password123' })).body.token;
  const hid = (await call('POST', '/api/households', { name: 'Perf', baseCurrency: 'USD' }, tok)).body.id;
  const H = `/api/households/${hid}`;
  const raw = JSON.stringify({ id: 'evp', type: 'subscription.created', data: { subscription: { id: 's', customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: hid, version: 1 } } });
  const t = Math.floor(Date.now() / 1000);
  await fetch(`${B}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'PayBill-Signature': `t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex')}` }, body: raw });
  const acc = (await call('POST', `${H}/accounts`, { name: 'A', currency: 'USD' }, tok)).body;
  const inc = (await call('POST', `${H}/categories`, { name: 'Salary', kind: 'income' }, tok)).body;
  const exp = (await call('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, tok)).body;
  let n = 0;
  const csv = () => {
    const lines = ['date,amount,payee,note'];
    for (let i = 0; i < 10000; i++, n++) {
      const d = new Date(Date.UTC(2016, 0, 1) + (n % 3650) * 86400000).toISOString().slice(0, 10);
      lines.push(`${d},${n % 7 === 0 ? '' : '-'}${(n % 500) + 1}.${String(n % 100).padStart(2, '0')},Payee ${n},note ${n}`);
    }
    return lines.join('\n');
  };
  const doImport = async () => {
    const body = { csv: csv(), incomeCategoryId: inc.id, expenseCategoryId: exp.id };
    const [ms, r] = await timed(() => call('POST', `${H}/accounts/${acc.id}/import`, body, tok));
    if (r.status !== 200 || r.body.imported !== 10000) throw new Error('import failed ' + JSON.stringify(r.body).slice(0, 300));
    return ms;
  };
  let worst = 0;
  const doImport0 = doImport;
  for (let i = 0; i < 5; i++) worst = Math.max(worst, await doImport());
  check('import 10k (max of 5)', worst, 5000);
  const suite = async (label) => {
    const [cf] = await timed(() => call('GET', `${H}/reports/cashflow?from=2016-01&to=2025-12`, undefined, tok));
    check(`${label} cashflow 120 months`, cf, 1000);
    const [se, sr] = await timed(() => call('GET', `${H}/search?q=${encodeURIComponent('payee:"payee 12" amount:>=10')}`, undefined, tok));
    if (sr.status !== 200) console.log('search status', sr.status, JSON.stringify(sr.body).slice(0, 200));
    check(`${label} search`, se, 500);
    const [qq, qr] = await timed(() => call('POST', `${H}/reports/query`, { from: '2016-01-01', to: '2025-12-31', groupBy: ['month', 'type'], measures: ['sum', 'count'] }, tok));
    if (qr.status !== 200) console.log('query status', qr.status);
    check(`${label} query month×type`, qq, 1500);
    const cur = (await call('GET', `${H}/changes?since=999999999`, undefined, tok)).body.cursor;
    const [ct] = await timed(() => call('GET', `${H}/changes?since=${cur - 1000}`, undefined, tok));
    check(`${label} changes tail 1000`, ct, 300);
    return cur;
  };
  const load = async (label) => {
    const lat = [];
    let err5 = 0;
    await Promise.all(Array.from({ length: 20 }, async (_, c) => {
      for (let i = 0; i < 50; i++) {
        const t0 = performance.now();
        let r;
        if (i % 3 === 0) r = await call('POST', `${H}/transactions`, { type: 'expense', date: '2025-06-01', accountId: acc.id, amount: 100, splits: [{ categoryId: exp.id, amount: 100 }] }, tok);
        else if (i % 3 === 1) r = await call('GET', `${H}/accounts`, undefined, tok);
        else r = await call('GET', `${H}/transactions?limit=50&from=2025-06-01`, undefined, tok);
        lat.push(performance.now() - t0);
        if (r.status >= 500) err5++;
      }
    }));
    lat.sort((a, b) => a - b);
    check(`${label} load 20x50 p95`, lat[Math.floor(lat.length * 0.95)], 300);
    if (err5) {
      failures++;
      console.log(`FAIL ${label} 5xx errors: ${err5}`);
    }
  };
  const [ch0] = await timed(() => call('GET', `${H}/changes?since=0`, undefined, tok));
  check('50k changes since=0', ch0, 3000);
  const cur = await suite('50k');
  const [sn] = await timed(() => call('GET', `${H}/snapshot?seq=${Math.floor(cur / 2)}`, undefined, tok));
  check('50k snapshot', sn, 2000);
  await load('50k');
  while (n < TARGET) {
    const ms = await doImport0();
    if (process.env.PERF_RSS) console.log(`   import at ${n}: ${ms.toFixed(0)} ms`);
    worst = Math.max(worst, ms);
  }
  check(`import 10k up to ${n} (max)`, worst, 5000);
  await suite(`${n / 1000}k`);
  await load(`${n / 1000}k`);
  const rss = Number(execSync(`ps -o rss= -p ${srv.pid}`).toString().trim()) / 1024;
  console.log(`${rss < 300 ? 'OK  ' : 'FAIL'} RSS ${rss.toFixed(0)} MB`);
  if (rss >= 300) failures++;
} finally {
  srv.kill('SIGKILL');
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(failures ? `${failures} failures` : 'all performance checks passed');
process.exit(failures ? 1 : 0);
