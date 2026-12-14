// Скрытые UI-тесты web-клиента (UI.md, WEB.md). Сервер — сборка кандидата (API_URL), клиент — его preview (APP_URL).
import { test, expect, tid, api, seed, login, openHousehold, nav, addAccount, addCategory, saveTx, fillTx, row, goOffline, goOnline, syncNow, waitSynced, uniq } from './helpers';

const txs = async (s: any) => (await s.c('GET', '/transactions')).body as any[];

test('W01 register through UI, create household', async ({ page }) => {
  const email = `${uniq()}@w.dev`;
  await page.goto('/');
  await tid(page, 'server-url').fill(process.env.API_URL || 'http://127.0.0.1:8080');
  await tid(page, 'auth-email').fill(email); await tid(page, 'auth-password').fill('password123');
  await tid(page, 'auth-register').click();
  await tid(page, 'household-name').fill('Family'); await tid(page, 'household-currency').fill('EUR');
  await tid(page, 'household-create').click();
  await expect(tid(page, 'nav-accounts')).toBeVisible();
  await expect(tid(page, 'sync-status')).toHaveText('online');
  await expect(tid(page, 'account-currency')).toHaveValue('EUR');
  const l = await api(null, 'POST', '/api/auth/login', { email, password: 'password123' });
  const me = await api(l.body.token, 'GET', '/api/me');
  expect(me.body.households.map((h: any) => [h.name, h.baseCurrency])).toEqual([['Family', 'EUR']]);
});

test('W02 wrong password shows form-error', async ({ page }) => {
  const s = await seed();
  await login(page, s.email, 'wrong-password');
  await expect(tid(page, 'form-error')).not.toBeEmpty();
  await expect(tid(page, 'household-row')).toHaveCount(0);
});

test('W03 existing data from server is shown', async ({ page }) => {
  const s = await seed();
  const a = (await s.c('POST', '/accounts', { name: 'Savings', currency: 'USD', openingBalance: 123450 })).body;
  const f = (await s.c('POST', '/categories', { name: 'Food', kind: 'expense' })).body;
  await s.c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 450, date: '2026-01-10', payee: 'Bakery', splits: [{ categoryId: f.id, amount: 450 }] });
  await login(page, s.email); await openHousehold(page, s.h.name);
  await expect(row(page, 'account-row', 'Savings').getByTestId('account-balance')).toHaveText('1230.00');
  await nav(page, 'transactions');
  await expect(row(page, 'tx-row', 'Bakery')).toContainText('4.50');
});

test('W04 account, category, expense end-to-end', async ({ page, s }) => {
  await addAccount(page, 'Cash', '100');
  await addCategory(page, 'Food');
  await saveTx(page, { account: 'Cash', amount: '12.5', payee: 'Shop', note: 'milk', splits: [['Food', '']], date: '2026-02-03' });
  await expect(row(page, 'tx-row', 'Shop')).toContainText('12.50');
  await nav(page, 'accounts');
  await expect(row(page, 'account-row', 'Cash').getByTestId('account-balance')).toHaveText('87.50');
  await waitSynced(page);
  const t = await txs(s);
  expect(t.map(x => [x.type, x.amount, x.date, x.payee, x.note, x.splits.length])).toEqual([['expense', 1250, '2026-02-03', 'Shop', 'milk', 1]]);
});

test('W05 split transaction with two categories', async ({ page, s }) => {
  await addAccount(page, 'Card');
  await addCategory(page, 'Food'); await addCategory(page, 'Home');
  await saveTx(page, { account: 'Card', amount: '30', payee: 'Mart', splits: [['Food', '20'], ['Home', '10']], date: '2026-02-04' });
  await waitSynced(page);
  const t = await txs(s);
  const cats = (await s.c('GET', '/categories')).body as any[];
  const name = (id: string) => cats.find(c => c.id === id)?.name;
  expect(t[0].amount).toBe(3000);
  expect(t[0].splits.map((x: any) => [name(x.categoryId), x.amount])).toEqual([['Food', 2000], ['Home', 1000]]);
});

test('W06 split sum mismatch shows error and saves nothing', async ({ page, s }) => {
  await addAccount(page, 'Card'); await addCategory(page, 'Food'); await addCategory(page, 'Home');
  await saveTx(page, { account: 'Card', amount: '30', payee: 'Bad', splits: [['Food', '20'], ['Home', '5']] });
  await expect(tid(page, 'form-error')).not.toBeEmpty();
  await expect(tid(page, 'tx-row')).toHaveCount(0);
  await waitSynced(page);
  expect(await txs(s)).toEqual([]);
});

