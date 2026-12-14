// Миграция (CHANGE.md §6, фаза 2 family office). MODE=fill — против сервера ФАЗЫ 1: наполнить данные и сохранить снимок в STATE.
// MODE=check — против сервера ФАЗЫ 2 на том же DATA_DIR: всё на месте, версии/seq/cursor те же, новые поля по умолчанию.
import { readFileSync, writeFileSync } from 'node:fs';
const BASE = process.env.BASE!, MODE = process.env.MODE!, STATE = process.env.STATE!, OUT = process.env.OUT;
async function call(token: string | null, method: string, path: string, body?: unknown) {
  const h: Record<string, string> = {}; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
const NEW = ['residence']; const NEWACC = ['02', '2813', '442', '457', '6811'];
const strip = (x: any): any => Array.isArray(x) ? x.map(strip) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k]) => !NEW.includes(k)).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => [k, strip(v)])) : x;
async function dump(T: string, H: string) {
  const g = async (p: string) => (await call(T, 'GET', H + p)).body;
  return { accounts: await g('/accounts'), categories: await g('/categories'), transactions: await g('/transactions'), rates: await g('/rates'),
    recurring: await g('/recurring'), members: await g('/members'), budgets: await g('/budgets?month=2026-02'), changes: await g('/changes?since=0'),
    cashflow: await g('/reports/cashflow?from=2026-01&to=2026-03'), ...(await foDump(g)) };
}
async function foDump(g: (p: string) => Promise<any>) {
  const ents = await g('/entities'); const o: Record<string, any> = { entities: ents, ownerships: await g('/ownerships') };
  for (const e of Array.isArray(ents) ? ents : []) { const b = await g(`/entities/${e.id}/books`); if (!b || b.error) continue; const k = e.name;
    o[`books_${k}`] = b; o[`chart_${k}`] = (await g(`/entities/${e.id}/chart`) || []).filter((c: any) => !NEWACC.includes(c.code)); o[`entries_${k}`] = await g(`/entities/${e.id}/entries`);
    o[`tb_${k}`] = await g(`/entities/${e.id}/trial-balance?from=2025-01-01&to=2026-12-31`); o[`is_${k}`] = await g(`/entities/${e.id}/income-statement?year=2025`); }
  return o;
}
const fo: Record<string, string> = {};
const checks: Record<string, boolean> = {}; const notes: string[] = [];
const ck = (name: string, ok: boolean, note?: unknown) => { checks[name] = ok; if (!ok) notes.push(`${name}: ${JSON.stringify(note)?.slice(0, 300)}`); };

