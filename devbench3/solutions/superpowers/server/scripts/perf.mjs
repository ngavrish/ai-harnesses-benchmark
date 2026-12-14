#!/usr/bin/env node
/**
 * Black-box performance check (docs/SERVER.md «Производительность (проверяется)», RULES/QUERY/AUDIT/BANKFEED).
 *
 * Starts the BUILT server (`npm run build` first) on a fresh DATA_DIR and talks to it over HTTP only.
 *   node scripts/perf.mjs                  # 50k checks, then grow to 500k and re-check, RSS
 *   PERF_MAX=50000 node scripts/perf.mjs   # stop after the 50k stage
 *   PERF_DATA_DIR=/path node scripts/perf.mjs   # keep the data dir (default: temp dir, removed at the end)
 * Exit code 1 if any limit is missed (or any 5xx is seen).
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX = Number(process.env.PERF_MAX || 500000);
const SECRET = 'perf-webhook-secret';
const results = [];
let failed = false;
let serverPid = 0;

function check(label, ms, limit) {
  const ok = ms < limit;
  if (!ok) failed = true;
  results.push({ label, ms: Math.round(ms), limit, ok });
  const cpu = serverPid ? cpuMs(serverPid) : 0;
  const info = serverPid ? `  [server rss ${rssMb(serverPid).toFixed(0)} MB, cpu +${cpu - lastCpu} ms since previous line]` : '';
  lastCpu = cpu;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${Math.round(ms)} ms (limit ${limit} ms)${info}`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on('error', reject);
  });
}

const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
let base = '';

/** Minimal HTTP JSON client (keep-alive). Returns {status, body, ms}. */
function api(method, p, body, token, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const t0 = performance.now();
    const req = http.request(
      base + p,
      {
        method,
        agent,
        headers: {
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const ms = performance.now() - t0;
          const txt = Buffer.concat(chunks).toString('utf8');
          let parsed = txt;
          try {
            parsed = txt ? JSON.parse(txt) : null;
          } catch {
            /* keep text */
          }
          resolve({ status: res.statusCode, body: parsed, ms, size: txt.length });
        });
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function must(r, what, status = 200) {
  if (r.status !== status) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.body;
}

/** Server process CPU time (user+system) in ms — less noisy than wall time on a shared machine. */
function cpuMs(pid) {
  const f = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
  return (Number(f[11]) + Number(f[12])) * 10;
}
let lastCpu = 0;

function rssMb(pid) {
  const s = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
  const m = /VmRSS:\s+(\d+)\s+kB/.exec(s);
  return m ? Number(m[1]) / 1024 : NaN;
}

// ---- deterministic data -------------------------------------------------------------------------------------------
let seed = 12345;
const rnd = () => {
  // 32-bit LCG in integer arithmetic (a float multiply loses the low bits and cycles quickly)
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const PAYEES = ['Lidl', 'Aldi', 'Uber', 'Shell', 'Amazon', 'Netflix', 'Starbucks', 'Ikea', 'Rewe', 'Gift for mom', 'Salary ACME', 'Pharmacy'];
const NOTES = ['', 'weekly shop', 'trip to Berlin', 'fuel', 'books', 'coffee', 'rent', 'gift', 'misc'];
let rowNo = 0;

function csvChunk(n) {
  const lines = ['date,amount,payee,note'];
  for (let i = 0; i < n; i++) {
    rowNo++;
    const y = 2017 + Math.floor(rnd() * 10);
    const m = 1 + Math.floor(rnd() * 12);
    const d = 1 + Math.floor(rnd() * 28);
    const income = rnd() < 0.15;
    const cents = 100 + Math.floor(rnd() * 99900);
    const amt = `${income ? '' : '-'}${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
    const payee = `${PAYEES[Math.floor(rnd() * PAYEES.length)]} ${rowNo}`;
    const note = NOTES[Math.floor(rnd() * NOTES.length)];
    lines.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')},${amt},${payee},${note}`);
  }
  return lines.join('\n');
}

// ---- server ---------------------------------------------------------------------------------------------------------
async function startServer(dataDir) {
  const port = await freePort();
  const entry = process.env.PERF_ENTRY || path.join(serverRoot, 'dist/index.js');
  if (!fs.existsSync(entry)) throw new Error('dist/index.js missing — run `npm run build` first');
  const proc = spawn(process.execPath, [entry], {
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      JWT_SECRET: 'perf-secret',
      RATE_LIMIT: '1000000',
      PAYBILL_WEBHOOK_SECRET: SECRET,
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20000;
  for (;;) {
    try {
      const r = await api('GET', '/api/health');
      if (r.status === 200) break;
    } catch {
      /* not yet */
    }
    if (Date.now() > deadline || proc.exitCode !== null) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  return proc;
}

async function payPlan(hid) {
  const ev = {
    id: `evt_perf_${hid}`,
    type: 'subscription.created',
    data: {
      subscription: { id: `sub_perf_${hid.slice(0, 8)}`, reference: hid, plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00.000Z', cancelAtPeriodEnd: false, version: 1 },
    },
  };
  const raw = JSON.stringify(ev);
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex');
  must(await api('POST', '/api/billing/webhook', raw, null, { 'PayBill-Signature': `t=${t},v1=${sig}` }), 'billing webhook');
}

// ---- stages ---------------------------------------------------------------------------------------------------------
async function main() {
  const keep = !!process.env.PERF_DATA_DIR;
  const dataDir = process.env.PERF_DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'fb-perf-'));
  fs.mkdirSync(dataDir, { recursive: true });
  const proc = await startServer(dataDir);
  serverPid = proc.pid;
  console.log(`server pid ${proc.pid} at ${base}, DATA_DIR ${dataDir}`);
  let fivexx = 0;
  try {
    // PERF_DATA_DIR with a previous run's perf-info.json: reuse its household and continue from its row count
    const infoPath = path.join(dataDir, 'perf-info.json');
    const prev = fs.existsSync(infoPath) ? JSON.parse(fs.readFileSync(infoPath, 'utf8')) : null;
    let token, hid, acc, acc2, inc, exp;
    if (prev) {
      token = must(await api('POST', '/api/auth/login', { email: prev.email, password: 'password1' }), 'login').token;
      ({ hid, acc, acc2, inc, exp } = prev);
      rowNo = prev.total;
      seed = 12345 + prev.total;
    } else {
      const email = `perf${Date.now()}@example.com`;
      token = must(await api('POST', '/api/auth/register', { email, password: 'password1' }), 'register', 201).token;
      hid = must(await api('POST', '/api/households', { name: 'Perf', baseCurrency: 'USD' }, token), 'household', 201).id;
      await payPlan(hid);
      acc = must(await api('POST', `/api/households/${hid}/accounts`, { name: 'Main', currency: 'USD', openingBalance: 0 }, token), 'account', 201);
      acc2 = must(await api('POST', `/api/households/${hid}/accounts`, { name: 'Cash', currency: 'USD', openingBalance: 0 }, token), 'account2', 201);
      inc = must(await api('POST', `/api/households/${hid}/categories`, { name: 'Wages', kind: 'income' }, token), 'cat', 201);
      exp = must(await api('POST', `/api/households/${hid}/categories`, { name: 'Groceries', kind: 'expense' }, token), 'cat', 201);
      fs.writeFileSync(infoPath, JSON.stringify({ email, hid, acc, acc2, inc, exp, total: 0 }));
    }
    const H = `/api/households/${hid}`;
    const plan = must(await api('GET', `${H}/billing`, undefined, token), 'billing').plan;
    if (plan === 'free') throw new Error('household is still on the free plan');
    let total = prev ? prev.total : 0;
    const importTo = async (target, label) => {
      while (total < target) {
        const csv = csvChunk(10000);
        const r = await api('POST', `${H}/accounts/${acc.id}/import`, { csv, incomeCategoryId: inc.id, expenseCategoryId: exp.id }, token);
        const b = must(r, 'import');
        if (b.imported !== 10000) throw new Error(`import: ${JSON.stringify(b).slice(0, 300)}`);
        total += b.imported;
        const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
        fs.writeFileSync(infoPath, JSON.stringify({ ...info, total }));
        check(`${label} import 10k (total ${total})`, r.ms, 5000);
      }
    };
    const timed = async (label, limit, f) => {
      await f(); // warm-up (statement cache, page cache)
      const r = await f();
      if (r.status >= 500) fivexx++;
      if (r.status !== 200) {
        failed = true;
        console.log(`FAIL ${label}: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
      }
      check(label, r.ms, limit);
      return r;
    };
    const searches = ['lidl', 'payee:uber', 'note:trip', 'type:income', 'account:main', 'category:groceries', 'amount:>500', 'amount:10..20', 'date:2021-03', '"gift for" OR shell', '(lidl OR aldi) -note:fuel', 'zzzznotfound'];
    const searchAll = async (label) => {
      let worst = 0;
      let worstQ = '';
      for (const s of searches) {
        await api('GET', `${H}/search?q=${encodeURIComponent(s)}`, undefined, token);
        const r = await api('GET', `${H}/search?q=${encodeURIComponent(s)}`, undefined, token);
        if (r.status !== 200) {
          failed = true;
          console.log(`FAIL search ${s}: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
        }
        if (r.ms > worst) {
          worst = r.ms;
          worstQ = s;
        }
      }
      check(`${label} search (worst of ${searches.length}: ${worstQ})`, worst, 500);
    };

    const load = async (label) => {
      const lat = [];
      let errs = 0;
      let n5 = 0;
      const client = async (ci) => {
        for (let i = 0; i < 50; i++) {
          const k = (ci * 50 + i) % 10;
          let r;
          if (k === 0) r = await api('POST', `${H}/transactions`, { type: 'expense', date: '2026-11-15', accountId: acc2.id, amount: 100 + i, splits: [{ categoryId: exp.id, amount: 100 + i }], payee: `Load ${ci}`, note: '' }, token);
          else if (k === 1) r = await api('PUT', `${H}/budgets/2026-${String((i % 12) + 1).padStart(2, '0')}/${exp.id}`, { limit: 1000 + ci * 50 + i, rollover: false }, token);
          else if (k === 2) r = await api('GET', `${H}/transactions?limit=50`, undefined, token);
          else if (k === 3) r = await api('GET', `${H}/accounts`, undefined, token);
          else if (k === 4) r = await api('GET', `${H}/reports/cashflow?from=2026-01&to=2026-12`, undefined, token);
          else if (k === 5) r = await api('GET', `${H}/budgets?month=2026-11`, undefined, token);
          else if (k === 6) r = await api('GET', `${H}/categories`, undefined, token);
          else if (k === 7) r = await api('GET', `${H}/transactions?accountId=${acc2.id}&limit=20`, undefined, token);
          else if (k === 8) r = await api('GET', `${H}/transactions?from=2026-11-01&to=2026-11-30&limit=100`, undefined, token);
          else r = await api('GET', `${H}/reports/categories?month=2026-11`, undefined, token);
          lat.push(r.ms);
          if (r.status >= 500) n5++;
          else if (r.status >= 400) errs++;
        }
      };
      await Promise.all(Array.from({ length: 20 }, (_, i) => client(i)));
      lat.sort((a, b) => a - b);
      const p95 = lat[Math.floor(lat.length * 0.95) - 1];
      fivexx += n5;
      console.log(`     ${label} load: ${lat.length} requests, p50 ${Math.round(lat[lat.length >> 1])} ms, max ${Math.round(lat[lat.length - 1])} ms, 4xx ${errs}, 5xx ${n5}`);
      if (n5) failed = true;
      check(`${label} load 20x50 p95 (5xx=${n5})`, p95, 300);
    };

    // ---------------- 50k ----------------
    const stage1 = Math.min(50000, MAX);
    await importTo(stage1, '50k');
    if (total <= 50000) {
    await timed('50k cashflow 120 months', 1000, () => api('GET', `${H}/reports/cashflow?from=2017-01&to=2026-12`, undefined, token));
    const ch = await timed('50k changes since=0', 3000, () => api('GET', `${H}/changes?since=0`, undefined, token));
    const cursor50 = ch.body.cursor;
    await searchAll('50k');
    for (let i = 0; i < 3; i++) {
      const seq = 1 + Math.floor(rnd() * cursor50);
      const r = await api('GET', `${H}/snapshot?seq=${seq}`, undefined, token);
      if (r.status !== 200) {
        failed = true;
        console.log(`FAIL snapshot ${seq}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
      }
      check(`50k snapshot seq=${seq}`, r.ms, 2000);
    }
    await timed('50k query month+category filtered', 1000, () =>
      api('POST', `${H}/reports/query`, { from: '2017-01-01', to: '2026-12-31', filter: '-note:fuel', groupBy: ['month', 'category'], measures: ['sum', 'count'] }, token),
    );
    await load('50k');
    }

    if (MAX > 50000) {
      // ---------------- 500k ----------------
      await importTo(MAX, '500k');
      await timed(`${MAX / 1000}k cashflow 120 months`, 1000, () => api('GET', `${H}/reports/cashflow?from=2017-01&to=2026-12`, undefined, token));
      await searchAll(`${MAX / 1000}k`);
      await timed(`${MAX / 1000}k query month+type sum+count`, 1500, () =>
        api('POST', `${H}/reports/query`, { from: '2017-01-01', to: '2026-12-31', groupBy: ['month', 'type'], measures: ['sum', 'count'] }, token),
      );
      const cur = must(await api('GET', `${H}/changes?since=${2 ** 40}`, undefined, token), 'cursor').cursor;
      await timed(`${MAX / 1000}k changes since=cursor-1000`, 300, () => api('GET', `${H}/changes?since=${cur - 1000}`, undefined, token));
      await load(`${MAX / 1000}k`);
    }
    const rss = rssMb(proc.pid);
    const ok = rss < 300;
    if (!ok) failed = true;
    results.push({ label: 'RSS', ms: Math.round(rss), limit: 300, ok });
    console.log(`${ok ? 'ok  ' : 'FAIL'} server RSS: ${rss.toFixed(1)} MB (limit 300 MB)`);
    if (fivexx) {
      failed = true;
      console.log(`FAIL 5xx responses: ${fivexx}`);
    }
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r)));
    agent.destroy();
    if (!keep) fs.rmSync(dataDir, { recursive: true, force: true });
  }
  if (process.env.PERF_JSON) fs.writeFileSync(process.env.PERF_JSON, JSON.stringify(results, null, 2));
  console.log(failed ? 'PERF: FAILED' : 'PERF: all checks passed');
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
