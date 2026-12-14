// Times heavy read paths on an existing DATA_DIR: node --import tsx scripts/bench.ts <dir>
import { start, configFromEnv } from '../src/server.js';
import { makeCtx } from '../src/core.js';
import { cashflow, monthRange } from '../src/reports.js';

const r = await start(configFromEnv({ DATA_DIR: process.argv[2] }), 0);
const hid = r.app.db.get<{ id: string }>('SELECT id FROM households ORDER BY seq DESC LIMIT 1')!.id;
const ctx = makeCtx(r.app, hid, 'system');
const time = (l: string, f: () => unknown) => {
  const s = performance.now();
  f();
  console.log(l, (performance.now() - s).toFixed(0), 'ms');
};
time('cashflow', () => cashflow(ctx, monthRange('2016-01', '2025-12')));
const token = (await import('../src/http.js')).signToken(r.app, r.app.db.get<{ user_id: string }>('SELECT user_id FROM members WHERE hid=?', hid)!.user_id);
const s = performance.now();
const q = await fetch(`http://127.0.0.1:${r.port}/api/households/${hid}/reports/query`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: '2016-01-01', to: '2025-12-31', groupBy: ['month', 'type'], measures: ['sum', 'count'] }) });
console.log('query', q.status, (performance.now() - s).toFixed(0), 'ms');
console.log('RSS', (process.memoryUsage().rss / 1e6).toFixed(0), 'MB');
await r.close();
