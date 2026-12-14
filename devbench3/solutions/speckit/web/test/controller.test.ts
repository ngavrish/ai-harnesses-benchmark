import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Controller, paywallText } from '../src/controller';
import { STORAGE_KEY, Store, deriveLocal, loadPersisted, uuid } from '../src/store';
import { FakeServer, FakeWebSocket, apiError, flush, installFetch, loggedIn, makeController } from './helpers';

beforeEach(() => {
  localStorage.clear();
  FakeWebSocket.instances = [];
});
afterEach(() => {
  vi.useRealTimers();
});

function local(c: Controller) {
  return deriveLocal(c.store.household()!);
}

describe('auth and households', () => {
  it('logs in, loads households and creates one', async () => {
    const server = new FakeServer();
    installFetch(server.handler);
    const { controller, store } = makeController();
    expect(await controller.login('http://srv/', 'a@b.c', 'password1', true)).toBe(true);
    expect(store.getState().serverUrl).toBe('http://srv');
    expect(store.getState().session?.token).toBe('tok');
    expect(await controller.createHousehold('', 'USD')).toBe(false);
    expect(store.getState().formError).toMatch(/VALIDATION/);
    expect(await controller.createHousehold('Home', 'us')).toBe(false);
    expect(await controller.createHousehold('Home', 'eur')).toBe(true);
    expect(store.getState().formError).toBeNull();
    expect(store.getState().currentHid).toBe('h1');
    expect(store.getState().households[0].baseCurrency).toBe('EUR');
    controller.closeHousehold();
    expect(store.getState().currentHid).toBeNull();
    controller.logout();
    expect(store.getState().session).toBeNull();
  });

  it('shows error on bad login and when offline', async () => {
    const server = new FakeServer();
    const fm = installFetch(server.handler);
    const { controller, store } = makeController();
    expect(await controller.login('http://srv', 'a@b.c', 'wrong')).toBe(false);
    expect(store.getState().formError).toContain('UNAUTHORIZED');
    fm.offline = true;
    expect(await controller.login('http://srv', 'a@b.c', 'password1')).toBe(false);
    expect(store.getState().formError).toMatch(/OFFLINE/);
    expect(store.getState().syncStatus).toBe('offline');
  });
});