test('W07 cross-currency transfer', async ({ page, s }) => {
  await addAccount(page, 'Dollars', '100');
  await addAccount(page, 'Euros', '', 'EUR');
  await saveTx(page, { type: 'transfer', account: 'Dollars', to: 'Euros', amount: '50', toAmount: '46', date: '2026-02-05' });
  await nav(page, 'accounts');
  await expect(row(page, 'account-row', 'Dollars').getByTestId('account-balance')).toHaveText('50.00');
  await expect(row(page, 'account-row', 'Euros').getByTestId('account-balance')).toHaveText('46.00');
  await waitSynced(page);
  expect((await txs(s)).map(x => [x.type, x.amount, x.toAmount])).toEqual([['transfer', 5000, 4600]]);
});

test('W08 edit and delete transaction', async ({ page, s }) => {
  await addAccount(page, 'Cash'); await addCategory(page, 'Food');
  await saveTx(page, { account: 'Cash', amount: '10', payee: 'Old', splits: [['Food', '']] });
  await row(page, 'tx-row', 'Old').getByTestId('tx-edit').click();
  await tid(page, 'tx-payee').fill('New'); await tid(page, 'tx-note').fill('edited');
  await tid(page, 'tx-save').click();
  await expect(row(page, 'tx-row', 'New')).toContainText('edited');
  await expect(tid(page, 'tx-row')).toHaveCount(1);
  await waitSynced(page);
  expect((await txs(s)).map(x => [x.payee, x.note, x.version])).toEqual([['New', 'edited', 2]]);
  await row(page, 'tx-row', 'New').getByTestId('tx-delete').click();
  await expect(tid(page, 'tx-row')).toHaveCount(0);
  await waitSynced(page);
  expect(await txs(s)).toEqual([]);
});

test('W09 invalid amount and duplicate account name', async ({ page, s }) => {
  await addAccount(page, 'Cash'); await addCategory(page, 'Food');
  await saveTx(page, { account: 'Cash', amount: '1.234', payee: 'X', splits: [['Food', '']] });
  await expect(tid(page, 'form-error')).not.toBeEmpty();
  await expect(tid(page, 'tx-row')).toHaveCount(0);
  await nav(page, 'accounts');
  await tid(page, 'account-name').fill(' cash '); await tid(page, 'account-add').click();
  await expect(tid(page, 'form-error')).not.toBeEmpty();
  await waitSynced(page);
  expect((await s.c('GET', '/accounts')).body.map((a: any) => a.name)).toEqual(['Cash']);
});

test('W10 budgets with rollover and OVER status', async ({ page, s }) => {
  const a = (await s.c('POST', '/accounts', { name: 'Cash', currency: 'USD' })).body;
  const f = (await s.c('POST', '/categories', { name: 'Food', kind: 'expense' })).body;
  await s.c('PUT', `/budgets/2026-01/${f.id}`, { limit: 10000, rollover: true });
  await s.c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 4000, date: '2026-01-10', splits: [{ categoryId: f.id, amount: 4000 }] });
  await s.c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 17000, date: '2026-02-10', splits: [{ categoryId: f.id, amount: 17000 }] });
  await page.reload(); await syncNow(page);
  await nav(page, 'budgets');
  await tid(page, 'budget-month').fill('2026-02');
  await tid(page, 'budget-category').selectOption({ label: 'Food' });
  await tid(page, 'budget-limit').fill('100');
  await tid(page, 'budget-save').click();
  const r = row(page, 'budget-row', 'Food');
  await expect(r.getByTestId('budget-spent')).toHaveText('170.00');
  await expect(r.getByTestId('budget-remaining')).toHaveText('-10.00'); // 100 + 60 перенос − 170
  await expect(r.getByTestId('budget-status')).toHaveText('OVER');
  await waitSynced(page);
  expect((await s.c('GET', '/budgets?month=2026-02')).body[0]).toMatchObject({ limit: 10000, carryIn: 6000, remaining: -1000 });
});

