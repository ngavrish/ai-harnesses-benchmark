import { describe, expect, it } from 'vitest';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { App } from './App';
import { installFakeServer } from './test/fakeServer';
import { storage } from './core/storage';
import { click, flush, tid, tids, type } from './test/helpers';

describe('App', () => {
  it('logs in, lists households, opens one and logs out', async () => {
    installFakeServer();
    storage.setServerUrl('http://remembered');
    render(<App />);
    expect((tid('server-url') as HTMLInputElement).value).toBe('http://remembered');
    type('server-url', 'http://srv/');
    type('auth-email', 'a@b.c');
    type('auth-password', 'password1');
    click('auth-register');
    await waitFor(() => expect(tids('household-row')).toHaveLength(1));
    expect(storage.getServerUrl()).toBe('http://srv');
    fireEvent.click(tids('household-row')[0]);
    await waitFor(() => expect(tid('nav-accounts')).toBeTruthy());
    expect(tid('sync-pending').textContent).toBe('0');
    await waitFor(() => expect(tid('sync-status').textContent).toBe('online'));
    expect(storage.getSelected()).toBe('h1');
    click('nav-households');
    await waitFor(() => expect(tid('auth-logout')).toBeTruthy());
    click('auth-logout');
    expect(tid('auth-login')).toBeTruthy();
    expect(storage.getSession()).toBeNull();
  });

  it('shows login errors and validates url', async () => {
    installFakeServer();
    render(<App />);
    type('server-url', 'nope');
    click('auth-login');
    expect(tid('form-error').textContent).toContain('VALIDATION');
    type('server-url', 'http://srv');
    type('auth-email', 'a@b.c');
    type('auth-password', 'wrong');
    fireEvent.submit(tid('auth-login').closest('form')!);
    await waitFor(() => expect(tid('form-error').textContent).toContain('UNAUTHORIZED'));
  });

  it('creates a household and restores session after reload', async () => {
    installFakeServer();
    storage.setSession({ serverUrl: 'http://srv', token: 'tok', email: 'a@b.c', userId: 'u1' });
    const { unmount } = render(<App />);
    await waitFor(() => expect(tids('household-row')).toHaveLength(1));
    type('household-currency', 'usdx');
    click('household-create');
    expect(tid('form-error').textContent).toContain('VALIDATION');
    type('household-name', 'Family');
    type('household-currency', 'eur');
    click('household-create');
    await waitFor(() => expect(tid('account-currency')).toBeTruthy());
    expect((tid('account-currency') as HTMLInputElement).value).toBe('EUR');
    await flush(10);
    unmount();
    render(<App />);
    await waitFor(() => expect(tid('nav-accounts')).toBeTruthy());
  });

  it('opens billing after returning from checkout', async () => {
    const srv = installFakeServer();
    srv.on('GET', /\/billing$/, ({ query }) => ({
      body: {
        plan: query.get('refresh') ? 'plus' : 'free',
        status: 'active',
        usage: { members: 1, accounts: 0, recurring: 0, assistantMessages: 0 },
        limits: { members: 5, accounts: null, recurring: null, assistantMessages: 50, importRows: 10000 },
      },
    }));
    storage.setSession({ serverUrl: 'http://srv', token: 'tok', email: 'a@b.c', userId: 'u1' });
    storage.setSelected('h1');
    storage.setHousehold('u1', {
      household: { id: 'h1', name: 'Home', baseCurrency: 'USD', role: 'owner' },
      server: {},
      cursor: 0,
      queue: [],
      rates: [],
      order: {},
      orderCounter: 0,
      budgetsCache: {},
    });
    window.history.replaceState(null, '', '/?billing=return');
    render(<App />);
    await waitFor(() => expect(tid('billing-plan').textContent).toBe('plus'));
    expect(window.location.search).toBe('');
  });
});