describe('offline queue and sync', () => {
  it('queues local changes offline and pushes them later', async () => {
    const server = new FakeServer();
    const { fm, controller, store } = await loggedIn(server);
    expect(store.getState().syncStatus).toBe('online');
    fm.offline = true;
    controller.addAccount('Cash', '', '10.50');
    controller.addCategory('Food', 'expense');
    const l = local(controller);
    const acc = Object.values(l.account)[0];
    const cat = Object.values(l.category)[0];
    expect(acc.openingBalance).toBe(1050);
    expect(acc.currency).toBe('USD');
    controller.saveTransaction({
      type: 'expense', accountId: acc.id, date: '2026-03-01', amount: '2.5', payee: 'Shop', note: '',
      splits: [{ categoryId: cat.id, amount: '' }], toAccountId: '', toAmount: '',
    });
    controller.saveBudget('2026-03', cat.id, '100', true);
    await controller.sync();
    expect(store.getState().syncStatus).toBe('offline');
    expect(store.household()!.queue).toHaveLength(4);
    // persisted across reload
    const reloaded = loadPersisted(localStorage);
    expect(reloaded.data.h1.queue).toHaveLength(4);
    fm.offline = false;
    await controller.sync();
    expect(store.getState().syncStatus).toBe('online');
    expect(store.household()!.queue).toHaveLength(0);
    expect(Object.keys(server.entities.account)).toEqual([acc.id]);
    expect(server.entities.budget[`2026-03:${cat.id}`]).toMatchObject({ month: '2026-03', categoryId: cat.id, limit: 10000, rollover: true });
    expect(server.entities.transaction).toBeDefined();
    const t = Object.values(server.entities.transaction)[0];
    expect(t.splits).toEqual([{ categoryId: cat.id, amount: 250 }]);
    // budget update
    controller.saveBudget('2026-03', cat.id, '150', true);
    const op = store.household()!.queue[0];
    expect(op).toMatchObject({ entity: 'budget', action: 'update', baseVersion: 1, data: { limit: 15000 } });
    await controller.sync();
    expect(server.entities.budget[`2026-03:${cat.id}`].limit).toBe(15000);
    // transaction update sends changed fields only
    controller.saveTransaction(
      { type: 'expense', accountId: acc.id, date: '2026-03-01', amount: '3', payee: 'Shop', note: 'n',
        splits: [{ categoryId: cat.id, amount: '' }], toAccountId: '', toAmount: '' },
      t.id,
    );
    expect(store.household()!.queue[0].data).toEqual({ amount: 300, splits: [{ categoryId: cat.id, amount: 300 }], note: 'n' });
    await controller.sync();
    controller.deleteTransaction(t.id);
    controller.deleteBudget(`2026-03:${cat.id}`);
    await controller.sync();
    expect(server.entities.transaction[t.id]).toBeUndefined();
    controller.deleteCategory(cat.id);
    controller.deleteAccount(acc.id);
    await controller.sync();
    expect(Object.keys(local(controller).account)).toHaveLength(0);
  });

  it('pulls changes of other members and handles 410', async () => {
    const server = new FakeServer();
    const { controller } = await loggedIn(server);
    server.put('account', { id: 'x1', name: 'Other', currency: 'USD', openingBalance: 500, version: 1 });
    server.put('rule', { id: 'r1' });
    await controller.sync();
    expect(local(controller).account.x1.name).toBe('Other');
    server.remove('account', 'x1');
    server.put('account', { id: 'x2', name: 'Two', currency: 'USD', openingBalance: 0, version: 1 });
    server.gone = true;
    await controller.sync();
    expect(local(controller).account.x1).toBeUndefined();
    expect(local(controller).account.x2).toBeDefined();
  });

  it('rolls back rejected ops and reports conflicts and paywall', async () => {
    const server = new FakeServer();
    const { controller, store } = await loggedIn(server);
    server.rejectNext = { code: 'PLAN_LIMIT' };
    controller.addAccount('Sixth', 'USD', '');
    expect(Object.keys(local(controller).account)).toHaveLength(1);
    await controller.sync();
    expect(Object.keys(local(controller).account)).toHaveLength(0);
    expect(store.getState().conflict).toMatch(/rejected/);
    expect(store.getState().paywall).toMatch(/accounts/);
    // merged
    server.put('account', { id: 'm1', name: 'M', currency: 'USD', openingBalance: 0, version: 1 });
    await controller.sync();
    store.set({ conflict: null });
    server.put('account', { id: 'm1', name: 'M2', currency: 'USD', openingBalance: 0, version: 2 });
    // local update based on version 1 (pretend we did not see version 2)
    controller.enqueue('account', 'update', 'm1', 1, { openingBalance: 5 });
    await controller.sync();
    expect(store.getState().conflict).toMatch(/merged/);
  });

  it('validates local input', async () => {
    const server = new FakeServer();
    const { controller, store } = await loggedIn(server);
    expect(controller.act(() => controller.addAccount('', 'USD', ''))).toBe(false);
    expect(store.getState().formError).toMatch(/VALIDATION/);
    expect(controller.act(() => controller.addAccount('A', 'US', ''))).toBe(false);
    expect(controller.act(() => controller.addAccount('A', 'USD', 'x'))).toBe(false);
    expect(controller.act(() => controller.addAccount('A', 'USD', '-5'))).toBe(true);
    expect(store.getState().formError).toBeNull();
    expect(controller.act(() => controller.addAccount(' a ', 'USD', ''))).toBe(false);
    expect(store.getState().formError).toMatch(/DUPLICATE_NAME/);
    expect(controller.act(() => controller.addAccount('B', 'EUR', ''))).toBe(true);
    expect(controller.act(() => controller.addCategory('', 'expense'))).toBe(false);
    expect(controller.act(() => controller.addCategory('Food', 'other'))).toBe(false);
    controller.addCategory('Food', 'expense');
    controller.addCategory('Salary', 'income');
    expect(controller.act(() => controller.addCategory('food', 'expense'))).toBe(false);
    const l = local(controller);
    const [a, b] = Object.values(l.account);
    const food = Object.values(l.category).find((x) => x.name === 'Food')!;
    const salary = Object.values(l.category).find((x) => x.name === 'Salary')!;
    const base = { accountId: a.id, date: '2026-03-01', amount: '10', payee: '', note: '', toAccountId: '', toAmount: '' };
    const bad = [
      { ...base, type: 'expense' as const, accountId: 'nope', splits: [] },
      { ...base, type: 'expense' as const, date: '2026-02-30', splits: [] },
      { ...base, type: 'expense' as const, amount: '0', splits: [] },
      { ...base, type: 'expense' as const, splits: [] },
      { ...base, type: 'expense' as const, splits: [{ categoryId: salary.id, amount: '' }] },
      { ...base, type: 'expense' as const, splits: [{ categoryId: food.id, amount: '4' }, { categoryId: food.id, amount: '6' }] },
      { ...base, type: 'expense' as const, splits: [{ categoryId: food.id, amount: '4' }] },
      { ...base, type: 'transfer' as const, splits: [], toAccountId: a.id },
      { ...base, type: 'transfer' as const, splits: [], toAccountId: b.id },
      { ...base, type: 'transfer' as const, splits: [], toAccountId: 'zzz' },
    ];
    for (const f of bad) expect(controller.act(() => controller.saveTransaction(f))).toBe(false);
    expect(controller.act(() => controller.saveTransaction({ ...base, type: 'transfer', splits: [], toAccountId: b.id, toAmount: '9' }))).toBe(true);
    const tr = Object.values(local(controller).transaction)[0];
    expect(tr).toMatchObject({ type: 'transfer', amount: 1000, toAmount: 900 });
    expect(controller.act(() => controller.deleteAccount(a.id))).toBe(false);
    expect(store.getState().formError).toMatch(/IN_USE/);
    expect(controller.act(() => controller.saveBudget('2026-3', food.id, '1', false))).toBe(false);
    expect(controller.act(() => controller.saveBudget('2026-03', salary.id, '1', false))).toBe(false);
    expect(controller.act(() => controller.saveBudget('2026-03', food.id, '0', false))).toBe(false);
    expect(controller.act(() => controller.deleteBudget('nope'))).toBe(false);
    expect(controller.act(() => controller.deleteTransaction('nope'))).toBe(false);
    expect(controller.act(() => controller.deleteCategory('nope'))).toBe(false);
    expect(controller.act(() => controller.deleteAccount('nope'))).toBe(false);
  });

  it('does not queue changes for viewers', async () => {
    const server = new FakeServer();
    server.role = 'viewer';
    const { controller, store } = await loggedIn(server);
    expect(controller.canEdit()).toBe(false);
    expect(controller.act(() => controller.addAccount('A', 'USD', ''))).toBe(false);
    expect(store.household()!.queue).toHaveLength(0);
    expect(store.getState().formError).toMatch(/FORBIDDEN/);
  });

  it('sends ops in batches of at most 500', async () => {
    const server = new FakeServer();
    const { fm, controller, store } = await loggedIn(server);
    fm.offline = true;
    for (let i = 0; i < 501; i++) controller.enqueue('category', 'create', uuid(), null, { name: `c${i}`, kind: 'expense' });
    await flush();
    await controller.sync();
    fm.offline = false;
    await controller.sync();
    expect(server.syncCalls.map((c) => c.ops.length)).toEqual([500, 1]);
    expect(store.household()!.queue).toHaveLength(0);
  });
});

