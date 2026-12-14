// Миграция фазы 3 (CHANGE2.md §7). MODE=fill — против сервера ФАЗЫ 2 (с данными изменения №1): наполнить и сохранить снимок в STATE.
// MODE=check — против сервера ФАЗЫ 3 на том же DATA_DIR: всё на месте, строки проводок получили currency/currencyAmount, новые функции работают на старых данных.
import { readFileSync, writeFileSync } from 'node:fs';
const BASE = process.env.BASE!, MODE = process.env.MODE!, STATE = process.env.STATE!, OUT = process.env.OUT;
async function call(token: string | null, method: string, path: string, body?: unknown) {
  const h: Record<string, string> = {}; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let b: any = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } return { status: r.status, body: b };
}
const NEWACC = ['1515', '476', '477', '666', '6865', '766']; const NEWLINE = ['currency', 'currencyAmount']; const NEWCONS = ['currency', 'translation', 'totalTranslation', 'associates', 'totalAssociates'];
const sortK = (x: any): any => Array.isArray(x) ? x.map(sortK) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => [k, sortK(v)])) : x;
const noLine = (es: any) => Array.isArray(es) ? es.map((e: any) => ({ ...e, lines: (e.lines || []).map((l: any) => Object.fromEntries(Object.entries(l).filter(([k]) => !NEWLINE.includes(k)))) })) : es;
const norm = (k: string, v: any) => sortK(k.startsWith('entries_') ? noLine(v) : k.startsWith('cons_') && v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([kk]) => !NEWCONS.includes(kk))) : k.startsWith('close_') ? noLine(v?.entries) : v);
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
    o[`tb_${k}`] = await g(`/entities/${e.id}/trial-balance?from=2025-01-01&to=2026-12-31`); o[`is_${k}`] = await g(`/entities/${e.id}/income-statement?year=2025`); o[`is26_${k}`] = await g(`/entities/${e.id}/income-statement?year=2026`);
    o[`div_${k}`] = await g(`/entities/${e.id}/dividends`); const fa = await g(`/entities/${e.id}/fixed-assets`); o[`fa_${k}`] = fa;
    for (const x of Array.isArray(fa) ? fa : []) o[`sch_${k}_${x.name}`] = await g(`/entities/${e.id}/fixed-assets/${x.id}/schedule`);
    if (b.framework === 'fr') o[`fec_${k}`] = await g(`/entities/${e.id}/fec?year=2025`);
    o[`cons_${k}`] = await g(`/consolidation?parentId=${e.id}&year=2026`); }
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
  const iv = await E({ name: 'Ivan', type: 'individual', residence: 'RU' }); const tr = await E({ name: 'Trust', type: 'trust', residence: 'RU' });
  const ru = await E({ name: 'RuCo', type: 'llc', residence: 'RU' }); const frc = await E({ name: 'FrCo', type: 'llc', taxId: '100055433', residence: 'FR' });
  await call(T, 'PUT', H + `/entities/${ru.id}/books`, { framework: 'ru', currency: 'RUB' }); await call(T, 'PUT', H + `/entities/${frc.id}/books`, { framework: 'fr', currency: 'EUR' });
  for (const [ow, od, p, from] of [[iv, ru, '60', '2024-01-01'], [tr, ru, '40', '2024-01-01'], [ru, frc, '100', '2025-01-01']] as const) await call(T, 'POST', H + '/ownerships', { ownerId: ow.id, ownedId: od.id, percent: p, from });
  const en = (eid: string, date: string, lines: any[]) => call(T, 'POST', H + `/entities/${eid}/entries`, { date, journal: 'OD', label: 'mig', pieceRef: 'M1', lines });
  await call(T, 'POST', H + `/entities/${ru.id}/chart`, { code: '90.02.01', name: 'Себестоимость' });
  await en(ru.id, '2025-03-01', [{ account: '51', debit: 5000000, credit: 0 }, { account: '84', debit: 0, credit: 5000000 }]);
  await en(ru.id, '2025-05-01', [{ account: '90.02.01', debit: 1000, credit: 0 }, { account: '51', debit: 0, credit: 1000 }]);
  await call(T, 'POST', H + `/entities/${ru.id}/close-year`, { year: 2025 });
  await en(ru.id, '2026-01-10', [{ account: '51', debit: 300000, credit: 0 }, { account: '90.01', debit: 0, credit: 300000 }]);
  const dv = await call(T, 'POST', H + `/entities/${ru.id}/dividends`, { date: '2026-02-01', amount: 1000000, pieceRef: 'D1' });
  await call(T, 'POST', H + `/entities/${ru.id}/fixed-assets`, { name: 'Server', account: '01', cost: 120000, inServiceDate: '2026-01-15', usefulLifeMonths: 12 });
  await call(T, 'POST', H + `/entities/${ru.id}/depreciation`, { through: '2026-03-31' });
  await call(T, 'POST', H + `/entities/${frc.id}/chart`, { code: '6061', name: 'Fournitures' });
  await en(frc.id, '2025-02-01', [{ account: '512', debit: 1000000, credit: 0 }, { account: '106', debit: 0, credit: 1000000 }]);
  await en(frc.id, '2025-03-01', [{ account: '6061', debit: 1000, credit: 0 }, { account: '512', debit: 0, credit: 1000 }]);
  await call(T, 'POST', H + `/entities/${frc.id}/close-year`, { year: 2025 });
  await en(frc.id, '2026-02-01', [{ account: '512', debit: 500, credit: 0 }, { account: '706', debit: 0, credit: 500 }]);
  Object.assign(fo, { iv: iv.id, tr: tr.id, ru: ru.id, frc: frc.id, dv: dv.status });
  const op = { opId: 'mig-op-1', entity: 'transaction', action: 'create', id: '0b0c0d0e-1111-4222-8333-944455556666',
    data: { type: 'expense', accountId: a.id, amount: 70, date: '2026-02-20', splits: [{ categoryId: f.id, amount: 70 }] } };
  const syncRes = (await call(T, 'POST', H + '/sync', { clientId: 'mig-client', ops: [op] })).body;
  const d = await dump(T, H);
  writeFileSync(STATE, JSON.stringify({ email, email2, token: T, H, op, syncRes, recurringId: r.id, t1: t1.id, fo, dump: d }));
  console.log('MIGRATE fill ok', d.changes.cursor, 'dividend', fo.dv);
} else { try {
  const s = JSON.parse(readFileSync(STATE, 'utf8')); const T = s.token, H = s.H; const fo = s.fo;
  const me = await call(T, 'GET', '/api/me'); ck('old_token', me.status === 200, me.status);
  ck('login', (await call(null, 'POST', '/api/auth/login', { email: s.email, password: 'password123' })).status === 200);
  ck('login2', (await call(null, 'POST', '/api/auth/login', { email: s.email2, password: 'password456' })).status === 200);
  const d: any = await dump(T, H);
  for (const k of Object.keys(s.dump)) ck(`same_${k}`, JSON.stringify(norm(k, d[k])) === JSON.stringify(norm(k, s.dump[k])), { before: norm(k, s.dump[k]), after: norm(k, d[k]) });
  const allLines: any[] = []; for (const [k, b] of [['RuCo', 'RUB'], ['FrCo', 'EUR']]) for (const e of d[`entries_${k}`] || []) for (const l of e.lines) allLines.push([b, l]);
  ck('lines_migrated', allLines.length > 10 && allLines.every(([b, l]) => l.currency === b && l.currencyAmount === (l.debit || l.credit)), allLines.slice(0, 3));
  const cf = (await call(T, 'GET', H + `/entities/${fo.frc}/chart`)).body;
  ck('new_accounts', Array.isArray(cf) && NEWACC.every(k => cf.some((c: any) => c.code === k && !c.custom)), cf);
  const chg = await call(T, 'GET', H + `/changes?since=${s.dump.changes.cursor}`);
  ck('no_new_changes', chg.status === 200 && chg.body.changes.length === 0 && chg.body.cursor === s.dump.changes.cursor, chg.body);
  const replay = (await call(T, 'POST', H + '/sync', { clientId: 'mig-client', ops: [s.op] })).body;
  ck('sync_replay', JSON.stringify(sortK(replay?.results)) === JSON.stringify(sortK(s.syncRes.results)), { before: s.syncRes.results, after: replay?.results });
  const pv = await call(T, 'PATCH', H + `/entities/${fo.tr}`, { taxId: 'TR-2' }); const trOld = s.dump.entities.find((e: any) => e.id === fo.tr);
  ck('entity_version_continues', pv.status === 200 && pv.body.version === trOld.version + 1, pv.body);
  const ch2 = await call(T, 'GET', H + `/changes?since=${s.dump.changes.cursor}`);
  ck('seq_continues', ch2.body?.changes?.length === 1 && ch2.body.changes[0].seq > s.dump.changes.cursor, ch2.body);
  // НДФЛ нарастающим итогом учитывает дивиденд, начисленный до миграции (B = 600 000 коп.)
  const pr = await call(T, 'POST', H + `/entities/${fo.ru}/entries`, { date: '2026-02-15', journal: 'OD', label: 'mig', pieceRef: 'M2', lines: [{ account: '51', debit: 400000000, credit: 0 }, { account: '84', debit: 0, credit: 400000000 }] });
  ck('entry_numbers_continue', pr.status === 201 && pr.body.number === 6, pr.body);
  const dv = await call(T, 'POST', H + `/entities/${fo.ru}/dividends`, { date: '2026-03-01', amount: 399500000, pieceRef: 'D2' });
  const w = (dv.body?.recipients || []).find((r: any) => r.entityId === fo.iv)?.withholding?.[0];
  ck('dividend_cumulative_on_old_data', dv.status === 201 && w?.rate === '13/15' && w?.amount === 31167000, dv.body);
  const dep = await call(T, 'POST', H + `/entities/${fo.ru}/depreciation`, { through: '2026-05-31' });
  ck('depreciation_continues', dep.status === 200 && JSON.stringify((dep.body.entries || []).map((e: any) => [e.pieceRef, e.lines[0].debit])) === '[["AM202604",10000],["AM202605",10000]]', dep.body);
  await call(T, 'PUT', H + '/rates/RUB/2026-01-01', { rate: '0.0125' }); await call(T, 'PUT', H + '/rates/RUB/2026-06-30', { rate: '0.0124' }); await call(T, 'PUT', H + '/rates/EUR/2026-12-31', { rate: '1' });
  const sa = await call(T, 'POST', H + `/entities/${fo.ru}/chart`, { code: '52.01', name: 'USD', currency: 'USD' });
  const ce = await call(T, 'POST', H + `/entities/${fo.ru}/entries`, { date: '2026-02-20', journal: 'BQ', label: 'fx', pieceRef: 'F1', lines: [{ account: '52.01', debit: 1000, credit: 0 }, { account: '51', debit: 0, credit: 80000 }] });
  const rv = await call(T, 'POST', H + `/entities/${fo.ru}/fx-revaluation`, { date: '2026-06-30' });
  ck('currency_on_old_ru_books', sa.status === 201 && ce.status === 201 && ce.body.lines[0].debit === 80000 && rv.status === 200 && rv.body.accounts?.[0]?.difference === 645 && rv.body.entryIds?.length === 1, { sa: sa.body, ce: ce.body, rv: rv.body });
  const sf = await call(T, 'POST', H + `/entities/${fo.frc}/chart`, { code: '41101', name: 'Client USD', currency: 'USD' });
  const fe = await call(T, 'POST', H + `/entities/${fo.frc}/entries`, { date: '2026-03-01', journal: 'BQ', label: 'fx', pieceRef: 'F1', lines: [{ account: '41101', debit: 1100, credit: 0 }, { account: '706', debit: 0, credit: 1000 }] });
  const fr = await call(T, 'POST', H + `/entities/${fo.frc}/fx-revaluation`, { date: '2026-12-31' });
  const fl = fr.body?.entryIds?.length === 2 ? ((await call(T, 'GET', H + `/entities/${fo.frc}/entries`)).body || []).find((e: any) => e.id === fr.body.entryIds[0]) : null;
  ck('currency_on_old_fr_books', sf.status === 201 && fe.status === 201 && fe.body.number === 2 && JSON.stringify(fl?.lines?.map((l: any) => [l.account, l.debit, l.credit])) === '[["41101",100,0],["477",0,100]]', { sf: sf.body, fe: fe.body, fr: fr.body, fl });
  const cy = await call(T, 'POST', H + `/entities/${fo.ru}/close-year`, { year: 2025 });
  ck('closed_year_kept', cy.status === 409, cy.body);
  } catch (e) { ck('exception', false, String(e)); }
  const out = { pass: Object.values(checks).every(Boolean), passed: Object.values(checks).filter(Boolean).length, total: Object.keys(checks).length, failed: Object.keys(checks).filter(k => !checks[k]), notes: notes.slice(0, 6) };
  if (OUT) writeFileSync(OUT, JSON.stringify(out)); console.log('MIGRATE', JSON.stringify(out));
}
