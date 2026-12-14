import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deriveLocal } from '../src/store';
import { FakeServer, FakeWebSocket, apiError, installFetch, loggedIn, makeController, renderApp } from './helpers';

beforeEach(() => {
  localStorage.clear();
  FakeWebSocket.instances = [];
});
afterEach(() => cleanup());

const tid = (id: string) => screen.getByTestId(id);
const type = (id: string, v: string) => fireEvent.change(tid(id), { target: { value: v } });
const click = (id: string) => fireEvent.click(tid(id));

describe('login and households', () => {
  it('registers, creates a household and logs out', async () => {
    const server = new FakeServer();
    installFetch(server.handler);
    const { controller } = makeController();
    renderApp(controller);
    type('server-url', 'http://srv');
    type('auth-email', 'a@b.c');
    type('auth-password', 'password1');
    click('auth-register');
    await screen.findByTestId('household-create');
    type('household-name', 'Family');
    type('household-currency', 'eur');
    click('household-create');
    await screen.findByTestId('nav-accounts');
    expect(tid('sync-status')).toBeInTheDocument();
    await waitFor(() => expect(tid('sync-status').textContent).toBe('online'));
    click('nav-households');
    const row = await screen.findByTestId('household-row');
    expect(row.textContent).toContain('Family');
    fireEvent.click(row);
    await screen.findByTestId('nav-accounts');
    click('nav-households');
    click('auth-logout');
    await screen.findByTestId('auth-login');
  });

  it('shows login errors', async () => {
    const server = new FakeServer();
    installFetch(server.handler);
    const { controller } = makeController();
    renderApp(controller);
    type('auth-email', 'a@b.c');
    type('auth-password', 'wrong');
    click('auth-login');
    expect((await screen.findByTestId('form-error')).textContent).toContain('UNAUTHORIZED');
  });
});

