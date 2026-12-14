// Performance smoke test: node --import tsx scripts/perf.ts [targetTransactions]
import { T } from '../src/test/harness.js';

const target = Number(process.argv[2] ?? 50000);
const keep = process.env.PERF_DIR;
const t = await new T().start({ RATE_LIMIT: '100000' }, keep);
const h = await t.hh();
h.setPlan('family');
const acc = await h.account('Cash');
const eur = await h.account('Euro', 'EUR');
const inc = await h.category('Pay', 'income');
const exp = await h.category('Food');
await h.put('/rates/EUR/2000-01-01', { rate: '1.1' });
const time = async (label: string, fn: () => Promise<any>, limit: number) => {
  const s = performance.now();
  const r = await fn();
  const ms = performance.now() - s;
  console.log(`${ms > limit ? 'SLOW' : 'ok  '} ${label}: ${ms.toFixed(0)} ms (limit ${limit})${r?.status && r.status >= 300 ? ' status ' + r.status : ''}`);
  return r;
};
let n = 0;
while (n < target) {
  const rows = ['date,amount,payee,note'];
  for (let i = 0; i < 10000; i++) {
    const k = n + i;
    const d = new Date(Date.UTC(2016, 0, 1) + (k % 3650) * 86400000).toISOString().slice(0, 10);
    rows.push(`${d},${k % 3 ? '-' : ''}${(k % 997) + 1}.${k % 100},Payee ${k % 500},note ${k}`);
  }
  await time(`import 10k (at ${n})`, () => h.post(`/accounts/${(n / 10000) % 2 ? eur.id : acc.id}/import`, { csv: rows.join('\n'), incomeCategoryId: inc.id, expenseCategoryId: exp.id }), 5000);
  n += 10000;
}
await time('cashflow 120m', () => h.get('/reports/cashflow?from=2016-01&to=2025-12'), 1000);
if (target <= 50000) await time('changes since 0', () => h.get('/changes?since=0'), 3000);
const cur = (await h.get('/changes?since=' + (n + 5))).body.cursor;
await time('changes since cursor-1000', () => h.get(`/changes?since=${cur - 1000}`), 300);
await time('search', () => h.get('/search?q=' + encodeURIComponent('payee:"payee 42" amount:>5')), 500);
await time('query', () => h.post('/reports/query', { from: '2016-01-01', to: '2025-12-31', groupBy: ['month', 'type'], measures: ['sum', 'count'] }), 1500);
if (target <= 50000) await time('snapshot', () => h.get(`/snapshot?seq=${Math.floor(cur / 2)}`), 2000);
const lat: number[] = [];
let errors = 0;
await Promise.all(Array.from({ length: 20 }, async (_, c) => {
  for (let i = 0; i < 50; i++) {
    const s = performance.now();
    const r = i % 3 === 0
      ? await h.post('/transactions', { type: 'expense', date: '2025-05-05', accountId: acc.id, amount: 100, splits: [{ categoryId: exp.id, amount: 100 }], payee: 'load' + c })
      : i % 3 === 1 ? await h.get('/accounts') : await h.get('/transactions?limit=50');
    lat.push(performance.now() - s);
    if (r.status >= 500) errors++;
  }
}));
lat.sort((a, b) => a - b);
console.log(`load 20x50: p95 ${lat[Math.floor(lat.length * 0.95)].toFixed(0)} ms, 5xx ${errors}`);
console.log(`RSS ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB (server in-process)`);
await t.stop(!!keep);
