import { describe, expect, it, vi } from 'vitest';
import { waitFor, within } from '@testing-library/react';
import { installFakeServer } from '../test/fakeServer';
import { click, flush, renderShell, selectLabel, tid, tids, type } from '../test/helpers';
import { currentMonth, todayLocal } from '../core/dates';

describe('W1 screens', () => {
  it('accounts: add offline, balance, edit, delete', async () => {
    const srv = installFakeServer();
    srv.online = false;
    renderShell();
    await flush();
    type('account-name', 'Cash');
    type('account-opening', '-12.345');
    click('account-add');
    expect(tid('form-error').textContent).toContain('VALIDATION');
    type('account-opening', '-12.5');
    click('account-add');
    expect(tids('form-error')).toHaveLength(0);
    expect(tids('account-row')).toHaveLength(1);
    expect(tid('account-balance').textContent).toBe('-12.50');
    expect(tid('sync-pending').textContent).toBe('1');
    type('account-name', 'cash');
    click('account-add');
    expect(tid('form-error').textContent).toContain('DUPLICATE_NAME');
    click('account-edit');
    type('account-edit-opening', '100');
    click('account-edit-save');
    expect(tid('account-balance').textContent).toBe('100.00');
    await waitFor(() => expect(tid('sync-status').textContent).toBe('offline'));
    srv.online = true;
    click('sync-now');
    await waitFor(() => expect(tid('sync-pending').textContent).toBe('0'));
    expect(tid('sync-status').textContent).toBe('online');
    click('account-delete');
    expect(tids('account-row')).toHaveLength(0);
  });

  it('categories and transactions with splits, transfer, edit, delete', async () => {
    installFakeServer();
    renderShell();
    await flush();
    type('account-name', 'Cash');
    click('account-add');
    type('account-name', 'Bank');
    type('account-opening', '50');
    click('account-add');
    click('nav-categories');
    type('category-name', 'Food');
    click('category-add');
    type('category-name', 'Fun');
    click('category-add');
    type('category-name', 'Salary');
    selectLabel('category-kind', 'income');
    click('category-add');
    expect(tids('category-row').map((r) => r.textContent)).toEqual(['Food', 'Fun', 'Salary']);
    click('category-edit', 1);
    type('category-edit-name', 'Games');
    click('category-edit-save');
    expect(tids('category-row')[1].textContent).toBe('Games');

    click('nav-transactions');
    expect((tid('tx-date') as HTMLInputElement).value).toBe(todayLocal());
    type('tx-amount', '15');
    type('tx-payee', 'Shop');
    click('tx-save');
    expect(tids('tx-row')).toHaveLength(1);
    expect(tid('tx-row').textContent).toContain('-15.00');
    expect(tid('tx-row').textContent).toContain('Shop');

    // two splits
    type('tx-amount', '30');
    click('tx-split-add');
    type('tx-split-amount', '10', 0);
    selectLabel('tx-split-category', 'Games', 1);
    type('tx-split-amount', '25', 1);
    click('tx-save');
    expect(tid('form-error').textContent).toContain('VALIDATION');
    type('tx-split-amount', '20', 1);
    type('tx-date', '2030-01-01');
    click('tx-save');
    expect(tids('form-error')).toHaveLength(0);
    expect(tids('tx-row')[0].textContent).toContain('-30.00');

    // income
    click('tx-type-income');
    selectLabel('tx-account', 'Bank');
    type('tx-amount', '100');
    type('tx-date', '2030-01-02');
    click('tx-save');
    expect(tids('tx-row')[0].textContent).toContain('100.00');

    // transfer
    click('tx-type-transfer');
    selectLabel('tx-account', 'Cash');
    type('tx-amount', '5');
    click('tx-save');

    click('nav-accounts');
    const balances = tids('account-balance').map((b) => b.textContent);
    expect(balances).toEqual(['-50.00', '155.00']);

    click('nav-transactions');
    // edit the first expense (oldest)
    const rows = tids('tx-row');
    const shopRow = rows.find((r) => r.textContent?.includes('Shop'))!;
    within(shopRow).getByTestId('tx-edit').click();
    await flush();
    expect((tid('tx-amount') as HTMLInputElement).value).toBe('15.00');
    type('tx-amount', '16');
    type('tx-split-amount', '');
    click('tx-save');
    await flush();
    expect(tids('tx-row').find((r) => r.textContent?.includes('Shop'))!.textContent).toContain('-16.00');
    within(tids('tx-row').find((r) => r.textContent?.includes('Shop'))!).getByTestId('tx-delete').click();
    await flush();
    expect(tids('tx-row').some((r) => r.textContent?.includes('Shop'))).toBe(false);
    await waitFor(() => expect(tid('sync-pending').textContent).toBe('0'));
  });

  it('budgets show spent, remaining, status', async () => {
    installFakeServer();
    renderShell();
    await flush();
    type('account-name', 'Cash');
    click('account-add');
    click('nav-categories');
    type('category-name', 'Food');
    click('category-add');
    click('nav-transactions');
    type('tx-amount', '40');
    click('tx-save');
    click('nav-budgets');
    expect((tid('budget-month') as HTMLInputElement).value).toBe(currentMonth());
    type('budget-limit', 'x');
    click('budget-save');
    expect(tid('form-error')).toBeTruthy();
    type('budget-limit', '30');
    click('budget-save');
    expect(tid('budget-spent').textContent).toBe('40.00');
    expect(tid('budget-remaining').textContent).toBe('-10.00');
    expect(tid('budget-status').textContent).toBe('OVER');
    type('budget-limit', '50');
    (tid('budget-rollover') as HTMLInputElement).click();
    click('budget-save');
    expect(tid('budget-status').textContent).toBe('OK');
    click('budget-delete');
    expect(tids('budget-row')).toHaveLength(0);
  });

  it('viewer sees no mutation forms', async () => {
    const srv = installFakeServer();
    srv.role = 'viewer';
    renderShell('viewer');
    await flush();
    expect(tids('account-add')).toHaveLength(0);
    click('nav-categories');
    expect(tids('category-add')).toHaveLength(0);
    click('nav-transactions');
    expect(tids('tx-save')).toHaveLength(0);
    click('nav-budgets');
    expect(tids('budget-save')).toHaveLength(0);
  });

  it('reports and import', async () => {
    const srv = installFakeServer();
    srv.on('GET', /\/reports\/cashflow$/, () => ({
      body: { baseCurrency: 'USD', months: [{ month: '2026-01', income: 1000, expense: 250, net: 750 }] },
    }));
    srv.on('POST', /\/import$/, () => ({ body: { imported: 2, duplicates: 1, errors: [{ line: 3, message: 'bad' }] } }));
    renderShell();
    await flush();
    click('nav-reports');
    type('report-from', '2026-1');
    click('report-show');
    expect(tid('form-error')).toBeTruthy();
    type('report-from', '2026-01');
    type('report-to', '2026-01');
    click('report-show');
    await waitFor(() => expect(tids('cashflow-row')).toHaveLength(1));
    expect(tid('cashflow-net').textContent).toBe('7.50');
    srv.online = false;
    click('report-show');
    await waitFor(() => expect(tid('form-error').textContent).toContain('NETWORK_ERROR'));
    srv.online = true;
    click('nav-import');
    type('import-csv', 'date,amount,payee,note\n');
    click('import-run');
    await waitFor(() => expect(tid('import-result').textContent).toBe('imported 2, duplicates 1, errors 1'));
  });

  it('import plan limit shows paywall', async () => {
    const srv = installFakeServer();
    srv.on('POST', /\/import$/, () => ({ status: 402, body: { error: { code: 'PLAN_LIMIT', limit: 'importRows', max: 500 } } }));
    renderShell();
    await flush();
    click('nav-import');
    click('import-run');
    await waitFor(() => expect(tid('paywall').textContent).toContain('importRows'));
    expect(tid('form-error').textContent).toContain('PLAN_LIMIT');
    click('paywall-dismiss');
    expect(tids('paywall')).toHaveLength(0);
  });

  it('billing usage, upgrade and cancel', async () => {
    const srv = installFakeServer();
    const info = {
      plan: 'free',
      status: 'none',
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      subscriptionId: null,
      usage: { members: 1, accounts: 2, recurring: 0, assistantMessages: 0 },
      limits: { members: 2, accounts: 5, recurring: 2, assistantMessages: 0, importRows: 500 },
    };
    srv.on('GET', /\/billing$/, () => ({ body: info }));
    let checkout: unknown = null;
    srv.on('POST', /\/billing\/checkout$/, ({ body }) => {
      checkout = body;
      return { body: { url: 'http://pay/x' } };
    });
    srv.on('POST', /\/billing\/cancel$/, () => ({ body: { ...info, plan: 'plus', status: 'active', cancelAtPeriodEnd: true, limits: { ...info.limits, accounts: null } } }));
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign, origin: 'http://app' });
    renderShell();
    await flush();
    click('nav-billing');
    await waitFor(() => expect(tid('billing-plan').textContent).toBe('free'));
    expect(tid('billing-usage').textContent).toContain('accounts 2/5');
    expect(tid('billing-usage').textContent).toContain('assistant 0/0');
    click('billing-upgrade-plus');
    await waitFor(() => expect(assign).toHaveBeenCalledWith('http://pay/x'));
    expect(checkout).toEqual({ plan: 'plus', successUrl: 'http://app/?billing=return', cancelUrl: 'http://app/?billing=return' });
    click('billing-cancel');
    await waitFor(() => expect(tid('billing-usage').textContent).toContain('accounts 2/∞'));
  });
});