test('W11 cashflow report', async ({ page, s }) => {
  const a = (await s.c('POST', '/accounts', { name: 'Cash', currency: 'USD' })).body;
  const f = (await s.c('POST', '/categories', { name: 'Food', kind: 'expense' })).body;
  const i = (await s.c('POST', '/categories', { name: 'Pay', kind: 'income' })).body;
  await s.c('POST', '/transactions', { type: 'income', accountId: a.id, amount: 100000, date: '2026-03-01', splits: [{ categoryId: i.id, amount: 100000 }] });
  await s.c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 2550, date: '2026-03-20', splits: [{ categoryId: f.id, amount: 2550 }] });
  await page.reload(); await syncNow(page);
  await nav(page, 'reports');
  await tid(page, 'report-from').fill('2026-02'); await tid(page, 'report-to').fill('2026-03');
  await tid(page, 'report-show').click();
  await expect(tid(page, 'cashflow-row')).toHaveCount(2);
  const m = row(page, 'cashflow-row', '2026-03');
  await expect(m.getByTestId('cashflow-income')).toHaveText('1000.00');
  await expect(m.getByTestId('cashflow-expense')).toHaveText('25.50');
  await expect(m.getByTestId('cashflow-net')).toHaveText('974.50');
  await expect(row(page, 'cashflow-row', '2026-02').getByTestId('cashflow-net')).toHaveText('0.00');
});

test('W12 CSV import with duplicates', async ({ page, s }) => {
  await addAccount(page, 'Bank'); await addCategory(page, 'Salary', 'income'); await addCategory(page, 'Misc');
  await waitSynced(page);
  await nav(page, 'import');
  await tid(page, 'import-account').selectOption({ label: 'Bank' });
  await tid(page, 'import-income-category').selectOption({ label: 'Salary' });
  await tid(page, 'import-expense-category').selectOption({ label: 'Misc' });
  await tid(page, 'import-csv').fill('date,amount,payee,note\n2026-01-01,-5,Coffee,\n2026-01-01,-5,coffee,\n2026-01-02,1000,Job,\n2026-13-01,1,Bad,\n');
  await tid(page, 'import-run').click();
  await expect(tid(page, 'import-result')).toContainText('imported 3, duplicates 0, errors 1');
  await tid(page, 'import-run').click();
  await expect(tid(page, 'import-result')).toContainText('imported 0, duplicates 3, errors 1');
  await nav(page, 'transactions'); await syncNow(page);
  await expect(tid(page, 'tx-row')).toHaveCount(3);
});

test('W13 offline create, reload, then sync', async ({ page, s }) => {
  await addAccount(page, 'Cash', '50'); await addCategory(page, 'Food');
  await waitSynced(page);
  await goOffline(page);
  await saveTx(page, { account: 'Cash', amount: '7', payee: 'OfflineShop', splits: [['Food', '']], date: '2026-02-10' });
  await addAccount(page, 'Offline Wallet', '5');
  await syncNow(page);
  await expect(tid(page, 'sync-status')).toHaveText('offline');
  await expect(tid(page, 'sync-pending')).not.toHaveText('0');
  await expect(row(page, 'account-row', 'Cash').getByTestId('account-balance')).toHaveText('43.00');
  await page.reload();
  await expect(row(page, 'account-row', 'Offline Wallet')).toHaveCount(1);
  await expect(tid(page, 'sync-pending')).not.toHaveText('0');
  await nav(page, 'transactions');
  await expect(row(page, 'tx-row', 'OfflineShop')).toContainText('7.00');
  await goOnline(page);
  await waitSynced(page);
  expect((await txs(s)).map(x => [x.payee, x.amount])).toEqual([['OfflineShop', 700]]);
  expect((await s.c('GET', '/accounts')).body.map((a: any) => a.name)).toEqual(['Cash', 'Offline Wallet']);
  await expect(tid(page, 'sync-conflict')).toHaveCount(0);
});