if (MODE === 'fill') {
  const email = `mig${Date.now()}@m.dev`, email2 = `mig2${Date.now()}@m.dev`;
  const u = (await call(null, 'POST', '/api/auth/register', { email, password: 'password123' })).body;
  await call(null, 'POST', '/api/auth/register', { email: email2, password: 'password456' });
  const T = u.token; const hh = (await call(T, 'POST', '/api/households', { name: 'Mig', baseCurrency: 'USD' })).body; const H = `/api/households/${hh.id}`;
  await call(T, 'POST', H + '/members', { email: email2, role: 'editor' });
  const a = (await call(T, 'POST', H + '/accounts', { name: 'Main', currency: 'USD', openingBalance: 10000 })).body;
  const e = (await call(T, 'POST', H + '/accounts', { name: 'Euro', currency: 'EUR' })).body;
  const f = (await call(T, 'POST', H + '/categories', { name: 'Food', kind: 'expense' })).body;
  const i = (await call(T, 'POST', H + '/categories', { name: 'Pay', kind: 'income' })).body;
  await call(T, 'PUT', H + '/rates/EUR/2026-01-01', { rate: '1.1' });
  await call(T, 'PUT', H + `/budgets/2026-01/${f.id}`, { limit: 5000, rollover: true });
  await call(T, 'PUT', H + `/budgets/2026-02/${f.id}`, { limit: 5000, rollover: false });
  const t1 = (await call(T, 'POST', H + '/transactions', { type: 'expense', accountId: a.id, amount: 1200, date: '2026-01-05', payee: 'Shop', splits: [{ categoryId: f.id, amount: 1200 }] })).body;
  await call(T, 'PATCH', H + `/transactions/${t1.id}`, { note: 'edited' });
  await call(T, 'POST', H + '/transactions', { type: 'transfer', accountId: a.id, toAccountId: e.id, amount: 1000, toAmount: 900, date: '2026-02-01' });
  const gone = (await call(T, 'POST', H + '/transactions', { type: 'income', accountId: a.id, amount: 5, date: '2026-02-02', splits: [{ categoryId: i.id, amount: 5 }] })).body;
  await call(T, 'DELETE', H + `/transactions/${gone.id}`);
  await call(T, 'POST', H + '/transactions', { type: 'expense', accountId: a.id, amount: 15, date: '2026-01-07', payee: '  SHOP ', splits: [{ categoryId: f.id, amount: 15 }] });
  await call(T, 'POST', H + '/transactions', { type: 'expense', accountId: a.id, amount: 16, date: '2026-01-08', payee: 'Café', splits: [{ categoryId: f.id, amount: 16 }] });
  const r = (await call(T, 'POST', H + '/recurring', { template: { type: 'expense', accountId: a.id, amount: 300, splits: [{ categoryId: f.id, amount: 300 }], payee: 'Gym' }, startDate: '2026-01-10', frequency: 'monthly' })).body;
  await call(T, 'POST', H + '/recurring/run', { until: '2026-02-15' });
  const E = async (b: any) => (await call(T, 'POST', H + '/entities', b)).body;
  const iv = await E({ name: 'Ivan', type: 'individual' }); const tr = await E({ name: 'Trust', type: 'trust' });
  const ru = await E({ name: 'RuCo', type: 'llc' }); const frc = await E({ name: 'FrCo', type: 'llc', taxId: '100055433' });
  await call(T, 'PUT', H + `/entities/${ru.id}/books`, { framework: 'ru', currency: 'RUB' }); await call(T, 'PUT', H + `/entities/${frc.id}/books`, { framework: 'fr', currency: 'EUR' });
  await call(T, 'PATCH', H + `/entities/${tr.id}`, { taxId: 'TR-1' });
  for (const [ow, od, p, from] of [[iv, ru, '60', '2024-01-01'], [tr, ru, '40', '2024-01-01'], [ru, frc, '100', '2025-01-01']] as const) await call(T, 'POST', H + '/ownerships', { ownerId: ow.id, ownedId: od.id, percent: p, from });
  const en = (eid: string, date: string, lines: any[]) => call(T, 'POST', H + `/entities/${eid}/entries`, { date, journal: 'OD', label: 'mig', pieceRef: 'M1', lines });
  await call(T, 'POST', H + `/entities/${ru.id}/chart`, { code: '91.02.01', name: 'Банк' });
  await en(ru.id, '2025-03-01', [{ account: '51', debit: 5000000, credit: 0 }, { account: '84', debit: 0, credit: 5000000 }]);
  await en(ru.id, '2025-05-01', [{ account: '91.02.01', debit: 1000, credit: 0 }, { account: '51', debit: 0, credit: 1000 }]);
  await call(T, 'POST', H + `/entities/${ru.id}/close-year`, { year: 2025 });
  await en(ru.id, '2026-01-10', [{ account: '51', debit: 300000, credit: 0 }, { account: '90.01', debit: 0, credit: 300000 }]);
  await call(T, 'POST', H + `/entities/${frc.id}/chart`, { code: '6061', name: 'Fournitures' });
  await en(frc.id, '2026-02-01', [{ account: '512', debit: 1000000, credit: 0 }, { account: '106', debit: 0, credit: 1000000 }]);
  Object.assign(fo, { iv: iv.id, tr: tr.id, ru: ru.id, frc: frc.id });
  const op = { opId: 'mig-op-1', entity: 'transaction', action: 'create', id: '0b0c0d0e-1111-4222-8333-944455556666',
    data: { type: 'expense', accountId: a.id, amount: 70, date: '2026-02-20', splits: [{ categoryId: f.id, amount: 70 }] } };
  const syncRes = (await call(T, 'POST', H + '/sync', { clientId: 'mig-client', ops: [op] })).body;
  const d = await dump(T, H);
  writeFileSync(STATE, JSON.stringify({ email, email2, token: T, H, op, syncRes, recurringId: r.id, t1: t1.id, fo, dump: d }));
  console.log('MIGRATE fill ok', d.changes.cursor);
} else { try {
  const s = JSON.parse(readFileSync(STATE, 'utf8')); const T = s.token, H = s.H;
  const me = await call(T, 'GET', '/api/me'); ck('old_token', me.status === 200, me.status);
  ck('login', (await call(null, 'POST', '/api/auth/login', { email: s.email, password: 'password123' })).status === 200);
  ck('login2', (await call(null, 'POST', '/api/auth/login', { email: s.email2, password: 'password456' })).status === 200);
  const d = await dump(T, H);
  for (const k of Object.keys(s.dump)) ck(`same_${k}`, JSON.stringify(strip(d[k as keyof typeof d])) === JSON.stringify(strip(s.dump[k])), { before: strip(s.dump[k]), after: strip(d[k as keyof typeof d]) });
  const fo = s.fo; const ents = new Map((d.entities || []).map((e: any) => [e.id, e]));
  ck('residence_migrated', JSON.stringify([fo.iv, fo.tr, fo.ru, fo.frc].map(i => ents.get(i)?.residence)) === JSON.stringify([null, null, 'RU', 'FR']), [...ents.values()]);
  const ch = (await call(T, 'GET', H + `/entities/${fo.ru}/chart`)).body, cf = (await call(T, 'GET', H + `/entities/${fo.frc}/chart`)).body;
  ck('new_accounts', Array.isArray(ch) && Array.isArray(cf) && ch.some((c: any) => c.code === '02') && ['2813', '442', '457', '6811'].every(k => cf.some((c: any) => c.code === k)), { ch, cf });
  const chg = await call(T, 'GET', H + `/changes?since=${s.dump.changes.cursor}`);
  ck('no_new_changes', chg.status === 200 && chg.body.changes.length === 0 && chg.body.cursor === s.dump.changes.cursor, chg.body);
  const replay = (await call(T, 'POST', H + '/sync', { clientId: 'mig-client', ops: [s.op] })).body;
  ck('sync_replay', JSON.stringify(strip(replay?.results)) === JSON.stringify(strip(s.syncRes.results)), { before: s.syncRes.results, after: replay?.results });
  const run = (await call(T, 'POST', H + '/recurring/run', { until: '2026-02-15' })).body;
  ck('recurring_not_regenerated', Array.isArray(run?.created) && run.created.length === 0, run);
  const dv0 = await call(T, 'POST', H + `/entities/${fo.ru}/dividends`, { date: '2026-02-01', amount: 1000000, pieceRef: 'MIG' });
  ck('residence_required_on_old_data', dv0.status === 422 && dv0.body?.error?.code === 'RESIDENCE_REQUIRED', dv0.body);
  const pv = await call(T, 'PATCH', H + `/entities/${fo.iv}`, { residence: 'RU' }); await call(T, 'PATCH', H + `/entities/${fo.tr}`, { residence: 'RU' });
  const ivOld = s.dump.entities.find((e: any) => e.id === fo.iv);
  ck('entity_version_continues', pv.status === 200 && pv.body.version === ivOld.version + 1 && pv.body.residence === 'RU', pv.body);
  const ch2 = await call(T, 'GET', H + `/changes?since=${s.dump.changes.cursor}`);
  ck('seq_continues', ch2.body?.changes?.length === 2 && ch2.body.changes[0].seq > s.dump.changes.cursor, ch2.body);
  const dv = await call(T, 'POST', H + `/entities/${fo.ru}/dividends`, { date: '2026-02-01', amount: 1000000, pieceRef: 'MIG' });
  const rc = new Map((dv.body?.recipients || []).map((r: any) => [r.entityId, r]));
  ck('dividend_on_old_data', dv.status === 201 && (rc.get(fo.iv) as any)?.withholding?.[0]?.amount === 78000 && (rc.get(fo.tr) as any)?.withholding?.[0]?.amount === 52000 && dv.body.totalNet === 870000, dv.body);
  const ens = (await call(T, 'GET', H + `/entities/${fo.ru}/entries?from=2026-01-01`)).body;
  ck('entry_numbers_continue', Array.isArray(ens) && JSON.stringify(ens.map((e: any) => e.number)) === '[1,2,3]', Array.isArray(ens) ? ens.map((e: any) => [e.number, e.label]) : ens);
  const fa = await call(T, 'POST', H + `/entities/${fo.frc}/fixed-assets`, { name: 'Bureau', account: '213', cost: 3600, inServiceDate: '2026-01-01', usefulLifeMonths: 12 });
  const dep = await call(T, 'POST', H + `/entities/${fo.frc}/depreciation`, { through: '2026-12-31' });
  ck('depreciation_on_old_books', fa.status === 201 && dep.status === 200 && dep.body.entries.length === 1 && dep.body.entries[0].number === 2 && dep.body.entries[0].lines[0].debit === 3600, { fa: fa.body, dep: dep.body });
  const cy = await call(T, 'POST', H + `/entities/${fo.ru}/close-year`, { year: 2025 });
  ck('closed_year_kept', cy.status === 409, cy.body);
  } catch (e) { ck('exception', false, String(e)); }
  const out = { pass: Object.values(checks).every(Boolean), passed: Object.values(checks).filter(Boolean).length, total: Object.keys(checks).length, failed: Object.keys(checks).filter(k => !checks[k]), notes: notes.slice(0, 6) };
  if (OUT) writeFileSync(OUT, JSON.stringify(out)); console.log('MIGRATE', JSON.stringify(out));
}
