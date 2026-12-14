import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { App } from './App';
import { FakeServer, installFetch } from './test/fake';
import { fmt, parseMoney } from './lib';

let server: FakeServer;
beforeEach(() => {
  localStorage.clear();
  server = new FakeServer();
  installFetch(server);
  (globalThis as any).WebSocket = undefined;
});
afterEach(() => cleanup());

const id = (x: string) => screen.getByTestId(x);
const all = (x: string) => screen.queryAllByTestId(x);
const type = (x: string, v: string, i = 0) => fireEvent.change(all(x)[i], { target: { value: v } });
const click = (x: string, i = 0) => fireEvent.click(all(x)[i]);

async function login() {
  render(<App />);
  type('auth-email', 'a@b.c');
  type('auth-password', 'password1');
  click('auth-register');
  await waitFor(() => expect(all('household-row')).toHaveLength(1));
  click('household-row');
  await waitFor(() => expect(id('sync-status').textContent).toBe('online'));
}

describe('lib', () => {
  it('formats and parses money', () => {
    expect(fmt(-123450)).toBe('-1234.50');
    expect(fmt(5)).toBe('0.05');
    expect(parseMoney('12.5')).toBe(1250);
    expect(parseMoney('-3', true)).toBe(-300);
    expect(parseMoney('1.234')).toBeNull();
  });
});

