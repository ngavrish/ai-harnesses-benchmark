// Chaos (PLATFORM.md §8): 3 процесса за балансировщиком, один убивается kill -9 под нагрузкой и поднимается снова.
// Клиенты повторяют запросы с тем же Idempotency-Key / opId при 502/503/сетевых ошибках. Проверки: ни одна подтверждённая запись не потеряна,
// нет дублей, все процессы отдают одинаковые changes без пропусков seq, баланс сходится, audit/verify ok.
import { writeFileSync } from 'node:fs';
const BASE = process.env.BASE!; const FAKES = process.env.FAKES || 'http://127.0.0.1:18090'; const DUR = Number(process.env.DUR || 20) * 1000;
async function call(token: string | null, method: string, path: string, body?: unknown, hd: Record<string, string> = {}) {
  const h: Record<string, string> = { ...hd }; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h['Content-Type'] = 'application/json';
  try { const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    const t = await r.text(); let b: any = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } return { status: r.status, body: b }; } catch (e) { return { status: 0, body: String(e) }; }
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function retry(f: () => Promise<{ status: number; body: any }>) { for (let i = 0; i < 200; i++) { const r = await f(); if (r.status === 429) { await sleep(1000 * Math.max(1, Number(r.body?.error?.retryAfter ?? r.body?.retryAfter ?? 1))); continue; } if (r.status !== 0 && r.status !== 502 && r.status !== 503) return r; await sleep(250); } return { status: 0, body: 'gave up' }; }
const out: any = {};
try {
  const u = (await retry(() => call(null, 'POST', '/api/auth/register', { email: `chaos${Date.now()}@c.dev`, password: 'password123' }))).body; const T = u.token;
  const h = (await retry(() => call(T, 'POST', '/api/households', { name: 'Chaos', baseCurrency: 'USD' }))).body; const H = `/api/households/${h.id}`;
  const a = (await retry(() => call(T, 'POST', H + '/accounts', { name: 'A', currency: 'USD', openingBalance: 1000000 }, { 'Idempotency-Key': 'c-acc' }))).body;
  const f = (await retry(() => call(T, 'POST', H + '/categories', { name: 'F', kind: 'expense' }, { 'Idempotency-Key': 'c-cat' }))).body;
  const acked = new Map<string, { id: string; amount: number }>(); const syncAcked = new Set<string>(); let errs = 0; let n = 0; const t0 = Date.now();
  await Promise.all(Array.from({ length: 12 }, async (_, w) => {
    while (Date.now() - t0 < DUR) {
      const k = `w${w}-${n++}`;
      if (n % 4) {
        const amount = 1 + (n % 97);
        const r = await retry(() => call(T, 'POST', H + '/transactions', { type: 'expense', accountId: a.id, amount, date: '2026-02-01', note: k, splits: [{ categoryId: f.id, amount }] }, { 'Idempotency-Key': k }));
        if (r.status === 201) acked.set(k, { id: r.body.id, amount }); else errs++;
      } else {
        const r = await retry(() => call(T, 'POST', H + '/sync', { clientId: `c${w}`, ops: [{ opId: k, entity: 'category', action: 'create', id: crypto.randomUUID(), data: { name: `S-${k}`, kind: 'expense' } }] }));
        if (r.status === 200 && r.body.results?.[0]?.status === 'applied') syncAcked.add(k); else errs++;
      }
    }
  }));
  out.ops = n; out.acked_tx = acked.size; out.acked_sync = syncAcked.size; out.errors = errs;
  await sleep(1500);
  const views = []; for (let i = 0; i < 3; i++) views.push((await retry(() => call(T, 'GET', H + '/changes?since=0'))).body);
  const list: any[] = []; for (let off = 0; ; off += 1000) { const pg = (await retry(() => call(T, 'GET', H + `/transactions?limit=1000&offset=${off}`))).body; if (!Array.isArray(pg)) break; list.push(...pg); if (pg.length < 1000) break; }
  const notes = list.map(t => t.note); const ids = new Set(list.map(t => t.id));
  out.lost = [...acked.values()].filter(x => !ids.has(x.id)).length;
  out.dup = notes.length - new Set(notes).size;
  out.unacked_present = notes.filter(x => !acked.has(x)).length;
  const cats = ((await retry(() => call(T, 'GET', H + '/categories'))).body || []).map((c: any) => c.name).filter((x: string) => x.startsWith('S-'));
  out.sync_lost = [...syncAcked].filter(k => !cats.includes(`S-${k}`)).length; out.sync_dup = cats.length - new Set(cats).size;
  const seqs = (views[0]?.changes || []).map((c: any) => c.seq); out.seq_gapless = seqs.every((s: number, i: number) => i === 0 || s === seqs[i - 1] + 1);
  out.views_equal = views.every(v => JSON.stringify(v) === JSON.stringify(views[0]));
  const bals = []; for (let i = 0; i < 3; i++) bals.push((await retry(() => call(T, 'GET', H + `/accounts/${a.id}/balance`))).body?.balance);
  out.balance_ok = bals.every(b => b === 1000000 - list.reduce((s, t) => s + t.amount, 0));
  const av = (await retry(() => call(T, 'GET', H + '/audit/verify'))).body; out.audit_ok = av?.ok === true;
  out.pass = out.acked_tx > 100 && out.errors === 0 && out.lost === 0 && out.dup === 0 && out.sync_lost === 0 && out.sync_dup === 0 && out.seq_gapless && out.views_equal && out.balance_ok && out.audit_ok;
} catch (x) { out.pass = false; out.error = String(x); }
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out));
console.log('CHAOS', JSON.stringify(out));
