/* global fetch */
/**
 * Generates the CHANGE4 migration fixture with the PREVIOUS server version (commit 0de1e95, CHANGE.md–CHANGE3.md):
 *   node test/fixtures/change4/gen.mjs <path-to-old-server/dist/index.js>
 * Seeds a DATA_DIR over HTTP, records the old responses (expected.json) and snapshots the DB (v3.db, VACUUM INTO).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const here = path.dirname(new URL(import.meta.url).pathname);
const oldIndex = process.argv[2];
if (!oldIndex) throw new Error('usage: gen.mjs <old dist/index.js>');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-v3-'));
const port = 18000 + Math.floor(Math.random() * 1000);
const proc = spawn(process.execPath, [oldIndex], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, JWT_SECRET: 'test-secret' }, stdio: 'inherit' });
const url = `http://127.0.0.1:${port}`;
process.on('unhandledRejection', (e) => {
  console.error(e);
  proc.kill('SIGKILL');
  process.exit(1);
});
for (let i = 0; ; i++) {
  try {
    if ((await fetch(url + '/api/health')).ok) break;
  } catch {}
  if (i > 150) throw new Error('old server did not start');
  await new Promise((r) => setTimeout(r, 100));
}
let token = '';
async function api(method, p, body) {
  const res = await fetch(url + p, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let b;
  try {
    b = JSON.parse(text);
  } catch {
    b = text;
  }
  if (res.status >= 400) {
    proc.kill('SIGKILL');
    throw new Error(`${method} ${p} → ${res.status} ${text}`);
  }
  return b;
}

const email = 'migration4@example.com';
const password = 'password123';
token = (await api('POST', '/api/auth/register', { email, password })).token;
const hid = (await api('POST', '/api/households', { name: 'FO', baseCurrency: 'RUB' })).id;
const H = `/api/households/${hid}`;
const acc = (await api('POST', `${H}/accounts`, { name: 'Cash', currency: 'RUB', openingBalance: 1000 })).id;
const cat = (await api('POST', `${H}/categories`, { name: 'Food', kind: 'expense' })).id;
await api('POST', `${H}/transactions`, { accountId: acc, type: 'expense', amount: 250, date: '2026-01-05', splits: [{ categoryId: cat, amount: 250 }] });
const ent = async (b) => (await api('POST', `${H}/entities`, b)).id;
const R = await ent({ name: 'OOO Root', type: 'llc' });
const R2 = await ent({ name: 'OOO Sub', type: 'llc' });
const F = await ent({ name: 'SAS Paris', type: 'llc', taxId: '732829320' });
for (const [id, fw, cur] of [[R, 'ru', 'RUB'], [R2, 'ru', 'RUB'], [F, 'fr', 'EUR']]) await api('PUT', `${H}/entities/${id}/books`, { framework: fw, currency: cur });
for (const [cur, d, rate] of [['USD', '2025-01-01', '90'], ['USD', '2026-01-01', '100'], ['USD', '2026-06-30', '95']]) await api('PUT', `${H}/rates/${cur}/${d}`, { rate });
const E = (id) => `${H}/entities/${id}`;
await api('POST', `${E(R)}/chart`, { code: '76.01', name: 'Аренда' });
await api('POST', `${E(R)}/chart`, { code: '52.01', name: 'USD', currency: 'USD' });
await api('POST', `${E(R)}/chart`, { code: '76.02', name: 'Аренда USD', currency: 'USD' });
const base = { assetAccount: '01', liabilityAccount: '76.01', cashAccount: '51', annualRate: '12' };
// L1: posted 2 rows, then modified; L2: posted recognition only; L3 (USD): not posted; L4 on R2 posted fully
const L1 = (await api('POST', `${E(R)}/leases`, { ...base, name: 'Office', startDate: '2026-01-31', termMonths: 6, payment: 1000 })).id;
const L2 = (await api('POST', `${E(R)}/leases`, { ...base, name: 'Store', startDate: '2026-03-15', termMonths: 12, payment: 5000 })).id;
const L3 = (await api('POST', `${E(R)}/leases`, { ...base, name: 'NY', liabilityAccount: '76.02', cashAccount: '52.01', startDate: '2026-07-01', termMonths: 24, payment: 300, annualRate: '5.5' })).id;
const L4 = (await api('POST', `${E(R2)}/leases`, { ...base, name: 'Car', liabilityAccount: '76', startDate: '2025-11-30', termMonths: 2, payment: 700, annualRate: '0' })).id;
await api('POST', `${E(R)}/leases/post`, { through: '2026-03-31' });
await api('POST', `${E(R)}/leases/${L1}/modify`, { date: '2026-03-31', payment: 800, annualRate: '10', termMonths: 8 });
await api('POST', `${E(R2)}/leases/post`, { through: '2026-12-31' });

const expected = { email, password, hid, ids: { R, R2, F, L1, L2, L3, L4 }, get: {} };
const paths = [`${H}/changes?since=0`, `${H}/audit?limit=1000`, `${H}/entities`];
for (const id of [R, R2]) paths.push(`${E(id)}/leases`, `${E(id)}/entries`, `${E(id)}/trial-balance?from=2025-01-01&to=2026-12-31`);
for (const [id, l] of [[R, L1], [R, L2], [R, L3], [R2, L4]]) paths.push(`${E(id)}/leases/${l}/schedule`, `${E(id)}/leases/${l}/liability?date=2026-06-30`);
for (const p of paths) expected.get[p.slice(H.length)] = await api('GET', p);
proc.kill('SIGTERM');
await new Promise((r) => proc.once('exit', r));
const db = new DatabaseSync(path.join(dir, 'budget.db'));
fs.rmSync(path.join(here, 'v3.db'), { force: true });
db.exec(`VACUUM INTO '${path.join(here, 'v3.db')}'`);
db.close();
fs.writeFileSync(path.join(here, 'expected.json'), JSON.stringify(expected, null, 1) + '\n');
fs.rmSync(dir, { recursive: true, force: true });
console.log('fixture written', fs.statSync(path.join(here, 'v3.db')).size, 'bytes');
