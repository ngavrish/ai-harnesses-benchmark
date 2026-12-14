// RULES.md §1–3: теги, правила автокатегоризации, regex.
import { describe, it, expect } from 'vitest';
import { req, ok, err, hh, uuid, member } from './h';

const rule = async (c: any, r: any) => ok(await c('POST', '/rules', { name: 'r', priority: 0, ...r }), 201);

describe('tags', () => {
  it('G01 tags normalized, validated, counted', async () => {
    const { c, acc, cat, exp } = await hh('USD', 'free'); const a = await acc('A'); const f = await cat('F');
    const t = await exp(a.id, f.id, 100, '2026-01-01', { tags: [' Trip ', 'food', 'trip'] });
    expect(t.tags).toEqual(['food', 'trip']);
    await exp(a.id, f.id, 100, '2026-01-02', { tags: ['trip'] });
    for (const bad of [['-x'], ['a b'], ['x'.repeat(31)], Array.from({ length: 11 }, (_, i) => 't' + i), ['ü']]) err(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 1, date: '2026-01-01', splits: [{ categoryId: f.id, amount: 1 }], tags: bad }), 400, 'VALIDATION');
    expect(ok(await c('GET', '/tags'))).toEqual([{ tag: 'trip', count: 2 }, { tag: 'food', count: 1 }]);
    expect(ok(await c('PATCH', `/transactions/${t.id}`, { tags: [] })).tags).toEqual([]);
  });
});

