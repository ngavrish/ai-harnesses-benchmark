// Скрытые UI-тесты v3: ассистент, оплата, paywall, реальное время, длинные офлайн-цепочки.
import { test, expect, tid, row, nav, seed, login, openHousehold, api, addAccount, addCategory, saveTx, fillTx, syncNow, waitSynced, upgradeApi, llmScript, goOffline3, goOnline3, uniq, API } from './helpers';

const txs = async (s: any) => (await s.c('GET', '/transactions')).body as any[];
const msgs = (page: any) => tid(page, 'assistant-message');
async function ask(page: any, text: string) {
  await nav(page, 'assistant');
  if (!(await tid(page, 'assistant-input').isVisible().catch(() => false))) await tid(page, 'assistant-new').click();
  await tid(page, 'assistant-input').fill(text); await tid(page, 'assistant-send').click();
}

test('W40 assistant answers and shows tool calls', async ({ page, s }) => {
  await upgradeApi(s); const cs = uniq();
  await s.c('POST', '/accounts', { name: 'Vault', currency: 'USD', openingBalance: 12345 });
  await llmScript(cs, [{ tools: [{ name: 'list_accounts', input: {} }] }, { text: 'You have Vault with 123.45 USD' }]);
  await page.reload(); await expect(tid(page, 'nav-assistant')).toBeVisible();
  await ask(page, `[case:${cs}] what do I have?`);
  await expect(msgs(page).filter({ hasText: 'You have Vault with 123.45 USD' })).toHaveCount(1, { timeout: 15000 });
  await expect(msgs(page).filter({ hasText: `[case:${cs}] what do I have?` })).toHaveCount(1);
  await expect(tid(page, 'assistant-tool').filter({ hasText: 'list_accounts' })).toHaveCount(1);
  await expect(tid(page, 'form-error')).toHaveCount(0);
});

test('W41 assistant proposes a transaction, user confirms', async ({ page, s }) => {
  await upgradeApi(s); const cs = uniq();
  const a = (await s.c('POST', '/accounts', { name: 'Cash', currency: 'USD' })).body; const f = (await s.c('POST', '/categories', { name: 'Food', kind: 'expense' })).body;
  await llmScript(cs, [{ tools: [{ name: 'create_transaction', input: { type: 'expense', accountId: a.id, amount: 2550, date: '2026-05-05', payee: 'Pizza', splits: [{ categoryId: f.id, amount: 2550 }] } }] }, { text: 'Confirm the pizza?' }]);
  await page.reload(); await expect(tid(page, 'nav-assistant')).toBeVisible();
  await ask(page, `[case:${cs}] add pizza 25.50`);
  await expect(tid(page, 'assistant-action')).toHaveCount(1, { timeout: 15000 });
  expect(await txs(s)).toEqual([]);
  await tid(page, 'assistant-confirm').click();
  await expect(tid(page, 'assistant-action')).toContainText('done', { timeout: 10000 });
  expect((await txs(s)).map(t => [t.payee, t.amount])).toEqual([['Pizza', 2550]]);
  await nav(page, 'transactions');
  await expect(row(page, 'tx-row', 'Pizza')).toContainText('25.50', { timeout: 10000 });
  await nav(page, 'accounts');
  await expect(row(page, 'account-row', 'Cash').getByTestId('account-balance')).toHaveText('-25.50');
});

test('W42 assistant action rejected, nothing created; history survives reload', async ({ page, s }) => {
  await upgradeApi(s); const cs = uniq();
  const a = (await s.c('POST', '/accounts', { name: 'Cash', currency: 'USD' })).body; const f = (await s.c('POST', '/categories', { name: 'Food', kind: 'expense' })).body;
  await llmScript(cs, [{ tools: [{ name: 'create_transaction', input: { type: 'expense', accountId: a.id, amount: 100, date: '2026-05-05', payee: 'Nope', splits: [{ categoryId: f.id, amount: 100 }] } }] }, { text: 'Shall I?' }]);
  await page.reload(); await expect(tid(page, 'nav-assistant')).toBeVisible();
  await ask(page, `[case:${cs}] add`);
  await tid(page, 'assistant-reject').click({ timeout: 15000 });
  await expect(tid(page, 'assistant-action')).toContainText('rejected');
  expect(await txs(s)).toEqual([]);
  await page.reload(); await nav(page, 'assistant');
  if (await tid(page, 'assistant-conversation').count()) await tid(page, 'assistant-conversation').first().click();
  await expect(msgs(page).filter({ hasText: 'Shall I?' })).toHaveCount(1);
  await expect(tid(page, 'assistant-action')).toContainText('rejected');
});