describe('app', () => {
  it('logs in, creates accounts online and offline, syncs', async () => {
    await login();
    type('account-name', 'Cash');
    type('account-opening', '10.50');
    click('account-add');
    await waitFor(() => expect(all('account-row')).toHaveLength(1));
    expect(id('account-balance').textContent).toBe('10.50');
    await waitFor(() => expect(id('sync-pending').textContent).toBe('0'));
    server.online = false;
    type('account-name', 'Card');
    click('account-add');
    await waitFor(() => expect(id('sync-status').textContent).toBe('offline'));
    expect(id('sync-pending').textContent).toBe('1');
    expect(all('account-row')).toHaveLength(2);
    server.online = true;
    click('sync-now');
    await waitFor(() => expect(id('sync-pending').textContent).toBe('0'));
    expect(id('sync-status').textContent).toBe('online');
    server.serverChange('account', { id: 'srv-acc', name: 'Other', currency: 'USD', openingBalance: 0, balance: 0 });
    click('sync-now');
    await waitFor(() => expect(all('account-row')).toHaveLength(3));
    click('account-delete', 2);
    await waitFor(() => expect(all('account-row')).toHaveLength(2));
    // persisted queue/state survives a remount
    cleanup();
    render(<App />);
    await waitFor(() => expect(all('account-row')).toHaveLength(2));
    click('nav-households');
    await waitFor(() => expect(all('household-row')).toHaveLength(1));
    type('household-name', 'Second');
    click('household-create');
    await waitFor(() => expect(screen.getByText('Second')).toBeTruthy());
    click('nav-households');
    click('auth-logout');
    expect(all('auth-login')).toHaveLength(1);
  });

  it('categories, transactions, budgets, conflicts and paywall', async () => {
    await login();
    type('account-name', 'Cash');
    click('account-add');
    click('nav-categories');
    type('category-name', 'Food');
    click('category-add');
    type('category-name', 'Salary');
    type('category-kind', 'income');
    click('category-add');
    await waitFor(() => expect(all('category-row')).toHaveLength(2));
    click('nav-transactions');
    type('tx-amount', '12.50');
    type('tx-payee', 'Shop');
    click('tx-save');
    await waitFor(() => expect(all('tx-row')).toHaveLength(1));
    click('tx-edit');
    type('tx-note', 'edited');
    type('tx-split-amount', '12.50');
    click('tx-save');
    await waitFor(() => expect(all('tx-row')[0].textContent).toContain('edited'));
    click('tx-type-income');
    type('tx-amount', '100');
    click('tx-split-add');
    type('tx-split-amount', '60', 0);
    type('tx-split-amount', '40', 1);
    click('tx-save');
    await waitFor(() => expect(id('form-error').textContent).toContain('VALIDATION'));
    click('tx-type-transfer');
    type('tx-amount', '1');
    click('tx-save');
    await waitFor(() => expect(id('form-error').textContent).toContain('destination'));
    click('tx-type-expense');
    type('tx-amount', 'abc');
    click('tx-save');
    click('tx-delete');
    await waitFor(() => expect(all('tx-row')).toHaveLength(0));
    click('nav-budgets');
    type('budget-limit', '100');
    fireEvent.click(id('budget-rollover'));
    click('budget-save');
    await waitFor(() => expect(all('budget-row')).toHaveLength(1));
    expect(id('budget-status').textContent).toBe('OK');
    server.rejectNext = 'account';
    click('nav-accounts');
    type('account-name', 'Seventh');
    click('account-add');
    await waitFor(() => expect(all('sync-conflict')).toHaveLength(1));
    expect(id('paywall').textContent).toContain('accounts');
    click('sync-conflict-dismiss');
    expect(all('sync-conflict')).toHaveLength(0);
  });

  it('online screens: reports, import, assistant, billing', async () => {
    await login();
    click('nav-reports');
    click('report-show');
    await waitFor(() => expect(all('cashflow-row')).toHaveLength(1));
    expect(id('cashflow-net').textContent).toBe('7.50');
    click('nav-import');
    type('import-csv', 'date,amount,payee,note\n');
    click('import-run');
    await waitFor(() => expect(id('import-result').textContent).toBe('imported 2, duplicates 1, errors 1'));
    click('nav-assistant');
    await waitFor(() => expect(all('assistant-conversation')).toHaveLength(1));
    click('assistant-new');
    await waitFor(() => expect(all('assistant-message').length).toBeGreaterThan(0));
    expect(all('assistant-tool')).toHaveLength(1);
    type('assistant-input', 'hello');
    click('assistant-send');
    await waitFor(() => expect(server.calls.some((c) => c.path.endsWith('/messages'))).toBe(true));
    click('assistant-confirm');
    await waitFor(() => expect(server.calls.some((c) => c.path.endsWith('/confirm'))).toBe(true));
    server.overrides['POST /assistant/conversations'] = () => ({ status: 402, body: { error: { code: 'PLAN_REQUIRED', message: 'paid plan' } } });
    click('assistant-new');
    await waitFor(() => expect(id('paywall').textContent).toContain('assistant'));
    click('nav-billing');
    await waitFor(() => expect(id('billing-plan').textContent).toBe('free'));
    expect(id('billing-usage').textContent).toContain('accounts 1/5');
    click('billing-cancel');
    server.online = false;
    click('nav-reports');
    click('report-show');
    await waitFor(() => expect(id('form-error').textContent).toContain('offline'));
  });

  it('family office screens', async () => {
    await login();
    const go = async (nav: string, ...buttons: string[]) => {
      click(`nav-${nav}`);
      for (const b of buttons) {
        await act(async () => {
          click(b);
        });
      }
    };
    await go('entities', 'entity-add', 'own-add', 'structure-show');
    await waitFor(() => expect(all('structure-row')).toHaveLength(1));
    click('entity-row');
    await waitFor(() => expect(id('entity-networth').textContent).toBe('123.45'));
    await go('assets', 'asset-add');
    await waitFor(() => expect(all('asset-row')).toHaveLength(1));
    click('asset-row');
    await waitFor(() => expect(id('fund-metrics').textContent).toContain('TVPI 1.1000'));
    type('valuation-value', '10');
    type('fundflow-amount', '5');
    await go('assets');
    await go('performance', 'perf-show');
    await waitFor(() => expect(id('perf-twr').textContent).toBe('0.010000'));
    await go('payables', 'vendor-add');
    await waitFor(() => expect(all('bill-row')).toHaveLength(3));
    type('bill-amount', '5');
    for (const b of ['bill-add', 'bill-submit', 'bill-approve', 'bill-reject', 'bill-pay', 'bill-cancel', 'policy-add-rule', 'policy-save']) await act(async () => click(b));
    fireEvent.click(id('bill-filter-overdue'));
    await go('forecast', 'fc-show');
    await waitFor(() => expect(id('fc-first-negative').textContent).toBe('2026-01-02'));
    await go('tax', 'tax-calc');
    await waitFor(() => expect(id('tax-result').textContent).toBe('130.00'));
    await go('tax', 'tax-tab-ir', 'tax-calc');
    await waitFor(() => expect(id('tax-result').textContent).toBe('2104'));
    await go('tax', 'tax-tab-ifi', 'tax-ifi-asset-add', 'tax-calc');
    await waitFor(() => expect(id('tax-basis').textContent).toContain('CGI art. 964'));
    await go('accounting', 'acc-books-save', 'je-line-add', 'tb-show', 'is-show', 'vat-show', 'cons-show', 'close-year-run');
    await waitFor(() => expect(id('cons-minority').textContent).toBe('0.20'));
    expect(id('vat-net').textContent).toBe('0.15');
    await act(async () => click('je-reverse'));
    await go('documents', 'doc-upload');
    await waitFor(() => expect(id('form-error').textContent).toContain('choose a file'));
    await act(async () => click('doc-hold'));
    await act(async () => click('doc-delete'));
    await go('calendar', 'event-add', 'cal-show');
    await waitFor(() => expect(all('cal-item')).toHaveLength(2));
    await act(async () => click('cal-complete'));
    await go('legal', 'legal-ask', 'lawyer-slots-show');
    await waitFor(() => expect(all('lawyer-slot')).toHaveLength(1));
    expect(id('lawyer-slot').textContent).toBe('09:00');
    await act(async () => click('booking-create'));
    await act(async () => click('booking-cancel'));
    expect(all('legal-citation')[0].textContent).toContain('ru.gk.1111');
  });
});