describe('rules', () => {
  it('G02 validation and plan limit', async () => {
    const { c, acc, cat } = await hh('USD', 'free'); const a = await acc('A'); const f = await cat('F');
    const good = { priority: 0, conditions: [{ field: 'payee', op: 'contains', value: 'x' }], actions: [{ type: 'setCategory', categoryId: f.id }] };
    const bads = [
      { ...good, conditions: [] }, { ...good, actions: [] }, { ...good, conditions: [{ field: 'payee', op: 'gt', value: 'x' }] },
      { ...good, conditions: [{ field: 'amount', op: 'gt', value: -1 }] }, { ...good, conditions: [{ field: 'weekday', op: 'in', value: [0] }] },
      { ...good, conditions: [{ field: 'accountId', op: 'eq', value: uuid() }] }, { ...good, actions: [{ type: 'setCategory', categoryId: uuid() }] },
      { ...good, actions: [{ type: 'splitPercent', parts: [{ categoryId: f.id, percent: 90 }] }] }, { ...good, actions: [{ type: 'explode' }] },
      { ...good, priority: 1001 }, { ...good, name: '' },
      ...['(a)\\1', '(?=a)', '(?<=a)b', 'a{101}', '(', 'a)', '*a', 'a**', '[z-a]', 'x'.repeat(201), '\\p{L}'].map(v => ({ ...good, conditions: [{ field: 'payee', op: 'regex', value: v }] })),
    ];
    for (const b of bads) err(await c('POST', '/rules', { name: 'r', ...b }), 400, 'VALIDATION');
    for (let i = 0; i < 3; i++) await rule(c, { ...good, conditions: [{ field: 'accountId', op: 'eq', value: a.id }] });
    const r = await c('POST', '/rules', { name: 'r4', ...good }); err(r, 402, 'PLAN_LIMIT'); expect(r.body.error.limit).toBe('rules');
    err(await c('DELETE', `/categories/${f.id}`), 409, 'IN_USE'); err(await c('DELETE', `/accounts/${a.id}`), 409, 'IN_USE');
    const list = ok(await c('GET', '/rules')); expect(list.length).toBe(3); expect(list[0]).toMatchObject({ enabled: true, stop: false, priority: 0, version: 1 });
  });
  it('G03 applied on create unless splits and payee are both given explicitly', async () => {
    const { c, acc, cat } = await hh('USD', 'free'); const a = await acc('A'); const def = await cat('Default'); const food = await cat('Food');
    await rule(c, { conditions: [{ field: 'payee', op: 'contains', value: 'pizza' }], actions: [{ type: 'setCategory', categoryId: food.id }, { type: 'addTag', tag: 'Eat' }] });
    const base = { type: 'expense', accountId: a.id, amount: 1200, date: '2026-02-02', splits: [{ categoryId: def.id, amount: 1200 }] };
    const t1 = ok(await c('POST', '/transactions', { ...base, note: 'Pizza Hut', payee: undefined }), 201);
    expect(t1.splits).toEqual([{ categoryId: def.id, amount: 1200 }]);                  // payee "" не содержит pizza
    const t2 = ok(await c('POST', '/transactions', { ...base, payee: ' PIZZA place' }), 201);
    expect(t2.splits).toEqual([{ categoryId: def.id, amount: 1200 }]);                  // явные splits + payee
    const t3 = ok(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 1200, date: '2026-02-02', payee: 'pizza', splits: [] }), 201);
    expect(t3.splits).toEqual([{ categoryId: food.id, amount: 1200 }]); expect(t3.tags).toEqual(['eat']);
    err(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 1200, date: '2026-02-02', payee: 'salad', splits: [] }), 400, 'VALIDATION');
  });
  it('G04 priority order, stop, conditions see the result of earlier rules', async () => {
    const { c, acc, cat } = await hh('USD', 'free'); const a = await acc('A'); const x = await cat('X'); const y = await cat('Y');
    await rule(c, { priority: 20, conditions: [{ field: 'payee', op: 'eq', value: 'renamed' }], actions: [{ type: 'setCategory', categoryId: y.id }, { type: 'appendNote', text: '+2' }] });
    await rule(c, { priority: 10, conditions: [{ field: 'payee', op: 'startsWith', value: 'amzn' }], actions: [{ type: 'setPayee', value: 'Renamed' }, { type: 'setCategory', categoryId: x.id }, { type: 'appendNote', text: '+1' }] });
    const t = ok(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 10, date: '2026-01-05', payee: 'AMZN mktp', note: 'n' }), 201);
    expect([t.payee, t.note, t.splits]).toEqual(['Renamed', 'n+1+2', [{ categoryId: y.id, amount: 10 }]]);
    const r = ok(await c('GET', '/rules')); expect(r.map((q: any) => q.priority)).toEqual([10, 20]);
    ok(await c('PATCH', `/rules/${r[0].id}`, { stop: true }));
    const t2 = ok(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 10, date: '2026-01-05', payee: 'amzn' }), 201);
    expect([t2.payee, t2.note, t2.splits[0].categoryId]).toEqual(['Renamed', '+1', x.id]);
    ok(await c('PATCH', `/rules/${r[0].id}`, { enabled: false }));
    err(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 10, date: '2026-01-05', payee: 'amzn' }), 400, 'VALIDATION');
  });
  it('G05 splitPercent rounding, kind mismatch skipped, conditions on amount/type/weekday', async () => {
    const { c, acc, cat } = await hh('USD', 'free'); const a = await acc('A'); const p = await cat('P'); const q = await cat('Q'); const s = await cat('S'); const inc = await cat('Inc', 'income');
    await rule(c, { conditions: [{ field: 'amount', op: 'gte', value: 1000 }, { field: 'type', op: 'eq', value: 'expense' }, { field: 'weekday', op: 'in', value: [6, 7] }],
      actions: [{ type: 'splitPercent', parts: [{ categoryId: p.id, percent: 33 }, { categoryId: q.id, percent: 34 }, { categoryId: s.id, percent: 33 }] }] });
    await rule(c, { conditions: [{ field: 'amount', op: 'lt', value: 1000 }], actions: [{ type: 'setCategory', categoryId: inc.id }] });
    const t = ok(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 1001, date: '2026-03-07', payee: 'weekend' }), 201);   // суббота
    expect(t.splits).toEqual([{ categoryId: p.id, amount: 330 }, { categoryId: q.id, amount: 341 }, { categoryId: s.id, amount: 330 }]);
    err(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 1001, date: '2026-03-09', payee: 'monday' }), 400, 'VALIDATION');
    err(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 5, date: '2026-03-07', payee: 'small' }), 400, 'VALIDATION');   // income-категория к expense не применяется
    const t3 = ok(await c('POST', '/transactions', { type: 'income', accountId: a.id, amount: 5, date: '2026-03-07', payee: 'small' }), 201);
    expect(t3.splits).toEqual([{ categoryId: inc.id, amount: 5 }]);
  });
  it('G06 rules always apply to import, recurring and sync creates', async () => {
    const { c, acc, cat } = await hh('USD', 'family'); const a = await acc('A'); const inc = await cat('In', 'income'); const ex = await cat('Out'); const coffee = await cat('Coffee');
    await rule(c, { conditions: [{ field: 'payee', op: 'regex', value: '^star(bucks)?\\s+#?\\d{2,4}$' }], actions: [{ type: 'setCategory', categoryId: coffee.id }, { type: 'addTag', tag: 'coffee' }] });
    ok(await c('POST', `/accounts/${a.id}/import`, { csv: 'date,amount,payee,note\n2026-01-03,-4.50,Starbucks #123,\n2026-01-04,-4.50,Star 99,\n2026-01-05,-9.00,starbucks,', incomeCategoryId: inc.id, expenseCategoryId: ex.id }));
    const tx = ok(await c('GET', '/transactions')); const by = (p: string) => tx.find((t: any) => t.payee === p);
    expect(by('Starbucks #123').splits[0].categoryId).toBe(coffee.id); expect(by('Star 99').tags).toEqual(['coffee']); expect(by('starbucks').splits[0].categoryId).toBe(ex.id);
    ok(await c('POST', '/recurring', { template: { type: 'expense', accountId: a.id, amount: 450, payee: 'STAR 1000', splits: [{ categoryId: ex.id, amount: 450 }] }, startDate: '2026-02-01', frequency: 'monthly' }), 201);
    const run = ok(await c('POST', '/recurring/run', { until: '2026-02-01' })).created; expect(run[0].splits[0].categoryId).toBe(coffee.id);
    const id = uuid();
    const s = ok(await c('POST', '/sync', { clientId: 'r', ops: [{ opId: '1', entity: 'transaction', action: 'create', id, data: { type: 'expense', accountId: a.id, amount: 300, date: '2026-01-09', note: 'x', splits: [{ categoryId: ex.id, amount: 300 }], payee: 'star 42' } }] }));
    expect(s.results[0].entity.splits[0].categoryId).toBe(ex.id);                         // явные splits + payee
    const s2 = ok(await c('POST', '/sync', { clientId: 'r', ops: [{ opId: '2', entity: 'transaction', action: 'create', id: uuid(), data: { type: 'expense', accountId: a.id, amount: 300, date: '2026-01-09', splits: [{ categoryId: ex.id, amount: 300 }] } }] }));
    expect(s2.results[0].status).toBe('applied');
  });
  it('G07 invalid result of rules is discarded', async () => {
    const { c, acc, cat } = await hh('USD', 'free'); const a = await acc('A'); const f = await cat('F');
    await rule(c, { conditions: [{ field: 'note', op: 'eq', value: 'full' }], actions: [{ type: 'addTag', tag: 'eleventh' }, { type: 'setPayee', value: 'changed' }] });
    const tags = Array.from({ length: 10 }, (_, i) => 't' + i);
    const t = ok(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 1, date: '2026-01-01', note: 'full', splits: [{ categoryId: f.id, amount: 1 }], tags }), 201);
    expect([t.payee, t.tags.length]).toEqual(['', 10]);
  });
  it('G08 apply: dry run lists changes; real run applies atomically with audit source rules', async () => {
    const { c, acc, cat, exp } = await hh('USD', 'free'); const a = await acc('A'); const f = await cat('F'); const g = await cat('G');
    const t1 = await exp(a.id, f.id, 100, '2026-01-10', { payee: 'gym' }); const t2 = await exp(a.id, f.id, 100, '2026-01-20', { payee: 'gym' });
    await exp(a.id, f.id, 100, '2026-01-15', { payee: 'shop' }); const t4 = await exp(a.id, g.id, 100, '2026-01-12', { payee: 'gym' });
    await exp(a.id, f.id, 100, '2026-02-01', { payee: 'gym' });
    await rule(c, { conditions: [{ field: 'payee', op: 'eq', value: 'GYM' }], actions: [{ type: 'setCategory', categoryId: g.id }] });
    const dry = ok(await c('POST', '/rules/apply', { from: '2026-01-01', to: '2026-01-31' }));
    expect(dry.matched.map((m: any) => m.transactionId)).toEqual([t2.id, t1.id]);
    expect(dry.matched[0].before.splits[0].categoryId).toBe(f.id); expect(dry.matched[0].after.splits[0].categoryId).toBe(g.id);
    expect(ok(await c('GET', `/transactions/${t1.id}`)).splits[0].categoryId).toBe(f.id);
    const cur0 = ok(await c('GET', '/changes?since=0')).cursor;
    const real = ok(await c('POST', '/rules/apply', { from: '2026-01-01', to: '2026-01-31', dryRun: false }));
    expect(real.matched.length).toBe(2); expect(ok(await c('GET', `/transactions/${t1.id}`))).toMatchObject({ version: 2, splits: [{ categoryId: g.id, amount: 100 }] });
    expect(ok(await c('GET', `/changes?since=${cur0}`)).changes.map((x: any) => x.id).sort()).toEqual([t1.id, t2.id].sort());
    const au = ok(await c('GET', '/audit?limit=1000')).entries.filter((e: any) => e.source === 'rules'); expect(au.length).toBe(2);
    expect(ok(await c('POST', '/rules/apply', { from: '2026-01-01', to: '2026-01-31', dryRun: false })).matched).toEqual([]);
    void t4;
  });
  it('G09 regex: case-insensitive search, anchors, classes, bounded repeats; no catastrophic backtracking', async () => {
    const { c, acc, cat } = await hh('USD', 'family'); const a = await acc('A'); const f = await cat('F');
    await rule(c, { priority: 1000, conditions: [{ field: 'amount', op: 'gte', value: 0 }], actions: [{ type: 'setCategory', categoryId: f.id }] });
    await rule(c, { conditions: [{ field: 'payee', op: 'regex', value: '(a+)+$' }], actions: [{ type: 'addTag', tag: 'evil1' }] });
    await rule(c, { conditions: [{ field: 'payee', op: 'regex', value: '(a|aa)*b' }], actions: [{ type: 'addTag', tag: 'evil2' }] });
    await rule(c, { conditions: [{ field: 'note', op: 'regex', value: '^(?:[a-c]{2,3}|x\\d)-[^0-9]$' }], actions: [{ type: 'addTag', tag: 'shape' }] });
    const mk = async (payee: string, note = '') => { const t0 = Date.now(); const t = ok(await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 1, date: '2026-01-01', payee, note }), 201); return { t, ms: Date.now() - t0 }; };
    const r1 = await mk('a'.repeat(40) + '!'); expect(r1.ms).toBeLessThan(1000); expect(r1.t.tags).toEqual([]);
    const r2 = await mk('a'.repeat(60)); expect(r2.ms).toBeLessThan(1000); expect(r2.t.tags).toEqual(['evil1']);
    const r3 = await mk('A'.repeat(50) + 'c'); expect(r3.ms).toBeLessThan(1000); expect(r3.t.tags).toEqual([]);
    const r4 = await mk('xAAb'); expect(r4.t.tags.sort()).toEqual(['evil2']);
    expect((await mk('', 'AbC-x')).t.tags).toEqual(['shape']); expect((await mk('', 'x7-q')).t.tags).toEqual(['shape']);
    expect((await mk('', 'abcd-x')).t.tags).toEqual([]); expect((await mk('', 'ab-5')).t.tags).toEqual([]); expect((await mk('', ' ab-x')).t.tags).toEqual([]);
  });
  it('G10 rule is a synced entity with field merge; viewer cannot create', async () => {
    const o = await hh('USD', 'free'); const f = await o.cat('F'); const r = await rule(o.c, { conditions: [{ field: 'payee', op: 'eq', value: 'a' }], actions: [{ type: 'setCategory', categoryId: f.id }] });
    const ch = ok(await o.c('GET', '/changes?since=0')).changes.find((x: any) => x.id === r.id); expect(ch.entity).toBe('rule');
    ok(await o.c('PATCH', `/rules/${r.id}`, { name: 'server' }));
    const s = ok(await o.c('POST', '/sync', { clientId: 'x', ops: [{ opId: '1', entity: 'rule', action: 'update', id: r.id, baseVersion: 1, data: { name: 'client', priority: 7 } }] }));
    expect(s.results[0]).toMatchObject({ status: 'merged', conflicts: ['name'] }); expect(s.results[0].entity).toMatchObject({ name: 'server', priority: 7 });
    const vw = await member(o, 'viewer'); err(await req(vw.token, 'POST', o.H + '/rules', { name: 'v', priority: 0, conditions: [{ field: 'payee', op: 'eq', value: 'a' }], actions: [{ type: 'setPayee', value: '' }] }), 403, 'FORBIDDEN');
    expect((await o.c('DELETE', `/rules/${r.id}`)).status).toBe(204); expect((await o.c('DELETE', `/categories/${f.id}`)).status).toBe(204);
  });
});