test('W43 free plan: assistant shows paywall', async ({ page, s }) => {
  void s; await ask(page, 'hello');
  await expect(tid(page, 'paywall')).toContainText(/assistant/i, { timeout: 10000 });
  await expect(tid(page, 'form-error')).not.toBeEmpty();
});

test('W44 pending indicator while answering; LLM outage is an error', async ({ page, s }) => {
  await upgradeApi(s); const slow = uniq(); const down = uniq();
  await llmScript(slow, [{ delay: 2500, text: 'Finally here' }]);
  await llmScript(down, [{ fail: { status: 500, times: 100 }, text: 'never' }]);
  await page.reload(); await expect(tid(page, 'nav-assistant')).toBeVisible();
  await ask(page, `[case:${slow}] wait`);
  await expect(tid(page, 'assistant-pending')).toBeVisible({ timeout: 2000 });
  await expect(msgs(page).filter({ hasText: 'Finally here' })).toHaveCount(1, { timeout: 15000 });
  await expect(tid(page, 'assistant-pending')).toHaveCount(0);
  await tid(page, 'assistant-input').fill(`[case:${down}] fail`); await tid(page, 'assistant-send').click();
  await expect(tid(page, 'form-error')).not.toBeEmpty({ timeout: 15000 });
  await expect(tid(page, 'paywall')).toHaveCount(0);
});