describe('core screens', () => {
  it('manages accounts, categories, transactions and budgets offline', async () => {
    const server = new FakeServer();
    const { controller, fm } = await loggedIn(server);
    renderApp(controller);
    fm.offline = true;
    type('account-name', 'Cash');
    type('account-opening', '100');
    click('account-add');
    type('account-name', 'Bank');
    type('account-currency', 'USD');
    click('account-add');
    expect(screen.getAllByTestId('account-row')).toHaveLength(2);
    expect(screen.getAllByTestId('account-balance')[0].textContent).toBe('100.00');
    // duplicate → error
    type('account-name', 'cash');
    click('account-add');
    expect(tid('form-error').textContent).toContain('DUPLICATE_NAME');
    click('nav-categories');
    type('category-name', 'Food');
    click('category-add');
    expect(screen.queryByTestId('form-error')).toBeNull();
    type('category-name', 'Fun');
    click('category-add');
    type('category-name', 'Salary');
    fireEvent.change(tid('category-kind'), { target: { value: 'income' } });
    click('category-add');
    expect(screen.getAllByTestId('category-row')).toHaveLength(3);
    click('nav-transactions');
    type('tx-amount', '12.5');
    type('tx-payee', 'Shop');
    type('tx-date', '2026-03-05');
    click('tx-save');
    expect(screen.getAllByTestId('tx-row')).toHaveLength(1);
    expect(screen.getAllByTestId('tx-row')[0].textContent).toContain('12.50');
    // split transaction
    type('tx-amount', '30');
    type('tx-date', '2026-03-06');
    click('tx-split-add');
    const cats = screen.getAllByTestId('tx-split-category');
    const amounts = screen.getAllByTestId('tx-split-amount');
    const funOpt = within(cats[1] as HTMLElement).getByText('Fun') as HTMLOptionElement;
    fireEvent.change(cats[1], { target: { value: funOpt.value } });
    fireEvent.change(amounts[0], { target: { value: '10' } });
    fireEvent.change(amounts[1], { target: { value: '20' } });
    click('tx-save');
    expect(screen.queryByTestId('form-error')).toBeNull();
    expect(screen.getAllByTestId('tx-row')).toHaveLength(2);
    // income
    click('tx-type-income');
    type('tx-amount', '1000');
    click('tx-save');
    // transfer
    click('tx-type-transfer');
    type('tx-amount', '5');
    expect(tid('tx-to-account')).toBeInTheDocument();
    click('tx-save');
    expect(screen.getAllByTestId('tx-row')).toHaveLength(4);
    // edit first (latest) transaction
    fireEvent.click(screen.getAllByTestId('tx-edit')[3]);
    expect((tid('tx-amount') as HTMLInputElement).value).toBe('12.50');
    type('tx-amount', '15');
    click('tx-save');
    await waitFor(() => expect(screen.getAllByTestId('tx-row')[3].textContent).toContain('15.00'));
    click('nav-accounts');
    const balances = screen.getAllByTestId('account-balance').map((e) => e.textContent);
    expect(balances).toEqual(['1050.00', '5.00']);
    click('nav-budgets');
    type('budget-month', '2026-03');
    type('budget-limit', '40');
    fireEvent.click(tid('budget-rollover'));
    click('budget-save');
    const row = screen.getByTestId('budget-row');
    expect(row.textContent).toContain('Food');
    expect(within(row).getByTestId('budget-spent').textContent).toBe('25.00');
    expect(within(row).getByTestId('budget-remaining').textContent).toBe('15.00');
    expect(within(row).getByTestId('budget-status').textContent).toBe('OK');
    type('budget-limit', '20');
    click('budget-save');
    expect(within(tid('budget-row')).getByTestId('budget-status').textContent).toBe('OVER');
    // sync panel
    expect(Number(tid('sync-pending').textContent)).toBeGreaterThan(0);
    await act(async () => {
      click('sync-now');
      await controller.sync();
    });
    expect(tid('sync-status').textContent).toBe('offline');
    fm.offline = false;
    await act(async () => {
      click('sync-now');
      await controller.sync();
    });
    await waitFor(() => expect(tid('sync-pending').textContent).toBe('0'));
    expect(tid('sync-status').textContent).toBe('online');
    expect(Object.keys(server.entities.transaction)).toHaveLength(4);
    // delete transaction & budget & account
    fireEvent.click(tid('budget-delete'));
    click('nav-transactions');
    fireEvent.click(screen.getAllByTestId('tx-delete')[0]);
    expect(screen.getAllByTestId('tx-row')).toHaveLength(3);
    click('nav-accounts');
    fireEvent.click(screen.getAllByTestId('account-delete')[0]);
    expect(tid('form-error').textContent).toContain('IN_USE');
  });

  it('shows and dismisses sync conflicts', async () => {
    const server = new FakeServer();
    const { controller } = await loggedIn(server);
    renderApp(controller);
    server.rejectNext = { code: 'PLAN_LIMIT', limit: 'accounts' };
    type('account-name', 'X');
    click('account-add');
    await act(async () => {
      await controller.sync();
    });
    expect(tid('sync-conflict').textContent).not.toBe('');
    expect(tid('paywall').textContent).toContain('accounts');
    expect(screen.queryAllByTestId('account-row')).toHaveLength(0);
    click('sync-conflict-dismiss');
    expect(screen.queryByTestId('sync-conflict')).toBeNull();
    click('paywall-dismiss');
    expect(screen.queryByTestId('paywall')).toBeNull();
  });

  it('hides edit forms for viewers', async () => {
    const server = new FakeServer();
    server.role = 'viewer';
    const { controller } = await loggedIn(server);
    renderApp(controller);
    expect(screen.queryByTestId('account-add')).toBeNull();
    click('nav-categories');
    expect(screen.queryByTestId('category-add')).toBeNull();
    click('nav-transactions');
    expect(screen.queryByTestId('tx-save')).toBeNull();
    click('nav-budgets');
    expect(screen.queryByTestId('budget-save')).toBeNull();
  });

  it('shows server budget values when rates are missing', async () => {
    const server = new FakeServer();
    server.put('account', { id: 'e', name: 'Euro', currency: 'EUR', openingBalance: 0, version: 1 });
    server.put('category', { id: 'c', name: 'Food', kind: 'expense', version: 1 });
    server.put('transaction', {
      id: 't', type: 'expense', date: '2026-03-02', accountId: 'e', amount: 100, splits: [{ categoryId: 'c', amount: 100 }],
      toAccountId: null, toAmount: null, payee: '', note: '', version: 1,
    });
    server.put('budget', { id: '2026-03:c', month: '2026-03', categoryId: 'c', limit: 1000, rollover: false, version: 1 });
    const { controller } = await loggedIn(server, {}, [
      (req) =>
        req.path.includes('/budgets?month=2026-03')
          ? { body: [{ id: '2026-03:c', month: '2026-03', categoryId: 'c', limit: 1000, rollover: false, version: 1, spent: 110, carryIn: 0, available: 1000, remaining: 890, over: false }] }
          : undefined,
    ]);
    renderApp(controller);
    click('nav-budgets');
    type('budget-month', '2026-03');
    await waitFor(() => expect(tid('budget-spent').textContent).toBe('1.10'));
    expect(tid('budget-remaining').textContent).toBe('8.90');
  });
});

