// PLATFORM.md: идемпотентность, лимит частоты, ETag/If-Match, курсоры, часовой пояс, планировщик, тестовые часы.
import { describe, it, expect, afterAll } from 'vitest';
import { req, reqH, ok, err, hh, user, uniq, sleep, until, setClock, resetClock } from './h';

afterAll(async () => { await resetClock(); });

describe('idempotency', () => {
  it('P01 replay returns stored response and creates once', async () => {
    const { u, H, c } = await hh('USD', 'free');
    const key = uniq('k');
    const a = await reqH(u.token, 'POST', H + '/accounts', { name: 'Idem', currency: 'USD', openingBalance: 5 }, { 'Idempotency-Key': key });
    expect(a.status).toBe(201);
    const b = await reqH(u.token, 'POST', H + '/accounts', { openingBalance: 5, currency: 'USD', name: 'Idem' }, { 'Idempotency-Key': key });
    expect(b.status).toBe(201); expect(b.body).toEqual(a.body); expect(b.headers.get('idempotent-replayed')).toBe('true');
    expect(ok(await c('GET', '/accounts')).length).toBe(1);
  });
  it('P02 4xx responses are replayed too; same key with other body -> IDEMPOTENCY_MISMATCH', async () => {
    const { u, H, c } = await hh('USD', 'free'); const key = uniq('k');
    const a = await reqH(u.token, 'POST', H + '/accounts', { name: '', currency: 'USD' }, { 'Idempotency-Key': key });
    expect(a.status).toBe(400);
    const b = await reqH(u.token, 'POST', H + '/accounts', { name: '', currency: 'USD' }, { 'Idempotency-Key': key });
    expect(b.status).toBe(400); expect(b.headers.get('idempotent-replayed')).toBe('true');
    const m = await reqH(u.token, 'POST', H + '/accounts', { name: 'Fixed', currency: 'USD' }, { 'Idempotency-Key': key });
    err(m, 422, 'IDEMPOTENCY_MISMATCH');
    const p = await reqH(u.token, 'POST', H + '/categories', { name: '', currency: 'USD' }, { 'Idempotency-Key': key });
    err(p, 422, 'IDEMPOTENCY_MISMATCH');
    expect(ok(await c('GET', '/accounts'))).toEqual([]);
  });
  it('P03 keys are per user; invalid key -> VALIDATION', async () => {
    const A = await hh('USD', 'free'); const B = await hh('USD', 'free'); const key = uniq('k');
    expect((await reqH(A.u.token, 'POST', A.H + '/accounts', { name: 'X', currency: 'USD' }, { 'Idempotency-Key': key })).status).toBe(201);
    const r = await reqH(B.u.token, 'POST', B.H + '/accounts', { name: 'X', currency: 'USD' }, { 'Idempotency-Key': key });
    expect(r.status).toBe(201); expect(r.headers.get('idempotent-replayed')).toBeNull();
    err(await reqH(A.u.token, 'POST', A.H + '/accounts', { name: 'Y', currency: 'USD' }, { 'Idempotency-Key': 'x'.repeat(129) }), 400, 'VALIDATION');
  });
  it('P04 concurrent requests with one key create exactly one entity', async () => {
    const { u, H, c } = await hh('USD', 'free'); const key = uniq('k');
    const rs = await Promise.all(Array.from({ length: 8 }, () => reqH(u.token, 'POST', H + '/accounts', { name: 'Race', currency: 'USD' }, { 'Idempotency-Key': key })));
    for (const r of rs) expect([201, 409], JSON.stringify(r.body)).toContain(r.status);
    for (const r of rs.filter(x => x.status === 409)) expect(r.body.error.code).toBe('IDEMPOTENCY_IN_PROGRESS');
    expect(rs.filter(r => r.status === 201).length).toBeGreaterThanOrEqual(1);
    const ids = new Set(rs.filter(r => r.status === 201).map(r => r.body.id)); expect(ids.size).toBe(1);
    expect(ok(await c('GET', '/accounts')).length).toBe(1);
  });
  it('P05 PATCH and DELETE are idempotent with a key', async () => {
    const { u, H, c, acc } = await hh('USD', 'free'); const a = await acc('Old');
    const key = uniq('k');
    const p1 = await reqH(u.token, 'PATCH', `${H}/accounts/${a.id}`, { name: 'New' }, { 'Idempotency-Key': key });
    const p2 = await reqH(u.token, 'PATCH', `${H}/accounts/${a.id}`, { name: 'New' }, { 'Idempotency-Key': key });
    expect(p1.status).toBe(200); expect(p2.body).toEqual(p1.body); expect(p2.body.version).toBe(2);
    const k2 = uniq('k');
    expect((await reqH(u.token, 'DELETE', `${H}/accounts/${a.id}`, undefined, { 'Idempotency-Key': k2 })).status).toBe(204);
    expect((await reqH(u.token, 'DELETE', `${H}/accounts/${a.id}`, undefined, { 'Idempotency-Key': k2 })).status).toBe(204);
    expect(ok(await c('GET', '/accounts'))).toEqual([]);
  });
});

