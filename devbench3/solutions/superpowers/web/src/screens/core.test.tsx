import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedIn, renderApp } from '../test/helpers';
import { sseResponse } from '../test/fakeServer';
import * as billing from './Billing';
import { todayStr } from '../money';

const tid = (id: string) => screen.getByTestId(id);

function seed(server: ReturnType<typeof loggedIn>['server']) {
  server.put('account', { id: 'a1', name: 'Cash', currency: 'USD', openingBalance: 10000 });
  server.put('account', { id: 'a2', name: 'Bank', currency: 'USD', openingBalance: 0 });
  server.put('account', { id: 'a3', name: 'Euro', currency: 'EUR', openingBalance: 0 });
  server.put('category', { id: 'c1', name: 'Food', kind: 'expense' });
  server.put('category', { id: 'c2', name: 'Fun', kind: 'expense' });
  server.put('category', { id: 'c3', name: 'Salary', kind: 'income' });
}

describe('transactions', () => {
  it('creates expense with default split, splits, transfer, edits and deletes', async () => {
    const { server } = loggedIn({ screen: 'transactions' });
    seed(server);
    const user = userEvent.setup();
    renderApp();
    await waitFor(() => expect(within(tid('tx-account')).getAllByRole('option')).toHaveLength(3));
    expect(tid('tx-date')).toHaveValue(todayStr());
    await user.clear(tid('tx-date'));
    await user.type(tid('tx-date'), '2026-03-05');
    await user.type(tid('tx-amount'), '12.5');
    await user.type(tid('tx-payee'), 'Shop');
    await user.click(tid('tx-save'));
    await waitFor(() => expect(screen.getAllByTestId('tx-row')).toHaveLength(1));
    expect(tid('tx-row')).toHaveTextContent('12.50');
    expect(tid('tx-row')).toHaveTextContent('Shop');

    // two splits
    await user.clear(tid('tx-date'));
    await user.type(tid('tx-date'), '2026-03-05');
    await user.type(tid('tx-amount'), '10');
    await user.click(tid('tx-split-add'));
    const cats = screen.getAllByTestId('tx-split-category');
    await user.selectOptions(cats[1], 'Fun');
    const amts = screen.getAllByTestId('tx-split-amount');
    await user.type(amts[0], '4');
    await user.type(amts[1], '5');
    await user.click(tid('tx-save'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('VALIDATION');
    await user.clear(screen.getAllByTestId('tx-split-amount')[1]);
    await user.type(screen.getAllByTestId('tx-split-amount')[1], '6');
    await user.type(tid('tx-note'), 'second');
    await user.click(tid('tx-save'));
    await waitFor(() => expect(screen.getAllByTestId('tx-row')).toHaveLength(2));
    expect(screen.getAllByTestId('tx-row')[0]).toHaveTextContent('second');
    expect(screen.queryByTestId('form-error')).toBeNull();

    // transfer
    await user.click(tid('tx-type-transfer'));
    await user.type(tid('tx-amount'), '1');
    await user.selectOptions(tid('tx-to-account'), 'Bank');
    await user.click(tid('tx-save'));
    await waitFor(() => expect(screen.getAllByTestId('tx-row')).toHaveLength(3));
    await waitFor(() => expect(tid('sync-pending')).toHaveTextContent('0'));
    const transfer = Object.values(server.ents.transaction).find((t) => t.type === 'transfer')!;
    expect(transfer).toMatchObject({ toAccountId: 'a2', toAmount: 100, amount: 100 });
    // different currency requires toAmount
    await user.type(tid('tx-amount'), '1');
    await user.selectOptions(tid('tx-to-account'), 'Euro');
    await user.click(tid('tx-save'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('toAmount');

    // edit first (the transfer is newest; edit the expense with payee Shop)
    const shopRow = screen.getAllByTestId('tx-row').find((r) => r.textContent?.includes('Shop'))!;
    await user.click(within(shopRow).getByTestId('tx-edit'));
    expect(tid('tx-amount')).toHaveValue('12.50');
    await user.clear(tid('tx-amount'));
    await user.type(tid('tx-amount'), '20');
    await user.clear(tid('tx-split-amount'));
    await user.click(tid('tx-save'));
    await waitFor(() => expect(screen.getAllByTestId('tx-row').some((r) => r.textContent?.includes('20.00'))).toBe(true));
    await waitFor(() => expect(tid('sync-pending')).toHaveTextContent('0'));
    const shop = Object.values(server.ents.transaction).find((t) => t.payee === 'Shop')!;
    expect(shop).toMatchObject({ amount: 2000, version: 2, splits: [{ categoryId: 'c1', amount: 2000 }] });
    const upd = server.calls.filter((c) => c.path.endsWith('/sync')).flatMap((c) => c.body.ops).find((o: any) => o.action === 'update');
    expect(Object.keys(upd.data).sort()).toEqual(['amount', 'splits']);

    await user.click(within(screen.getAllByTestId('tx-row')[0]).getByTestId('tx-delete'));
    await waitFor(() => expect(screen.getAllByTestId('tx-row')).toHaveLength(2));

    // balance on accounts
    await user.click(tid('nav-accounts'));
    const cash = screen.getAllByTestId('account-row').find((r) => r.textContent?.includes('Cash'))!;
    expect(within(cash).getByTestId('account-balance')).toHaveTextContent('70.00');
  });
});

describe('budgets', () => {
  it('saves budgets and computes spent/remaining locally', async () => {
    const { server } = loggedIn({ screen: 'budgets' });
    seed(server);
    const month = new Date().toISOString().slice(0, 7);
    server.put('transaction', {
      id: 't1', type: 'expense', date: `${month}-01`, accountId: 'a1', amount: 3000, splits: [{ categoryId: 'c1', amount: 3000 }],
      toAccountId: null, toAmount: null, payee: '', note: '',
    });
    const user = userEvent.setup();
    renderApp();
    await waitFor(() => expect(within(tid('budget-category')).getAllByRole('option')).toHaveLength(2));
    await user.clear(tid('budget-month'));
    await user.type(tid('budget-month'), month);
    await user.type(tid('budget-limit'), '20');
    await user.click(tid('budget-rollover'));
    await user.click(tid('budget-save'));
    const row = await screen.findByTestId('budget-row');
    expect(within(row).getByTestId('budget-spent')).toHaveTextContent('30.00');
    expect(within(row).getByTestId('budget-remaining')).toHaveTextContent('-10.00');
    expect(within(row).getByTestId('budget-status')).toHaveTextContent('OVER');
    await user.clear(tid('budget-limit'));
    await user.type(tid('budget-limit'), '50');
    await user.click(tid('budget-save'));
    await waitFor(() => expect(tid('budget-status')).toHaveTextContent('OK'));
    await waitFor(() => expect(tid('sync-pending')).toHaveTextContent('0'));
    expect(server.ents.budget[`${month}:c1`]).toMatchObject({ limit: 5000, rollover: true, month, categoryId: 'c1' });
    await user.clear(tid('budget-limit'));
    await user.click(tid('budget-save'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('VALIDATION');
  });
});

describe('reports and import', () => {
  it('shows cashflow and errors offline', async () => {
    const { server } = loggedIn({ screen: 'reports' });
    server.on('GET', /reports\/cashflow$/, () => ({
      body: { baseCurrency: 'USD', months: [{ month: '2026-01', income: 1000, expense: 250, net: 750 }, { month: '2026-02', income: 0, expense: 0, net: 0 }] },
    }));
    const user = userEvent.setup();
    renderApp();
    await user.clear(tid('report-from'));
    await user.type(tid('report-from'), '2026-01');
    await user.clear(tid('report-to'));
    await user.type(tid('report-to'), '2026-02');
    await user.click(tid('report-show'));
    const rows = await screen.findAllByTestId('cashflow-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByTestId('cashflow-net')).toHaveTextContent('7.50');
    expect(server.calls.some((c) => c.path.includes('from=2026-01&to=2026-02'))).toBe(true);
    server.online = false;
    await user.click(tid('report-show'));
    expect(await screen.findByTestId('form-error')).toBeInTheDocument();
  });

  it('imports csv and shows paywall on PLAN_LIMIT', async () => {
    const { server } = loggedIn({ screen: 'import' });
    seed(server);
    let n = 0;
    server.on('POST', /\/import$/, (req) => {
      n++;
      if (n === 2) return server.error(402, 'PLAN_LIMIT', { limit: 'importRows', max: 500 });
      expect(req.body).toMatchObject({ incomeCategoryId: 'c3', expenseCategoryId: 'c1' });
      return { body: { imported: 2, duplicates: 1, errors: [{ line: 3, message: 'bad' }] } };
    });
    const user = userEvent.setup();
    renderApp();
    await waitFor(() => expect(within(tid('import-account')).getAllByRole('option')).toHaveLength(3));
    await user.type(tid('import-csv'), 'date,amount,payee,note');
    await user.click(tid('import-run'));
    expect(await screen.findByTestId('import-result')).toHaveTextContent('imported 2, duplicates 1, errors 1');
    await user.click(tid('import-run'));
    expect(await screen.findByTestId('paywall')).toHaveTextContent('importRows');
    expect(tid('form-error')).toHaveTextContent('PLAN_LIMIT');
  });
});

describe('assistant', () => {
  it('streams a reply with tool calls and confirms an action', async () => {
    const { server } = loggedIn({ screen: 'assistant' });
    server.on('GET', /assistant\/conversations$/, () => ({ body: [{ id: 'cv0', createdAt: '2026-01-01T00:00:00Z' }] }));
    server.on('GET', /assistant\/conversations\/cv0$/, () => ({
      body: { id: 'cv0', messages: [{ id: 'm0', role: 'user', text: 'old question', toolCalls: [], pendingAction: null }] },
    }));
    server.on('POST', /assistant\/conversations$/, () => ({ status: 201, body: { id: 'cv1', createdAt: '2026-01-02T00:00:00Z' } }));
    server.on('POST', /messages$/, (req) => {
      expect(req.headers.Accept).toBe('text/event-stream');
      return sseResponse([
        { event: 'tool', data: { name: 'list_accounts', input: {}, isError: false } },
        { event: 'delta', data: { text: 'Creating ' } },
        { event: 'delta', data: { text: 'it' } },
        {
          event: 'done',
          data: {
            message: {
              id: 'm2', role: 'assistant', text: 'Creating it', toolCalls: [{ name: 'list_accounts', input: {}, isError: false }, { name: 'create_transaction', input: {}, isError: false }],
              pendingAction: { id: 'act1', status: 'pending', input: { amount: 100 } }, stopReason: 'end_turn',
            },
          },
        },
      ]);
    });
    server.on('POST', /actions\/act1\/confirm$/, () => ({ body: { status: 'done', result: {} } }));
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByTestId('assistant-conversation'));
    expect(await screen.findByTestId('assistant-message')).toHaveTextContent('old question');
    await user.click(tid('assistant-new'));
    await waitFor(() => expect(screen.queryAllByTestId('assistant-message')).toHaveLength(0));
    await user.type(tid('assistant-input'), 'add expense');
    await user.click(tid('assistant-send'));
    await waitFor(() => expect(screen.getAllByTestId('assistant-message')).toHaveLength(2));
    const msgs = screen.getAllByTestId('assistant-message');
    expect(msgs[0]).toHaveTextContent('add expense');
    expect(msgs[1]).toHaveTextContent('Creating it');
    expect(within(msgs[1]).getAllByTestId('assistant-tool')[1]).toHaveTextContent('create_transaction');
    expect(screen.queryByTestId('assistant-pending')).toBeNull();
    await user.click(tid('assistant-confirm'));
    await waitFor(() => expect(tid('assistant-action')).toHaveTextContent('done'));
  });

  it('shows paywall for PLAN_REQUIRED and SSE errors', async () => {
    const { server } = loggedIn({ screen: 'assistant' });
    server.on('GET', /assistant\/conversations$/, () => ({ body: [] }));
    server.on('POST', /assistant\/conversations$/, () => ({ status: 201, body: { id: 'cv1' } }));
    let n = 0;
    server.on('POST', /messages$/, () => {
      n++;
      if (n === 1) return server.error(402, 'PLAN_REQUIRED');
      return sseResponse([{ event: 'error', data: { code: 'ASSISTANT_UNAVAILABLE' } }]);
    });
    server.on('POST', /reject$/, () => ({ body: { status: 'rejected' } }));
    const user = userEvent.setup();
    renderApp();
    await user.type(await screen.findByTestId('assistant-input'), 'hi');
    await user.click(tid('assistant-send'));
    expect(await screen.findByTestId('paywall')).toHaveTextContent('assistant');
    expect(tid('form-error')).toHaveTextContent('PLAN_REQUIRED');
    await user.type(tid('assistant-input'), 'hi');
    await user.click(tid('assistant-send'));
    await waitFor(() => expect(tid('form-error')).toHaveTextContent('ASSISTANT_UNAVAILABLE'));
    expect(screen.queryAllByTestId('assistant-message')).toHaveLength(0);
  });
});

describe('billing', () => {
  it('shows plan and usage, redirects to checkout url', async () => {
    const { server } = loggedIn({ screen: 'billing' });
    const nav = vi.spyOn(billing.browserNav, 'to').mockImplementation(() => undefined);
    let checkoutBody: any = null;
    server.on('POST', /billing\/checkout$/, (req) => {
      checkoutBody = req.body;
      return { body: { url: 'http://paybill/checkout/1' } };
    });
    server.on('POST', /billing\/cancel$/, () => server.error(404, 'NOT_FOUND'));
    const user = userEvent.setup();
    renderApp();
    expect(await screen.findByTestId('billing-plan')).toHaveTextContent('free');
    expect(tid('billing-status')).toHaveTextContent('none');
    expect(tid('billing-usage')).toHaveTextContent('accounts 0/5');
    expect(tid('billing-usage')).toHaveTextContent('assistant 0/0');
    await user.click(tid('billing-upgrade-plus'));
    await waitFor(() => expect(checkoutBody).not.toBeNull());
    expect(checkoutBody.plan).toBe('plus');
    expect(checkoutBody.successUrl).toContain('screen=billing&hid=h1');
    await waitFor(() => expect(nav).toHaveBeenCalledWith('http://paybill/checkout/1'));
    await user.click(tid('billing-cancel'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('NOT_FOUND');
  });

  it('restores billing screen after redirect and refreshes', async () => {
    const { server } = loggedIn({ screen: 'accounts' });
    window.history.replaceState(null, '', '/?screen=billing&hid=h1&checkout=success');
    renderApp();
    expect(await screen.findByTestId('billing-plan')).toBeInTheDocument();
    expect(server.calls.some((c) => c.path.includes('/billing?refresh=true'))).toBe(true);
    expect(window.location.search).toBe('');
  });
});