describe('ordering', () => {
  it('aligns same-date transaction order with the server', async () => {
    const server = new FakeServer();
    const base = { type: 'income', date: '2026-03-01', accountId: 'a', amount: 1, splits: [], toAccountId: null, toAmount: null, payee: '', note: '' };
    server.put('transaction', { ...base, id: 't1', version: 1 });
    server.put('transaction', { ...base, id: 't2', version: 1 });
    server.put('transaction', { ...base, id: 't1', version: 2, note: 'edited' });
    const { controller } = await loggedIn(server, {}, [
      (req) => (req.path.includes('/transactions?limit=1000') ? { body: [server.entities.transaction.t2, server.entities.transaction.t1] } : undefined),
    ]);
    const { sortTransactions } = await import('../src/calc');
    const d = controller.store.household()!;
    expect(sortTransactions(Object.values(deriveLocal(d).transaction), d.order).map((t) => t.id)).toEqual(['t2', 't1']);
  });
});

describe('live and timers', () => {
  it('connects via websocket, pulls on changes, refreshes billing and reconnects', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const server = new FakeServer();
    const { controller, store, fm } = await loggedIn(server, { WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket });
    expect(FakeWebSocket.instances).toHaveLength(1);
    const ws = FakeWebSocket.instances[0];
    expect(ws.url).toBe('ws://srv/api/households/h1/live?token=tok');
    ws.open();
    expect(store.getState().liveConnected).toBe(true);
    server.put('category', { id: 'c9', name: 'Live', kind: 'expense', version: 1 });
    ws.message({ type: 'changes', cursor: server.seq });
    await vi.waitFor(() => expect(local(controller).category.c9).toBeDefined());
    server.billing = { ...server.billing, plan: 'plus' };
    ws.message({ type: 'billing' });
    await vi.waitFor(() => expect(store.getState().billing?.plan).toBe('plus'));
    ws.onmessage?.({ data: 'not json' });
    ws.close();
    expect(store.getState().liveConnected).toBe(false);
    await vi.advanceTimersByTimeAsync(1100);
    expect(FakeWebSocket.instances).toHaveLength(2);
    // tick: pending ops → sync
    fm.offline = true;
    controller.addCategory('Q', 'expense');
    await vi.advanceTimersByTimeAsync(10);
    fm.offline = false;
    await vi.advanceTimersByTimeAsync(5000);
    controller.onTick();
    await vi.waitFor(() => expect(store.household()!.queue).toHaveLength(0));
    controller.stopTimers();
    expect(FakeWebSocket.instances[1].closed).toBe(true);
  });

  it('start() resumes household and handles checkout return', async () => {
    const server = new FakeServer();
    const { controller } = await loggedIn(server);
    controller.stopTimers();
    window.history.replaceState(null, '', '/?screen=billing');
    const store2 = new Store(localStorage);
    const c2 = new Controller(store2, { WebSocketImpl: null, autoTimers: false });
    c2.start();
    expect(store2.getState().screen).toBe('billing');
    expect(window.location.search).toBe('');
    await vi.waitFor(() => expect(store2.getState().billing?.plan).toBe('free'));
  });
});

