import { describe, expect, it } from 'vitest';
import { installFakeServer } from '../test/fakeServer';
import { FakeWebSocket } from '../test/fakeWs';
import { HouseholdStore } from './sync';
import { storage } from './storage';
import { LiveClient, liveUrl } from './live';

const session = { serverUrl: 'http://srv', token: 'tok', email: 'a@b.c', userId: 'u1' };
const hh = { id: 'h1', name: 'Home', baseCurrency: 'USD', role: 'owner' as const };

describe('HouseholdStore', () => {
  it('queues offline, persists, then syncs', async () => {
    const srv = installFakeServer();
    srv.online = false;
    const store = new HouseholdStore(session, hh);
    store.start({ live: false, timers: false });
    store.create('account', { name: 'Cash', currency: 'USD', openingBalance: 100 }, 'a1');
    await store.sync();
    let snap = store.getSnapshot();
    expect(snap.status).toBe('offline');
    expect(snap.state.queue).toHaveLength(1);
    expect(snap.view.account.a1.name).toBe('Cash');
    expect(storage.getHousehold('u1', 'h1')?.queue).toHaveLength(1);
    store.stop();

    // "reload"
    const store2 = new HouseholdStore(session, hh);
    store2.start({ live: false, timers: false });
    expect(store2.getSnapshot().state.queue).toHaveLength(1);
    srv.online = true;
    await store2.sync();
    snap = store2.getSnapshot();
    expect(snap.status).toBe('online');
    expect(snap.state.queue).toHaveLength(0);
    expect(snap.state.server.account.a1.name).toBe('Cash');
    expect(store2.update('account', 'a1', { name: 'Cash' })).toBe(false);
    expect(store2.update('account', 'a1', { name: 'Wallet' })).toBe(true);
    await store2.sync();
    expect(store2.getSnapshot().state.server.account.a1.version).toBe(2);
    store2.stop();
  });

  it('reports rejected ops as conflict and paywall, and rolls back', async () => {
    const srv = installFakeServer();
    const store = new HouseholdStore(session, hh);
    store.start({ live: false, timers: false });
    await store.sync();
    srv.rejectNext = { code: 'PLAN_LIMIT', limit: 'accounts' };
    store.create('account', { name: 'Six', currency: 'USD', openingBalance: 0 }, 'a6');
    await store.sync();
    const snap = store.getSnapshot();
    expect(snap.view.account?.a6).toBeUndefined();
    expect(snap.conflict).toContain('PLAN_LIMIT');
    expect(snap.paywall).toContain('accounts');
    store.dismissConflict();
    store.setPaywall(null);
    expect(store.getSnapshot().conflict).toBeNull();
    store.stop();
  });

  it('handles whole-batch refusal and resync', async () => {
    const srv = installFakeServer();
    const store = new HouseholdStore(session, hh);
    store.start({ live: false, timers: false });
    srv.put('account', { id: 'x', name: 'X', currency: 'USD', openingBalance: 0, version: 1 });
    await store.sync();
    expect(store.getSnapshot().view.account.x).toBeDefined();
    srv.on('POST', /\/sync$/, () => ({ status: 403, body: { error: { code: 'FORBIDDEN' } } }));
    store.remove('account', 'x');
    await store.sync();
    expect(store.getSnapshot().state.queue).toHaveLength(0);
    expect(store.getSnapshot().conflict).toContain('FORBIDDEN');
    srv.resyncNext = true;
    srv.put('category', { id: 'c', name: 'Food', kind: 'expense', version: 1 });
    await store.pull();
    expect(store.getSnapshot().view.category.c).toBeDefined();
    expect(store.getSnapshot().view.account.x).toBeDefined();
    store.stop();
  });

  it('viewer cannot queue', () => {
    installFakeServer();
    const store = new HouseholdStore(session, { ...hh, role: 'viewer' });
    expect(store.create('account', { name: 'A' }, 'a')).toBe(false);
    expect(store.saveBudget('2026-03', 'c', 100, false)).toBe(false);
    expect(store.getSnapshot().state.queue).toHaveLength(0);
  });

  it('budgets create then update', async () => {
    installFakeServer();
    const store = new HouseholdStore(session, hh);
    expect(store.saveBudget('2026-03', 'c', 100, false)).toBe(true);
    expect(store.saveBudget('2026-03', 'c', 200, true)).toBe(true);
    const q = store.getSnapshot().state.queue;
    expect(q.map((o) => o.action)).toEqual(['create', 'update']);
    expect(q[0].id).toBe('2026-03:c');
    await store.refreshBudgets('2026-03');
    expect(store.getSnapshot().state.budgetsCache['2026-03']).toEqual([]);
    store.stop();
  });

  it('pulls on live changes and notifies billing', async () => {
    const srv = installFakeServer();
    const store = new HouseholdStore(session, hh);
    store.start({ live: true, timers: false });
    await store.sync();
    let billing = 0;
    store.onBilling(() => billing++);
    const ws = FakeWebSocket.instances[0];
    expect(ws.url).toBe('ws://srv/api/households/h1/live?token=tok');
    ws.open();
    srv.put('account', { id: 'z', name: 'Z', currency: 'USD', openingBalance: 0, version: 1 });
    ws.send({ type: 'changes', cursor: srv.seq });
    ws.send({ type: 'billing' });
    await new Promise((r) => setTimeout(r, 20));
    await store.sync();
    expect(store.getSnapshot().view.account.z).toBeDefined();
    expect(billing).toBe(1);
    store.stop();
    expect(ws.closed).toBe(true);
  });
});

describe('LiveClient', () => {
  it('reconnects after close', async () => {
    const events: string[] = [];
    const c = new LiveClient(liveUrl('https://x/', 'h', 't'), {
      onChanges: () => events.push('c'),
      onBilling: () => events.push('b'),
      onOpen: () => events.push('open'),
      onClose: () => events.push('close'),
    }, 5);
    c.start();
    const ws = FakeWebSocket.instances[0];
    expect(ws.url).toBe('wss://x/api/households/h/live?token=t');
    ws.open();
    ws.onmessage?.({ data: 'not json' });
    ws.drop();
    await new Promise((r) => setTimeout(r, 30));
    expect(FakeWebSocket.instances.length).toBe(2);
    c.stop();
    expect(events).toEqual(['open', 'close']);
  });
});