describe('reports and import', () => {
  it('shows cashflow and errors offline', async () => {
    const server = new FakeServer();
    const { controller, fm } = await loggedIn(server, {}, [
      (req) =>
        req.path.includes('/reports/cashflow')
          ? { body: { baseCurrency: 'USD', months: [{ month: '2026-01', income: 1000, expense: 250, net: 750 }, { month: '2026-02', income: 0, expense: 100, net: -100 }] } }
          : undefined,
    ]);
    renderApp(controller);
    click('nav-reports');
    type('report-from', '2026-01');
    type('report-to', '2026-02');
    click('report-show');
    const rows = await screen.findAllByTestId('cashflow-row');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('2026-01');
    expect(within(rows[1]).getByTestId('cashflow-net').textContent).toBe('-1.00');
    fm.offline = true;
    click('report-show');
    expect((await screen.findByTestId('form-error')).textContent).not.toBe('');
  });

  it('imports CSV', async () => {
    const server = new FakeServer();
    server.put('account', { id: 'a', name: 'Cash', currency: 'USD', openingBalance: 0, version: 1 });
    server.put('category', { id: 'i', name: 'Salary', kind: 'income', version: 1 });
    server.put('category', { id: 'e', name: 'Food', kind: 'expense', version: 1 });
    const { controller, fm } = await loggedIn(server, {}, [
      (req) => (req.path.endsWith('/accounts/a/import') ? { body: { imported: 2, duplicates: 1, errors: [{ line: 4, message: 'bad' }] } } : undefined),
    ]);
    renderApp(controller);
    click('nav-import');
    type('import-csv', 'date,amount,payee,note\n2026-01-01,10,a,\n');
    click('import-run');
    expect((await screen.findByTestId('import-result')).textContent).toBe('imported 2, duplicates 1, errors 1');
    const call = fm.calls.find((c) => c.path.endsWith('/import'))!;
    expect(call.body).toMatchObject({ incomeCategoryId: 'i', expenseCategoryId: 'e' });
    expect(deriveLocal(controller.store.household()!).account.a).toBeDefined();
  });
});

describe('billing screen', () => {
  it('shows plan, usage and upgrade buttons for owner', async () => {
    const server = new FakeServer();
    const { controller } = await loggedIn(server);
    renderApp(controller);
    click('nav-billing');
    await waitFor(() => expect(tid('billing-plan').textContent).toBe('free'));
    expect(tid('billing-status').textContent).toBe('none');
    expect(tid('billing-usage').textContent).toContain('accounts 0/5');
    expect(tid('billing-usage').textContent).toContain('assistant 0/∞');
    expect(tid('billing-upgrade-plus')).toBeInTheDocument();
    expect(tid('billing-cancel')).toBeInTheDocument();
    click('billing-refresh');
  });

  it('hides upgrade for non-owners', async () => {
    const server = new FakeServer();
    server.role = 'editor';
    const { controller } = await loggedIn(server);
    renderApp(controller);
    click('nav-billing');
    await screen.findByTestId('billing-plan');
    expect(screen.queryByTestId('billing-upgrade-plus')).toBeNull();
  });
});