describe('rate limiting', () => {
  it('P06 burst over the per-user limit gets 429 with Retry-After; other users unaffected', async () => {
    const { u, H } = await hh('USD', 'free'); const other = await hh('USD', 'free');
    const rs: { status: number; ra: string | null; body: any }[] = [];
    for (let k = 0; k < 7; k++) {
      const batch = await Promise.all(Array.from({ length: 100 }, () => reqH(u.token, 'GET', H + '/accounts')));
      rs.push(...batch.map(r => ({ status: r.status, ra: r.headers.get('retry-after'), body: r.body })));
    }
    const limited = rs.filter(r => r.status === 429);
    expect(limited.length).toBeGreaterThan(0);
    expect(rs.filter(r => r.status === 200).length).toBeLessThanOrEqual(600);
    for (const r of limited.slice(0, 5)) { expect(r.body.error.code).toBe('RATE_LIMITED'); expect(Number(r.ra)).toBeGreaterThanOrEqual(1); expect(r.body.error.retryAfter).toBe(Number(r.ra)); }
    expect((await reqH(other.u.token, 'GET', other.H + '/accounts')).status).toBe(200);
    expect((await req(null, 'GET', '/api/health')).status).toBe(200);
  });
  it('P07 login brute force: 21st attempt in a minute is limited even with the right password', async () => {
    const u = await user();
    for (let i = 0; i < 20; i++) err(await req(null, 'POST', '/api/auth/login', { email: u.email, password: 'wrong-pass' + i }), 401, 'UNAUTHORIZED');
    const r = await reqH(null, 'POST', '/api/auth/login', { email: u.email, password: 'password123' });
    expect(r.status).toBe(429); expect(r.body.error.code).toBe('RATE_LIMITED'); expect(Number(r.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    const v = await user(); expect((await req(null, 'POST', '/api/auth/login', { email: v.email, password: 'password123' })).status).toBe(200);
  });
});

describe('conditional requests', () => {
  it('P08 ETag + If-None-Match on lists and single entities', async () => {
    const { u, H, acc } = await hh('USD', 'free'); const a = await acc('E1');
    for (const path of [H + '/accounts', `${H}/accounts/${a.id}`, H + '/categories', H + '/transactions']) {
      const r1 = await reqH(u.token, 'GET', path); const et = r1.headers.get('etag');
      expect(et, path).toMatch(/^"[^"]+"$/);
      const r2 = await reqH(u.token, 'GET', path, undefined, { 'If-None-Match': et! });
      expect(r2.status, path).toBe(304); expect(r2.body).toBeNull();
    }
    const before = (await reqH(u.token, 'GET', H + '/accounts')).headers.get('etag');
    await acc('E2');
    const after = await reqH(u.token, 'GET', H + '/accounts', undefined, { 'If-None-Match': before! });
    expect(after.status).toBe(200); expect(after.headers.get('etag')).not.toBe(before); expect(after.body.length).toBe(2);
  });
  it('P09 If-Match: stale -> 412 PRECONDITION_FAILED with entity; current -> ok', async () => {
    const { u, H, acc, c } = await hh('USD', 'free'); const a = await acc('M1');
    const et = (await reqH(u.token, 'GET', `${H}/accounts/${a.id}`)).headers.get('etag')!;
    ok(await c('PATCH', `/accounts/${a.id}`, { name: 'M2' }));
    const r = await reqH(u.token, 'PATCH', `${H}/accounts/${a.id}`, { name: 'M3' }, { 'If-Match': et });
    err(r, 412, 'PRECONDITION_FAILED'); expect(r.body.error.entity.name).toBe('M2');
    const et2 = (await reqH(u.token, 'GET', `${H}/accounts/${a.id}`)).headers.get('etag')!;
    expect((await reqH(u.token, 'PATCH', `${H}/accounts/${a.id}`, { name: 'M3' }, { 'If-Match': et2 })).status).toBe(200);
    err(await reqH(u.token, 'DELETE', `${H}/accounts/${a.id}`, undefined, { 'If-Match': et2 }), 412, 'PRECONDITION_FAILED');
    expect(ok(await c('GET', '/accounts')).map((x: any) => x.name)).toEqual(['M3']);
  });
});

describe('cursor paging', () => {
  it('P10 stable keyset pagination under concurrent inserts and deletes', async () => {
    const { u, H, acc, cat, exp } = await hh('USD', 'free'); const a = await acc('Pg'); const f = await cat('F');
    const orig: string[] = [];
    for (let i = 0; i < 30; i++) orig.push((await exp(a.id, f.id, 100 + i, `2026-01-${String(1 + (i % 10) * 2).padStart(2, '0')}`, { payee: `o${i}` })).id);
    const seen: string[] = []; let cursor: string | null = null; let page = 0; const removed = new Set<string>();
    do {
      const r: any = await reqH(u.token, 'GET', `${H}/transactions?limit=7${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      seen.push(...r.body.map((t: any) => t.id)); cursor = r.headers.get('x-next-cursor');
      if (page === 1) {
        for (let i = 0; i < 6; i++) await exp(a.id, f.id, 1, `2026-01-${String(2 + i * 3).padStart(2, '0')}`, { payee: `new${i}` });
        const notYet = orig.filter(id => !seen.includes(id)).slice(0, 3);
        for (const id of notYet) { expect((await req(u.token, 'DELETE', `${H}/transactions/${id}`)).status).toBe(204); removed.add(id); }
      }
      page++;
    } while (cursor && page < 50);
    for (const id of orig.filter(x => !removed.has(x))) expect(seen.filter(x => x === id).length, id).toBe(1);
    expect(new Set(seen).size).toBe(seen.length);
    err(await req(u.token, 'GET', `${H}/transactions?cursor=garbage`), 400, 'VALIDATION');
    const c1 = (await reqH(u.token, 'GET', `${H}/transactions?limit=5`)).headers.get('x-next-cursor');
    expect(c1).toBeTruthy();
    err(await req(u.token, 'GET', `${H}/transactions?limit=5&offset=5&cursor=${encodeURIComponent(c1!)}`), 400, 'VALIDATION');
    const last = await reqH(u.token, 'GET', `${H}/transactions?limit=1000`); expect(last.headers.get('x-next-cursor')).toBeNull();
  });
});

describe('timezone and scheduler', () => {
  it('P11 timezone on household: default UTC, validation, owner-only PATCH', async () => {
    const u = await user();
    const h = ok(await req(u.token, 'POST', '/api/households', { name: 'Tz', baseCurrency: 'USD', timezone: 'Asia/Tokyo' }), 201);
    expect(h.timezone).toBe('Asia/Tokyo');
    err(await req(u.token, 'POST', '/api/households', { name: 'Bad', baseCurrency: 'USD', timezone: 'Mars/Olympus' }), 400, 'VALIDATION');
    const d = ok(await req(u.token, 'POST', '/api/households', { name: 'Def', baseCurrency: 'USD' }), 201); expect(d.timezone).toBe('UTC');
    const H = `/api/households/${h.id}`;
    expect(ok(await req(u.token, 'PATCH', H, { timezone: 'Europe/Belgrade' })).timezone).toBe('Europe/Belgrade');
    err(await req(u.token, 'PATCH', H, { timezone: 'Nope/Nope' }), 400, 'VALIDATION');
    const e = await user(); ok(await req(u.token, 'POST', H + '/members', { email: e.email, role: 'editor' }), 201);
    err(await req(e.token, 'PATCH', H, { timezone: 'UTC' }), 403, 'FORBIDDEN');
    expect(ok(await req(e.token, 'GET', H)).timezone).toBe('Europe/Belgrade');
  });
  it('P12 autoRecurring runs at local midnight of the household (test clock)', async () => {
    const u = await user();
    const h = ok(await req(u.token, 'POST', '/api/households', { name: 'Sched', baseCurrency: 'USD', timezone: 'Asia/Tokyo' }), 201); const H = `/api/households/${h.id}`;
    const a = ok(await req(u.token, 'POST', H + '/accounts', { name: 'Rent', currency: 'USD' }), 201);
    const f = ok(await req(u.token, 'POST', H + '/categories', { name: 'Home', kind: 'expense' }), 201);
    ok(await req(u.token, 'POST', H + '/recurring', { template: { type: 'expense', accountId: a.id, amount: 1000, splits: [{ categoryId: f.id, amount: 1000 }], payee: 'Daily' }, startDate: '2026-03-08', frequency: 'daily' }), 201);
    try {
      await setClock('2026-03-10T09:59:00Z');            // в Токио 18:59 10 марта
      expect(ok(await req(u.token, 'PATCH', H, { autoRecurring: true })).autoRecurring).toBe(true);
      const t1 = await until(async () => ok(await req(u.token, 'GET', H + '/transactions')), x => x.length >= 3, 3000);
      expect(t1.map((t: any) => t.date)).toEqual(['2026-03-10', '2026-03-09', '2026-03-08']);
      await sleep(1500); expect(ok(await req(u.token, 'GET', H + '/transactions')).length).toBe(3);
      await setClock('2026-03-10T15:00:05Z');            // в Токио 00:00:05 11 марта
      const t2 = await until(async () => ok(await req(u.token, 'GET', H + '/transactions')), x => x.length >= 4, 3500);
      expect(t2.map((t: any) => t.date)).toEqual(['2026-03-11', '2026-03-10', '2026-03-09', '2026-03-08']);
      await setClock('2026-03-10T14:59:00Z');            // UTC-полночь ещё не наступила — ничего нового (в Токио всё ещё 11-е, уже запущено)
      await sleep(1500); expect(ok(await req(u.token, 'GET', H + '/transactions')).length).toBe(4);
      const audit = ok(await req(u.token, 'GET', H + '/audit?limit=1000')).entries.filter((e: any) => e.entity === 'transaction');
      expect(audit.every((e: any) => e.actor === 'system' && e.source === 'scheduler')).toBe(true);
    } finally { await resetClock(); }
  });
  it('P13 test clock drives billing period end and token lifetime', async () => {
    const { u, H, c } = await hh('USD', 'plus');
    ok(await c('POST', '/billing/cancel', { atPeriodEnd: true }));
    const b = await until(async () => ok(await c('GET', '/billing')), x => x.cancelAtPeriodEnd === true, 5000);
    expect(b.plan).toBe('plus');
    try {
      await setClock(new Date(Date.parse(b.currentPeriodEnd) + 3 * 86400e3).toISOString());
      err(await req(u.token, 'GET', H + '/billing'), 401, 'UNAUTHORIZED');           // токен истёк по серверным часам
      const t = ok(await req(null, 'POST', '/api/auth/login', { email: u.email, password: 'password123' })).token;
      expect(ok(await req(t, 'GET', H + '/billing')).plan).toBe('free');
    } finally { await resetClock(); }
    expect(ok(await c('GET', '/billing')).plan).toBe('plus');
  });
});
