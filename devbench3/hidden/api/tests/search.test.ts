// RULES.md §4: язык поиска, пагинация, производительность.
import { describe, it, expect } from 'vitest';
import { ok, err, hh } from './h';

describe('search', () => {
  it('Q01 query language', async () => {
    const { c, acc, cat, exp, inc } = await hh('USD', 'free');
    const cash = await acc('Cash'); const card = await acc('Credit Card'); const food = await cat('Food'); const fun = await cat('Fun'); const sal = await cat('Salary', 'income');
    const T: Record<string, any> = {};
    T.a = await exp(cash.id, food.id, 1250, '2026-01-05', { payee: 'Green Grocer', note: 'weekly veg', tags: ['home'] });
    T.b = await exp(card.id, fun.id, 4000, '2026-01-20', { payee: 'Cinema City', note: 'date night', tags: ['fun', 'home'] });
    T.c = await exp(card.id, food.id, 999, '2026-02-02', { payee: 'grocer outlet', note: '' });
    T.d = await inc(cash.id, sal.id, 300000, '2026-01-31', { payee: 'ACME Corp', note: 'salary "jan"' });
    T.e = ok(await c('POST', '/transactions', { type: 'transfer', accountId: cash.id, toAccountId: card.id, amount: 5000, date: '2026-02-10', payee: 'pay card' }), 201);
    T.f = await exp(cash.id, fun.id, 1250, '2025-12-31', { payee: 'NYE', note: 'party at grocer' });
    const ids = (r: any) => r.items.map((t: any) => Object.keys(T).find(k => T[k].id === t.id)).join('');
    const q = async (s: string) => ok(await c('GET', `/search?q=${encodeURIComponent(s)}`));
    const cases: [string, string][] = [
      ['grocer', 'caf'], ['"green grocer"', 'a'], ['payee:grocer', 'ca'], ['note:grocer', 'f'], ['tag:home', 'ba'], ['tag:HOME -tag:fun', 'a'],
      ['type:income', 'd'], ['type:transfer', 'e'], ['account:cash', 'edaf'], ['account:"credit card"', 'ecb'], ['category:food', 'ca'],
      ['amount:12.50', 'af'], ['amount:>12.50', 'edb'], ['amount:>=12.5', 'edbaf'], ['amount:<12.50', 'c'], ['amount:9.99..40', 'cbaf'],
      ['date:2026-01', 'dba'], ['date:2026-01-05', 'a'], ['date:..2026-01-05', 'af'], ['date:2026-02-01..', 'ec'], ['date:2026-01-06..2026-02-02', 'cdb'],
      ['grocer OR cinema', 'cbaf'], ['(tag:fun OR type:income) account:cash', 'd'], ['-account:cash', 'cb'], ['grocer -(note:party OR payee:outlet)', 'a'],
      ['note:"salary \\"jan\\""', 'd'], ['category:fun amount:12.50', 'f'],
    ];
    for (const [s, want] of cases) { const r = await q(s); expect(ids(r), s).toBe(want); expect(r.total, s).toBe(want.length); }
    for (const bad of ['', 'foo:bar', '(grocer', 'grocer)', 'account:nope', 'category:nope', 'amount:abc', 'amount:1.234', 'date:2026-13', 'date:..', 'OR', 'grocer OR', '-', 'type:other', '"unterminated'])
      err(await c('GET', `/search?q=${encodeURIComponent(bad)}`), 400, 'VALIDATION');
  });
  it('Q02 paging with nextCursor and total', async () => {
    const { c, acc, cat, exp } = await hh('USD', 'free'); const a = await acc('A'); const f = await cat('F');
    for (let i = 0; i < 23; i++) await exp(a.id, f.id, 100 + i, `2026-03-${String(1 + (i % 9)).padStart(2, '0')}`, { payee: 'match ' + i });
    await exp(a.id, f.id, 5, '2026-03-01', { payee: 'other' });
    const seen: string[] = []; let cur: string | null = null; let pages = 0;
    do { const r: any = ok(await c('GET', `/search?q=match&limit=10${cur ? `&cursor=${encodeURIComponent(cur)}` : ''}`)); expect(r.total).toBe(23); seen.push(...r.items.map((t: any) => t.id)); cur = r.nextCursor; pages++; } while (cur);
    expect(pages).toBe(3); expect(new Set(seen).size).toBe(23);
    const all = ok(await c('GET', '/search?q=match&limit=200')); expect(all.items.map((t: any) => t.id)).toEqual(seen); expect(all.nextCursor).toBeNull();
    err(await c('GET', '/search?q=match&limit=201'), 400, 'VALIDATION');
  });
  it('Q03 50 000 transactions: each query < 500 ms', async () => {
    const { c, acc, cat } = await hh('USD', 'family'); const a = await acc('Big'); const inc = await cat('In', 'income'); const ex = await cat('Out');
    for (let b = 0; b < 5; b++) {
      const rows = Array.from({ length: 10000 }, (_, i) => { const n = b * 10000 + i; return `2026-${String(1 + (n % 12)).padStart(2, '0')}-${String(1 + (n % 28)).padStart(2, '0')},${n % 7 ? '-' : ''}${(n % 5000) + 1}.${String(n % 100).padStart(2, '0')},Payee ${n % 997},note ${n % 13}`; });
      ok(await c('POST', `/accounts/${a.id}/import`, { csv: 'date,amount,payee,note\n' + rows.join('\n'), incomeCategoryId: inc.id, expenseCategoryId: ex.id }));
    }
    for (const s of ['payee:"payee 13"', 'note:"note 7" amount:>100', 'date:2026-03 type:income', '(payee:"payee 1" OR payee:"payee 2") -note:"note 3"', 'category:out amount:10..20', 'zzz']) {
      const t0 = Date.now(); const r = ok(await c('GET', `/search?q=${encodeURIComponent(s)}&limit=50`)); const ms = Date.now() - t0;
      expect(ms, `${s}: ${ms} ms`).toBeLessThan(500); expect(r.items.length).toBeLessThanOrEqual(50);
    }
  }, 180000);
});