describe('assistant', () => {
  function sse(events: [string, unknown][]) {
    const body = events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }

  it('streams replies, shows tools and resolves actions', async () => {
    const server = new FakeServer();
    const final = {
      id: 'm2', role: 'assistant', text: 'Hello there', toolCalls: [{ name: 'list_accounts', input: {}, isError: false }],
      pendingAction: { id: 'act1', status: 'pending', input: { amount: 100 } }, stopReason: 'end_turn',
    };
    let decided = '';
    const { controller } = await loggedIn(server, {}, [
      (req) => {
        if (req.path.endsWith('/assistant/conversations') && req.method === 'GET') return { body: [{ id: 'cv0', createdAt: '2026-01-01T00:00:00Z' }] };
        if (req.path.endsWith('/assistant/conversations') && req.method === 'POST') return { status: 201, body: { id: 'cv1', createdAt: '2026-01-02T00:00:00Z' } };
        if (req.path.endsWith('/assistant/conversations/cv0'))
          return { body: { id: 'cv0', messages: [{ id: 'old', role: 'user', text: 'old question', toolCalls: [], pendingAction: null, stopReason: null }] } };
        if (req.path.endsWith('/messages')) {
          expect(req.headers.Accept).toBe('text/event-stream');
          return sse([
            ['tool', { name: 'list_accounts', input: {}, isError: false }],
            ['delta', { text: 'Hello ' }],
            ['delta', { text: 'there' }],
            ['done', { message: final }],
          ]);
        }
        if (req.path.includes('/actions/act1/')) {
          decided = req.path.split('/').pop()!;
          return { body: { status: decided === 'confirm' ? 'done' : 'rejected' } };
        }
        return undefined;
      },
    ]);
    renderApp(controller);
    click('nav-assistant');
    const conv = await screen.findByTestId('assistant-conversation');
    fireEvent.click(conv);
    await waitFor(() => expect(screen.getAllByTestId('assistant-message')[0].textContent).toContain('old question'));
    click('assistant-new');
    await waitFor(() => expect(screen.getAllByTestId('assistant-conversation')).toHaveLength(2));
    expect(screen.queryAllByTestId('assistant-message')).toHaveLength(0);
    type('assistant-input', 'Hi');
    click('assistant-send');
    await waitFor(() => expect(screen.getAllByTestId('assistant-message')).toHaveLength(2));
    const msgs = screen.getAllByTestId('assistant-message');
    expect(msgs[0].textContent).toContain('Hi');
    await waitFor(() => expect(screen.getAllByTestId('assistant-message')[1].textContent).toContain('Hello there'));
    expect(tid('assistant-tool').textContent).toContain('list_accounts');
    click('assistant-confirm');
    await waitFor(() => expect(tid('assistant-action').textContent).toContain('done'));
    expect(decided).toBe('confirm');
    expect(screen.queryByTestId('assistant-pending')).toBeNull();
  });

  it('shows paywall when assistant is not available', async () => {
    const server = new FakeServer();
    const { controller } = await loggedIn(server, {}, [
      (req) => {
        if (req.path.endsWith('/assistant/conversations') && req.method === 'GET') return { body: [] };
        if (req.path.endsWith('/assistant/conversations') && req.method === 'POST') return { status: 201, body: { id: 'cv1', createdAt: '' } };
        if (req.path.endsWith('/messages')) return apiError(402, 'PLAN_REQUIRED');
        return undefined;
      },
    ]);
    renderApp(controller);
    click('nav-assistant');
    type('assistant-input', 'Hi');
    click('assistant-send');
    expect((await screen.findByTestId('paywall')).textContent).toContain('assistant');
    expect(tid('form-error').textContent).toContain('PLAN_REQUIRED');
    expect(screen.queryAllByTestId('assistant-message')).toHaveLength(0);
  });

  it('handles SSE error event and empty input', async () => {
    const server = new FakeServer();
    const { controller } = await loggedIn(server, {}, [
      (req) => {
        if (req.path.endsWith('/assistant/conversations') && req.method === 'GET') return { body: [{ id: 'cv0', createdAt: '' }] };
        if (req.path.endsWith('/assistant/conversations/cv0')) return { body: { id: 'cv0', messages: [] } };
        if (req.path.endsWith('/messages')) return sse([['error', { code: 'ASSISTANT_UNAVAILABLE' }]]);
        return undefined;
      },
    ]);
    renderApp(controller);
    click('nav-assistant');
    fireEvent.click(await screen.findByTestId('assistant-conversation'));
    click('assistant-send');
    expect((await screen.findByTestId('form-error')).textContent).toContain('VALIDATION');
    type('assistant-input', 'Hi');
    click('assistant-send');
    await waitFor(() => expect(tid('form-error').textContent).toContain('ASSISTANT_UNAVAILABLE'));
  });
});
