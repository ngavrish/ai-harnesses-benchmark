/* global fetch */
/**
 * Generates the CHANGE3 migration fixture with the PREVIOUS server version (commit 0d5da8d, CHANGE.md + CHANGE2.md):
 *   node test/fixtures/change3/gen.mjs <path-to-old-server/dist/index.js>
 * Seeds a DATA_DIR over HTTP, records the old responses (expected.json) and snapshots the DB (v2.db, VACUUM INTO).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const here = path.dirname(new URL(import.meta.url).pathname);
const oldIndex = process.argv[2];
if (!oldIndex) throw new Error('usage: gen.mjs <old dist/index.js>');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-v2-'));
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

const email = 'migration3@example.com';
const password = 'password123';
token = (await api('POST', '/api/auth/register', { email, password })).token;
const hid = (await api('POST', '/api/households', { name: 'FO', baseCurrency: 'RUB' })).id;
const H = `/api/households/${hid}`;
const ent = async (b) => (await api('POST', `${H}/entities`, b)).id;
const R = await ent({ name: 'OOO Root', type: 'llc' });
const R2 = await ent({ name: 'OOO Sub', type: 'llc' });
const R3 = await ent({ name: 'OOO Assoc', type: 'llc' });
const R4 = await ent({ name: 'OOO Euro', type: 'llc' });
const F = await ent({ name: 'SAS Paris', type: 'llc', taxId: '732829320' });
const I = await ent({ name: 'Ivan', type: 'individual', residence: 'RU' });
await api('POST', `${H}/ownerships`, { ownerId: I, ownedId: R, percent: '100', from: '2024-01-01', to: null });
await api('POST', `${H}/ownerships`, { ownerId: R, ownedId: R2, percent: '70', from: '2024-01-01', to: null });
await api('POST', `${H}/ownerships`, { ownerId: R, ownedId: F, percent: '15', from: '2024-01-01', to: null });
await api('POST', `${H}/ownerships`, { ownerId: R, ownedId: R4, percent: '80', from: '2024-01-01', to: null });
await api('POST', `${H}/ownerships`, { ownerId: R, ownedId: R3, percent: '25', from: '2024-01-01', to: null });
for (const [id, fw, cur] of [[R, 'ru', 'RUB'], [R2, 'ru', 'RUB'], [R3, 'ru', 'RUB'], [R4, 'ru', 'EUR'], [F, 'fr', 'EUR']]) await api('PUT', `${H}/entities/${id}/books`, { framework: fw, currency: cur });
for (const [cur, d, rate] of [
  ['USD', '2024-01-01', '88'], ['USD', '2025-06-30', '92.5'], ['USD', '2025-12-31', '100'], ['USD', '2026-06-30', '95'], ['USD', '2026-12-31', '85'],
  ['EUR', '2024-01-01', '98'], ['EUR', '2025-06-30', '101'], ['EUR', '2025-12-31', '105'], ['EUR', '2026-06-30', '102'], ['EUR', '2026-12-31', '96'],
]) await api('PUT', `${H}/rates/${cur}/${d}`, { rate });
const E = (id) => `${H}/entities/${id}`;
const post = (id, date, journal, lines, label = 'Op') => api('POST', `${E(id)}/entries`, { date, journal, label, pieceRef: 'P1', lines });
await api('POST', `${E(R)}/chart`, { code: '76.01', name: 'Прочие' });
await api('POST', `${E(R)}/chart`, { code: '52.01', name: 'Валютный счёт USD', currency: 'USD' });
await api('POST', `${E(R)}/chart`, { code: '76.02', name: 'Расчёты USD', currency: 'USD' });
await api('POST', `${E(F)}/chart`, { code: '5121', name: 'BNP USD', currency: 'USD' });
await api('POST', `${E(F)}/chart`, { code: '5122', name: 'BNP EUR' });
await post(R, '2025-01-10', 'OD', [{ account: '51', debit: 10000000 }, { account: '80', credit: 10000000 }]);
await post(R, '2025-02-01', 'BQ', [{ account: '52.01', debit: 50000 }, { account: '51', credit: 4400000 }], 'Покупка USD');
await post(R, '2025-03-01', 'VE', [{ account: '62', debit: 600000, partnerId: R2 }, { account: '90.01', credit: 600000 }]);
await post(R, '2025-04-15', 'OD', [{ account: '76.01', debit: 5000 }, { account: '51', credit: 5000 }]);
await post(R, '2025-04-01', 'BQ', [{ account: '51', debit: 600000 }, { account: '62', credit: 600000, partnerId: R2 }]);
await post(R, '2025-07-01', 'OD', [{ account: '76.02', debit: 12345 }, { account: '91.01', credit: 1141913 }], 'Требование USD');
const rv = await post(R, '2025-05-01', 'OD', [{ account: '91.02', debit: 1234 }, { account: '51', credit: 1234 }]);
await api('POST', `${E(R)}/entries/${rv.id}/reverse`, { date: '2025-05-02' });
const fxR1 = await api('POST', `${E(R)}/fx-revaluation`, { date: '2025-12-31' });
await api('POST', `${E(R)}/close-year`, { year: 2025 });
await post(R, '2026-03-10', 'BQ', [{ account: '51', debit: 980000 }, { account: '91.02', debit: 20000 }, { account: '52.01', credit: 10000 }], 'Продажа USD');
const fxR2 = await api('POST', `${E(R)}/fx-revaluation`, { date: '2026-06-30' });
await post(R2, '2025-02-01', 'OD', [{ account: '51', debit: 2000000 }, { account: '80', credit: 2000000 }]);
await post(R2, '2025-03-01', 'AC', [{ account: '90.02', debit: 600000 }, { account: '60', credit: 600000, partnerId: R }]);
await post(R3, '2025-02-01', 'OD', [{ account: '51', debit: 400001 }, { account: '80', credit: 400001 }]);
await post(R4, '2025-01-20', 'OD', [{ account: '51', debit: 300000 }, { account: '80', credit: 300000 }]);
await post(R4, '2025-08-01', 'VE', [{ account: '62', debit: 45000 }, { account: '90.01', credit: 45000 }]);
await post(R4, '2026-02-01', 'BQ', [{ account: '51', debit: 45000 }, { account: '62', credit: 45000 }]);
await post(R4, '2026-05-01', 'AC', [{ account: '90.02', debit: 12000 }, { account: '60', credit: 12000 }]);
await post(F, '2025-01-05', 'OD', [{ account: '5122', debit: 5000000 }, { account: '101', credit: 5000000 }]);
await post(F, '2025-02-01', 'BQ', [{ account: '5121', debit: 100000 }, { account: '5122', credit: 89796 }], 'Achat USD');
await post(F, '2025-06-01', 'VE', [{ account: '411', debit: 120000 }, { account: '706', credit: 100000 }, { account: '44571', credit: 20000 }]);
await post(F, '2025-07-01', 'AC', [{ account: '606', debit: 30000 }, { account: '5122', credit: 30000 }]);
const fxF1 = await api('POST', `${E(F)}/fx-revaluation`, { date: '2025-12-31' });
await api('POST', `${E(F)}/close-year`, { year: 2025 });
await post(F, '2026-04-01', 'AC', [{ account: '606', debit: 2095 }, { account: '5121', credit: 2200 }], 'Achat USD');
const div = await api('POST', `${E(R)}/dividends`, { date: '2026-02-01', amount: 100000, pieceRef: 'DIV1' });
const fa = await api('POST', `${E(R)}/fixed-assets`, { name: 'Car', account: '01', cost: 120000, inServiceDate: '2026-01-15', usefulLifeMonths: 12 });
await post(R, '2026-01-15', 'AC', [{ account: '01', debit: 120000 }, { account: '51', credit: 120000 }]);
await api('POST', `${E(R)}/depreciation`, { through: '2026-06-30' });
const faF = await api('POST', `${E(F)}/fixed-assets`, { name: 'Bureau', account: '213', cost: 36000, inServiceDate: '2026-02-01', usefulLifeMonths: 24 });
await api('POST', `${E(F)}/depreciation`, { through: '2026-12-31' });
const fxF2 = await api('POST', `${E(F)}/fx-revaluation`, { date: '2026-12-31' });
console.log('fx', JSON.stringify([fxR1, fxR2, fxF1, fxF2].map((x) => x.entryIds.length)));

const expected = { email, password, hid, ids: { R, R2, R3, R4, F, I, dividend: div.id, assetR: fa.id, assetF: faF.id }, get: {} };
const paths = [
  `${H}/entities`, `${H}/ownerships`, `${H}/changes?since=0`,
  `${H}/consolidation?parentId=${R}&year=2025`, `${H}/consolidation?parentId=${R}&year=2026`,
  `${E(F)}/fec?year=2025`,
];
for (const id of [R, R2, R4, F]) {
  paths.push(`${E(id)}/books`, `${E(id)}/chart`, `${E(id)}/entries`, `${E(id)}/trial-balance?from=2025-01-01&to=2026-12-31`,
    `${E(id)}/income-statement?year=2025`, `${E(id)}/income-statement?year=2026`, `${E(id)}/vat?from=2025-01-01&to=2025-12-31`,
    `${E(id)}/fixed-assets`, `${E(id)}/dividends`, `${E(id)}/currency-balances?date=2025-12-31`, `${E(id)}/currency-balances?date=2026-12-31`);
}
paths.push(`${E(R)}/fixed-assets/${fa.id}/schedule`, `${E(F)}/fixed-assets/${faF.id}/schedule`);
for (const p of paths) expected.get[p.slice(H.length)] = await api('GET', p);
proc.kill('SIGTERM');
await new Promise((r) => proc.once('exit', r));
const db = new DatabaseSync(path.join(dir, 'budget.db'));
fs.rmSync(path.join(here, 'v2.db'), { force: true });
db.exec(`VACUUM INTO '${path.join(here, 'v2.db')}'`);
db.close();
fs.writeFileSync(path.join(here, 'expected.json'), JSON.stringify(expected, null, 1) + '\n');
fs.rmSync(dir, { recursive: true, force: true });
console.log('fixture written', fs.statSync(path.join(here, 'v2.db')).size, 'bytes');
