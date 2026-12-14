import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { render } from '@testing-library/react';
import { FakeServer } from './test/fakeServer';
import { loggedIn, renderApp } from './test/helpers';
import { MockWebSocket } from './test/setup';

const tid = (id: string) => screen.getByTestId(id);

describe('login and households', () => {
  it('registers, creates a household and opens it', async () => {
    const server = new FakeServer().install();
    const user = userEvent.setup();
    render(<App />);
    await user.clear(tid('server-url'));
    await user.type(tid('server-url'), 'http://srv');
    await user.type(tid('auth-email'), 'a@b.c');
    await user.type(tid('auth-password'), 'password1');
    await user.click(tid('auth-register'));
    await screen.findByTestId('household-create');
    expect(server.calls.some((c) => c.path === '/api/auth/register')).toBe(true);
    await user.type(tid('household-name'), 'Family');
    await user.clear(tid('household-currency'));
    await user.type(tid('household-currency'), 'eur');
    await user.click(tid('household-create'));
    await screen.findByTestId('nav-accounts');
    expect(tid('account-currency')).toHaveValue('EUR');
    await user.click(tid('nav-households'));
    expect(await screen.findAllByTestId('household-row')).toHaveLength(1);
    await user.click(tid('auth-logout'));
    await screen.findByTestId('auth-login');
    expect(tid('server-url')).toHaveValue('http://srv');
  });

  it('shows form-error on bad login and offline', async () => {
    const server = new FakeServer().install();
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByTestId('form-error')).toBeNull();
    await user.type(tid('auth-email'), 'a@b.c');
    await user.type(tid('auth-password'), 'bad');
    await user.click(tid('auth-login'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('UNAUTHORIZED');
    server.online = false;
    await user.click(tid('auth-login'));
    await waitFor(() => expect(tid('form-error')).toHaveTextContent('NETWORK'));
  });
});

describe('accounts offline', () => {
  it('creates accounts offline, survives reload, then syncs', async () => {
    const { server } = loggedIn();
    server.online = false;
    const user = userEvent.setup();
    const r = renderApp();
    await waitFor(() => expect(tid('sync-status')).toHaveTextContent('offline'));
    await user.type(tid('account-name'), 'Cash');
    await user.type(tid('account-opening'), '-12.5');
    await user.click(tid('account-add'));
    const row = await screen.findByTestId('account-row');
    expect(within(row).getByTestId('account-balance')).toHaveTextContent('-12.50');
    expect(tid('sync-pending')).toHaveTextContent('1');
    r.unmount();
    renderApp();
    expect(await screen.findByTestId('account-row')).toHaveTextContent('Cash');
    expect(tid('sync-pending')).toHaveTextContent('1');
    server.online = true;
    await user.click(tid('sync-now'));
    await waitFor(() => expect(tid('sync-pending')).toHaveTextContent('0'));
    expect(tid('sync-status')).toHaveTextContent('online');
    expect(Object.values(server.ents.account)[0]).toMatchObject({ name: 'Cash', openingBalance: -1250, currency: 'USD' });
  });

  it('validates input and duplicate names, deletes', async () => {
    loggedIn();
    const user = userEvent.setup();
    renderApp();
    await user.type(tid('account-name'), 'Cash');
    await user.type(tid('account-opening'), '1.234');
    await user.click(tid('account-add'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('VALIDATION');
    await user.clear(tid('account-opening'));
    await user.click(tid('account-add'));
    await screen.findByTestId('account-row');
    expect(screen.queryByTestId('form-error')).toBeNull();
    await user.type(tid('account-name'), 'cash ');
    await user.click(tid('account-add'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('DUPLICATE_NAME');
    await user.click(tid('account-delete'));
    await waitFor(() => expect(screen.queryByTestId('account-row')).toBeNull());
  });

  it('shows paywall and conflict from deferred sync rejection', async () => {
    const { server } = loggedIn();
    server.maxAccounts = 0;
    const user = userEvent.setup();
    renderApp();
    await user.type(tid('account-name'), 'Cash');
    await user.click(tid('account-add'));
    expect(await screen.findByTestId('paywall')).toHaveTextContent('accounts');
    expect(tid('sync-conflict')).toHaveTextContent('PLAN_LIMIT');
    await waitFor(() => expect(screen.queryByTestId('account-row')).toBeNull());
    await user.click(tid('sync-conflict-dismiss'));
    expect(screen.queryByTestId('sync-conflict')).toBeNull();
    await user.click(tid('paywall-dismiss'));
    expect(screen.queryByTestId('paywall')).toBeNull();
  });

  it('viewer sees no forms', async () => {
    loggedIn({ role: 'viewer' });
    renderApp();
    await screen.findByTestId('nav-accounts');
    expect(screen.queryByTestId('account-add')).toBeNull();
    fireEvent.click(tid('nav-transactions'));
    expect(screen.queryByTestId('tx-save')).toBeNull();
    fireEvent.click(tid('nav-categories'));
    expect(screen.queryByTestId('category-add')).toBeNull();
    fireEvent.click(tid('nav-budgets'));
    expect(screen.queryByTestId('budget-save')).toBeNull();
    fireEvent.click(tid('nav-import'));
    expect(screen.queryByTestId('import-run')).toBeNull();
  });

  it('pulls remote changes on live notification', async () => {
    const { server } = loggedIn();
    renderApp();
    await waitFor(() => expect(MockWebSocket.instances.length).toBeGreaterThan(0));
    const ws = MockWebSocket.instances[MockWebSocket.instances.length - 1];
    expect(ws.url).toBe('ws://srv/api/households/h1/live?token=tok');
    act(() => ws.serverOpen());
    server.put('account', { id: 'r1', name: 'Remote', currency: 'USD', openingBalance: 500 });
    act(() => ws.serverSend({ type: 'changes', cursor: server.seq }));
    expect(await screen.findByTestId('account-row')).toHaveTextContent('Remote');
    expect(screen.getByTestId('account-balance')).toHaveTextContent('5.00');
  });
});

describe('categories', () => {
  it('adds categories with kind', async () => {
    const { server } = loggedIn({ screen: 'categories' });
    const user = userEvent.setup();
    renderApp();
    await user.type(tid('category-name'), 'Salary');
    await user.selectOptions(tid('category-kind'), 'income');
    await user.click(tid('category-add'));
    await user.type(tid('category-name'), 'Food');
    await user.selectOptions(tid('category-kind'), 'expense');
    await user.click(tid('category-add'));
    await waitFor(() => expect(screen.getAllByTestId('category-row').map((e) => e.textContent)).toEqual(['Salary', 'Food']));
    await waitFor(() => expect(Object.values(server.ents.category ?? {})).toHaveLength(2));
    expect(Object.values(server.ents.category).map((c) => c.kind).sort()).toEqual(['expense', 'income']);
    await user.click(screen.getAllByTestId('category-delete')[0]);
    await waitFor(() => expect(screen.getAllByTestId('category-row')).toHaveLength(1));
  });
});
