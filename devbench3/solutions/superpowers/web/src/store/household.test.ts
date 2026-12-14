import { Api } from '../api';
import { FakeServer } from '../test/fakeServer';
import { HouseholdStore } from './household';

function setup(role = 'owner') {
  const server = new FakeServer().install();
  server.households.push({ id: 'h1', name: 'Home', baseCurrency: 'USD', role, timezone: 'UTC' });
  server.role = role;
  const api = new Api('http://srv', 'tok');
  const store = new HouseholdStore(api, 'u1', { id: 'h1', name: 'Home', baseCurrency: 'USD', role }, 'client-1');
  return { server, api, store };
}

describe('HouseholdStore', () => {
  it('queues offline changes, persists them and syncs later', async () => {
    const { server, store } = setup();
    server.online = false;
    store.mutate('account', 'create', 'a1', { name: 'Cash', currency: 'USD', openingBalance: 100 });
    await store.sync();
    expect(store.status).toBe('offline');
    expect(store.pending).toBe(1);
    expect(store.list('account')[0].name).toBe('Cash');
    // reload from storage
    const again = new HouseholdStore(store.api, 'u1', store.state.info, 'client-1');
    expect(again.pending).toBe(1);
    expect(again.list('account')[0].name).toBe('Cash');
    server.online = true;
    await again.sync();
    expect(again.status).toBe('online');
    expect(again.pending).toBe(0);
    expect(server.ents.account.a1.name).toBe('Cash');
    expect(again.state.cursor).toBe(1);
    const syncCall = server.calls.find((c) => c.path.endsWith('/sync'));
    expect(syncCall?.body.clientId).toBe('client-1');
    expect(syncCall?.body.ops[0]).toMatchObject({ entity: 'account', action: 'create', id: 'a1' });
  });

  it('sends only changed fields with baseVersion', async () => {
    const { server, store } = setup();
    server.put('account', { id: 'a', name: 'A', currency: 'USD', openingBalance: 0 });
    await store.sync();
    store.mutate('account', 'update', 'a', { name: 'B', currency: 'USD' });
    await store.sync();
    const sync = server.calls.filter((c) => c.path.endsWith('/sync')).pop();
    expect(sync?.body.ops[0]).toMatchObject({ action: 'update', baseVersion: 1, data: { name: 'B' } });
    expect(store.list('account')[0]).toMatchObject({ name: 'B', version: 2 });
    expect(store.mutate('account', 'update', 'a', { name: 'B' })).toBeNull();
  });

  it('rolls back rejected ops and flags conflict + paywall', async () => {
    const { server, store } = setup();
    server.maxAccounts = 1;
    server.online = false;
    store.mutate('account', 'create', 'a1', { name: 'One', currency: 'USD' });
    store.mutate('account', 'create', 'a2', { name: 'Two', currency: 'USD' });
    await store.sync();
    expect(store.list('account')).toHaveLength(2);
    server.online = true;
    await store.sync();
    expect(store.list('account').map((a) => a.name)).toEqual(['One']);
    expect(store.state.conflict).toContain('PLAN_LIMIT');
    expect(store.state.paywall).toContain('accounts');
    store.dismissConflict();
    expect(store.state.conflict).toBeNull();
  });

  it('flags merged updates', async () => {
    const { server, store } = setup();
    server.put('category', { id: 'c', name: 'Food', kind: 'expense' });
    await store.sync();
    server.put('category', { id: 'c', name: 'Food2', kind: 'expense' });
    server.online = false;
    store.mutate('category', 'update', 'c', { name: 'Mine' });
    await store.sync();
    server.online = true;
    await store.sync();
    expect(store.state.conflict).toContain('merged');
    expect(store.list('category')[0].name).toBe('Food2');
  });

  it('pulls remote changes and deletions; resyncs on 410', async () => {
    const { server, store } = setup();
    server.put('account', { id: 'a', name: 'A', currency: 'USD' });
    server.put('account', { id: 'b', name: 'B', currency: 'USD' });
    await store.sync();
    server.remove('account', 'a');
    await store.sync();
    expect(store.list('account').map((a) => a.id)).toEqual(['b']);
    let first = true;
    server.on('GET', /\/changes$/, (req) => {
      if (first && req.query.get('since') !== '0') {
        first = false;
        return server.error(410, 'RESYNC_REQUIRED');
      }
      return { body: server.changes(Number(req.query.get('since'))) };
    });
    server.put('account', { id: 'c', name: 'C', currency: 'USD' });
    await store.sync();
    expect(store.list('account').map((a) => a.id).sort()).toEqual(['b', 'c']);
  });

  it('viewer never enqueues', () => {
    const { store } = setup('viewer');
    expect(() => store.mutate('account', 'create', 'a', { name: 'x' })).toThrow(/FORBIDDEN|Viewer/);
    expect(store.pending).toBe(0);
  });

  it('keeps ops added during in-flight push', async () => {
    const { server, store } = setup();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    server.on('POST', /\/sync$/, async (req) => {
      await gate;
      return { body: { results: req.body.ops.map((op: any) => server.applyOp(op)), cursor: server.seq } };
    });
    store.mutate('account', 'create', 'a', { name: 'A', currency: 'USD' });
    const p = store.sync();
    await new Promise((r) => setTimeout(r, 5));
    store.mutate('account', 'update', 'a', { name: 'A2' });
    expect(store.pending).toBe(2);
    release();
    await p;
    await store.sync();
    expect(store.pending).toBe(0);
    expect(server.ents.account.a.name).toBe('A2');
  });
});

describe('push results', () => {
  it('keeps applied entities visible when pull fails after push', async () => {
    const { server, store } = setup();
    server.on('GET', /\/changes$/, () => {
      throw new TypeError('Failed to fetch');
    });
    store.mutate('category', 'create', 'c1', { name: 'Food', kind: 'expense' });
    await store.sync();
    expect(store.pending).toBe(0);
    expect(store.status).toBe('offline');
    expect(store.list('category').map((c) => c.name)).toEqual(['Food']);
  });
});