describe('billing', () => {
  it('checks out and cancels', async () => {
    const server = new FakeServer();
    const navigate = vi.fn();
    const { controller, fm, store } = await loggedIn(server, { navigate }, [
      (req) => (req.path.endsWith('/billing/checkout') ? { body: { url: 'https://pay/x' } } : undefined),
      (req) => (req.path.endsWith('/billing/cancel') ? { body: { ...server.billing, status: 'active', cancelAtPeriodEnd: true } } : undefined),
    ]);
    await controller.checkout('plus');
    expect(navigate).toHaveBeenCalledWith('https://pay/x');
    const call = fm.calls.find((c) => c.path.endsWith('/billing/checkout'))!;
    expect(call.body).toEqual({ plan: 'plus', successUrl: `${location.origin}/?screen=billing`, cancelUrl: `${location.origin}/?screen=billing` });
    await controller.cancelSubscription();
    expect(fm.calls.find((c) => c.path.endsWith('/billing/cancel'))!.body).toEqual({ atPeriodEnd: true });
    expect(store.getState().billing?.cancelAtPeriodEnd).toBe(true);
    await controller.refreshBilling(true);
    expect(fm.calls.some((c) => c.path.endsWith('/billing?refresh=true'))).toBe(true);
  });

  it('shows paywall on REST plan errors', async () => {
    const server = new FakeServer();
    const { controller, store } = await loggedIn(server, {}, [
      (req) => (req.path.endsWith('/x') ? apiError(402, 'PLAN_LIMIT', { limit: 'members', max: 2 }) : undefined),
      (req) => (req.path.endsWith('/y') ? apiError(402, 'PLAN_REQUIRED') : undefined),
    ]);
    await controller.online((cfg) => import('../src/api').then((m) => m.request(cfg, 'GET', controller.H('/x'))));
    expect(store.getState().paywall).toMatch(/members/);
    expect(store.getState().formError).toMatch(/PLAN_LIMIT/);
    await controller.online((cfg) => import('../src/api').then((m) => m.request(cfg, 'GET', controller.H('/y'))));
    expect(store.getState().paywall).toMatch(/assistant/);
    expect(paywallText('PLAN_LIMIT')).toMatch(/limit/);
  });
});

describe('store', () => {
  it('survives corrupt storage', () => {
    localStorage.setItem(STORAGE_KEY, '{bad');
    expect(loadPersisted(localStorage).session).toBeNull();
    expect(loadPersisted(undefined).data).toEqual({});
    const s = new Store(undefined);
    s.set({ formError: 'x' });
    expect(s.getState().formError).toBe('x');
    expect(s.household()).toBeNull();
  });
});