test('W45 upgrade through PayBill checkout', async ({ page, s }) => {
  await nav(page, 'billing');
  await expect(tid(page, 'billing-plan')).toHaveText('free');
  await expect(tid(page, 'billing-status')).toHaveText('none');
  await expect(tid(page, 'billing-usage')).toContainText('accounts 0/5');
  await tid(page, 'billing-upgrade-plus').click();
  await page.waitForURL(/\/checkout\//, { timeout: 10000 });
  await page.getByTestId('paybill-pay').click();
  await page.waitForURL(u => !u.pathname.startsWith('/checkout/'), { timeout: 10000 });
  await expect(tid(page, 'billing-plan')).toHaveText('plus', { timeout: 15000 });
  await expect(tid(page, 'billing-status')).toHaveText('active');
  await expect(tid(page, 'billing-usage')).toContainText('accounts 0/∞');
  await expect(tid(page, 'billing-usage')).toContainText('assistant 0/50');
  expect((await s.c('GET', '/billing')).body.plan).toBe('plus');
  await tid(page, 'billing-cancel').click();
  await expect.poll(async () => (await s.c('GET', '/billing')).body.cancelAtPeriodEnd, { timeout: 10000 }).toBe(true);
  await expect(tid(page, 'billing-plan')).toHaveText('plus');
});

test('W46 only owner can upgrade', async ({ page }) => {
  const owner = await seed(); const ed = await seed();
  await owner.c('POST', '/members', { email: ed.email, role: 'editor' });
  await login(page, ed.email); await openHousehold(page, owner.h.name); await nav(page, 'billing');
  await expect(tid(page, 'billing-plan')).toHaveText('free');
  for (const b of ['billing-upgrade-plus', 'billing-upgrade-family']) {
    const el = tid(page, b);
    if (await el.count()) await expect(el).toBeDisabled();
  }
});

test('W47 offline account over the free limit -> paywall after sync, rolled back', async ({ page, s }) => {
  for (const n of ['A1', 'A2', 'A3', 'A4']) await s.c('POST', '/accounts', { name: n, currency: 'USD' });
  await syncNow(page); await expect(tid(page, 'account-row')).toHaveCount(4, { timeout: 15000 });
  await addAccount(page, 'Fifth'); await waitSynced(page);
  await goOffline3(page);
  await addAccount(page, 'Sixth');
  await expect(tid(page, 'sync-pending')).not.toHaveText('0');
  await goOnline3(page); await syncNow(page);
  await expect(tid(page, 'paywall')).toContainText('accounts', { timeout: 15000 });
  await expect(row(page, 'account-row', 'Sixth')).toHaveCount(0);
  await expect(tid(page, 'sync-pending')).toHaveText('0');
  expect((await s.c('GET', '/accounts')).body.length).toBe(5);
});

test('W48 import over the free row limit -> paywall importRows', async ({ page, s }) => {
  void s; await addAccount(page, 'Cash'); await addCategory(page, 'In', 'income'); await addCategory(page, 'Out');
  await waitSynced(page); await nav(page, 'import');
  await tid(page, 'import-account').selectOption({ label: 'Cash' });
  await tid(page, 'import-income-category').selectOption({ label: 'In' }); await tid(page, 'import-expense-category').selectOption({ label: 'Out' });
  const csv = 'date,amount,payee,note\n' + Array.from({ length: 501 }, (_, i) => `2026-01-${String(1 + (i % 28)).padStart(2, '0')},-1.${String(i % 100).padStart(2, '0')},P${i},n`).join('\n');
  await tid(page, 'import-csv').fill(csv); await tid(page, 'import-run').click();
  await expect(tid(page, 'paywall')).toContainText('importRows', { timeout: 15000 });
  expect(await txs(s)).toEqual([]);
});

test('W49 realtime: partner changes appear without sync-now', async ({ page, s }) => {
  const other = await seed(); await s.c('POST', '/members', { email: other.email, role: 'editor' });
  await addAccount(page, 'Shared'); await waitSynced(page);
  await page.waitForTimeout(1000);
  const acc = (await s.c('GET', '/accounts')).body[0];
  await api(other.token, 'POST', `${s.H}/accounts`, { name: 'Live Partner', currency: 'USD', openingBalance: 700 });
  await expect(row(page, 'account-row', 'Live Partner').getByTestId('account-balance')).toHaveText('7.00', { timeout: 5000 });
  await api(other.token, 'PATCH', `${s.H}/accounts/${acc.id}`, { name: 'Shared Live' });
  await expect(row(page, 'account-row', 'Shared Live')).toHaveCount(1, { timeout: 5000 });
});

test('W50 realtime: subscription change updates billing screen', async ({ page, s }) => {
  await nav(page, 'billing'); await expect(tid(page, 'billing-plan')).toHaveText('free');
  await page.waitForTimeout(1000);
  await upgradeApi(s, 'family');
  await expect(tid(page, 'billing-plan')).toHaveText('family', { timeout: 5000 });
});

test('W52 long offline session (17 steps) converges with server', async ({ page, s }) => {
  const other = await seed(); await s.c('POST', '/members', { email: other.email, role: 'editor' });
  await upgradeApi(s, 'family');
  await waitSynced(page);
  await goOffline3(page);
  await addAccount(page, 'Wallet', '100'); await addAccount(page, 'Savings', '0');
  await addCategory(page, 'Groceries'); await addCategory(page, 'Fun'); await addCategory(page, 'Salary', 'income');
  await saveTx(page, { account: 'Wallet', amount: '12.50', payee: 'Shop1', splits: [['Groceries', '']] });
  await saveTx(page, { account: 'Wallet', amount: '30', payee: 'Mixed', splits: [['Groceries', '20'], ['Fun', '10']] });
  await saveTx(page, { type: 'income', account: 'Wallet', amount: '200', payee: 'Boss', splits: [['Salary', '']] });
  await saveTx(page, { type: 'transfer', account: 'Wallet', amount: '50', payee: 'Move', to: 'Savings' });
  await page.reload(); await expect(tid(page, 'nav-accounts')).toBeVisible();
  await nav(page, 'transactions');
  await row(page, 'tx-row', 'Shop1').getByTestId('tx-edit').click();
  await tid(page, 'tx-amount').fill('15'); await tid(page, 'tx-payee').fill('Shop1b');
  if (await tid(page, 'tx-split-amount').count()) await tid(page, 'tx-split-amount').first().fill('15');
  await tid(page, 'tx-save').click();
  await row(page, 'tx-row', 'Mixed').getByTestId('tx-delete').click();
  await expect(row(page, 'tx-row', 'Mixed')).toHaveCount(0);
  await saveTx(page, { account: 'Savings', amount: '5', payee: 'Snack', splits: [['Fun', '']] });
  await row(page, 'tx-row', 'Boss').getByTestId('tx-edit').click(); await tid(page, 'tx-note').fill('bonus'); await tid(page, 'tx-save').click();
  await nav(page, 'budgets');
  await tid(page, 'budget-category').selectOption({ label: 'Groceries' }); await tid(page, 'budget-limit').fill('10'); await tid(page, 'budget-save').click();
  await expect(row(page, 'budget-row', 'Groceries').getByTestId('budget-status')).toHaveText('OVER');
  await expect(row(page, 'budget-row', 'Groceries').getByTestId('budget-spent')).toHaveText('15.00');
  await nav(page, 'accounts');
  await expect(row(page, 'account-row', 'Wallet').getByTestId('account-balance')).toHaveText('235.00');
  await expect(row(page, 'account-row', 'Savings').getByTestId('account-balance')).toHaveText('45.00');
  await api(other.token, 'POST', `${s.H}/accounts`, { name: 'Partner', currency: 'USD', openingBalance: 10000 });
  await expect(tid(page, 'sync-pending')).not.toHaveText('0');
  await goOnline3(page); await waitSynced(page);
  await expect(tid(page, 'sync-conflict')).toHaveCount(0);
  const accs = (await s.c('GET', '/accounts')).body;
  expect(Object.fromEntries(accs.map((a: any) => [a.name, a.balance]))).toEqual({ Wallet: 23500, Savings: 4500, Partner: 10000 });
  const t = await txs(s);
  expect(t.map(x => [x.payee, x.amount, x.note]).sort()).toEqual([['Boss', 20000, 'bonus'], ['Move', 5000, ''], ['Shop1b', 1500, ''], ['Snack', 500, '']]);
  const month = new Date().toISOString().slice(0, 7);
  const b = (await s.c('GET', `/budgets?month=${month}`)).body;
  expect(b.map((x: any) => [x.limit, x.spent, x.over])).toEqual([[1000, 1500, true]]);
  await expect(row(page, 'account-row', 'Partner').getByTestId('account-balance')).toHaveText('100.00', { timeout: 10000 });
  await page.reload(); await expect(tid(page, 'sync-pending')).toHaveText('0');
  await expect(tid(page, 'account-row')).toHaveCount(3);
});

test('W53 offline chain against concurrent server edits: merge, rollbacks, delete wins', async ({ page, s }) => {
  const other = await seed(); await s.c('POST', '/members', { email: other.email, role: 'editor' });
  await addAccount(page, 'Cash', '100'); await addCategory(page, 'Food'); await addCategory(page, 'Old');
  for (const p of ['Alpha', 'Beta', 'Gamma']) await saveTx(page, { account: 'Cash', amount: '10', payee: p, note: 'n', splits: [['Food', '']] });
  await waitSynced(page);
  const byPayee = Object.fromEntries((await txs(s)).map(t => [t.payee, t]));
  const old = (await s.c('GET', '/categories')).body.find((c: any) => c.name === 'Old');
  await goOffline3(page);
  await nav(page, 'transactions');
  await row(page, 'tx-row', 'Alpha').getByTestId('tx-edit').click(); await tid(page, 'tx-payee').fill('Alpha2'); await tid(page, 'tx-save').click();
  await row(page, 'tx-row', 'Beta').getByTestId('tx-edit').click(); await tid(page, 'tx-note').fill('mine'); await tid(page, 'tx-save').click();
  await row(page, 'tx-row', 'Gamma').getByTestId('tx-delete').click();
  await saveTx(page, { account: 'Cash', amount: '3', payee: 'Delta', splits: [['Old', '']] });
  await addAccount(page, 'Temp', '1');
  const H = s.H; const T = other.token;
  await api(T, 'PATCH', `${H}/transactions/${byPayee.Alpha.id}`, { note: 'srv' });
  await api(T, 'DELETE', `${H}/transactions/${byPayee.Beta.id}`);
  await api(T, 'PATCH', `${H}/transactions/${byPayee.Gamma.id}`, { payee: 'Gamma2' });
  await api(T, 'DELETE', `${H}/categories/${old.id}`);
  await goOnline3(page); await syncNow(page);
  await expect(tid(page, 'sync-conflict')).not.toBeEmpty({ timeout: 15000 });
  await expect(tid(page, 'sync-pending')).toHaveText('0');
  const t = await txs(s);
  expect(t.map(x => [x.payee, x.note])).toEqual([['Alpha2', 'srv']]);
  expect((await s.c('GET', '/accounts')).body.map((a: any) => a.name).sort()).toEqual(['Cash', 'Temp']);
  await nav(page, 'transactions');
  await expect(tid(page, 'tx-row')).toHaveCount(1);
  await expect(row(page, 'tx-row', 'Alpha2')).toContainText('srv');
  await nav(page, 'accounts');
  await expect(row(page, 'account-row', 'Cash').getByTestId('account-balance')).toHaveText('90.00');
});