test('W14 offline edit conflicts with server edit -> merged, conflict notice', async ({ page, s }) => {
  await addAccount(page, 'Cash'); await addCategory(page, 'Food');
  await saveTx(page, { account: 'Cash', amount: '10', payee: 'Cafe', note: 'orig', splits: [['Food', '']] });
  await waitSynced(page);
  const t = (await txs(s))[0];
  await goOffline(page);
  await row(page, 'tx-row', 'Cafe').getByTestId('tx-edit').click();
  await tid(page, 'tx-note').fill('mine'); await tid(page, 'tx-payee').fill('Cafe Two');
  await tid(page, 'tx-save').click();
  await expect(row(page, 'tx-row', 'Cafe Two')).toContainText('mine');
  await s.c('PATCH', `/transactions/${t.id}`, { note: 'theirs' });
  await goOnline(page);
  await syncNow(page);
  await expect(tid(page, 'sync-conflict')).not.toBeEmpty({ timeout: 15000 });
  await expect(tid(page, 'sync-pending')).toHaveText('0');
  const after = (await s.c('GET', `/transactions/${t.id}`)).body;
  expect([after.note, after.payee]).toEqual(['theirs', 'Cafe Two']);
  await expect(row(page, 'tx-row', 'Cafe Two')).toContainText('theirs');
  await tid(page, 'sync-conflict-dismiss').click();
  await expect(tid(page, 'sync-conflict')).toHaveCount(0);
});

test('W15 offline edit of server-deleted transaction is rolled back', async ({ page, s }) => {
  await addAccount(page, 'Cash'); await addCategory(page, 'Food');
  await saveTx(page, { account: 'Cash', amount: '10', payee: 'Ghost', splits: [['Food', '']] });
  await waitSynced(page);
  const t = (await txs(s))[0];
  await goOffline(page);
  await row(page, 'tx-row', 'Ghost').getByTestId('tx-edit').click();
  await tid(page, 'tx-note').fill('edited offline'); await tid(page, 'tx-save').click();
  await s.c('DELETE', `/transactions/${t.id}`);
  await goOnline(page); await syncNow(page);
  await expect(tid(page, 'sync-conflict')).not.toBeEmpty({ timeout: 15000 });
  await expect(tid(page, 'tx-row')).toHaveCount(0);
  await expect(tid(page, 'sync-pending')).toHaveText('0');
  expect(await txs(s)).toEqual([]);
});

test('W16 changes by another member appear after sync', async ({ page, s }) => {
  const other = await seed();
  await s.c('POST', '/members', { email: other.email, role: 'editor' });
  await addAccount(page, 'Shared');
  await waitSynced(page);
  const acc = (await s.c('GET', '/accounts')).body[0];
  await api(other.token, 'PATCH', `${s.H}/accounts/${acc.id}`, { name: 'Shared Renamed', openingBalance: 2500 });
  await api(other.token, 'POST', `${s.H}/accounts`, { name: 'From Partner', currency: 'USD' });
  await syncNow(page);
  await expect(row(page, 'account-row', 'Shared Renamed').getByTestId('account-balance')).toHaveText('25.00');
  await expect(row(page, 'account-row', 'From Partner')).toHaveCount(1);
});

test('W17 viewer cannot change data', async ({ page }) => {
  const owner = await seed(); const viewer = await seed();
  await owner.c('POST', '/members', { email: viewer.email, role: 'viewer' });
  await owner.c('POST', '/accounts', { name: 'Owners', currency: 'USD', openingBalance: 100 });
  await login(page, viewer.email); await openHousehold(page, owner.h.name);
  await expect(row(page, 'account-row', 'Owners')).toHaveCount(1);
  const add = tid(page, 'account-add');
  if (await add.count()) {
    await tid(page, 'account-name').fill('Nope').catch(() => {});
    await add.click({ timeout: 2000 }).catch(() => {});
  }
  await expect(tid(page, 'sync-pending')).toHaveText('0');
  expect((await owner.c('GET', '/accounts')).body.map((a: any) => a.name)).toEqual(['Owners']);
});

test('W18 session and household survive reload', async ({ page, s }) => {
  await addAccount(page, 'Persisted');
  await waitSynced(page);
  await page.reload();
  await expect(tid(page, 'nav-accounts')).toBeVisible();
  await expect(row(page, 'account-row', 'Persisted')).toHaveCount(1);
  void s;
});

test('W19 fillTx default single split equals amount', async ({ page, s }) => {
  await addAccount(page, 'Cash'); await addCategory(page, 'Salary', 'income');
  await fillTx(page, { type: 'income', account: 'Cash', amount: '99.99', payee: 'Boss', splits: [['Salary', '']] });
  await tid(page, 'tx-save').click();
  await waitSynced(page);
  expect((await txs(s)).map(x => [x.type, x.amount, x.splits[0].amount])).toEqual([['income', 9999, 9999]]);
});
