// Скрытые UI-тесты изменения №1 (CHANGE.md §5), web.
import { test, expect, tid, nav, addAccount, addCategory, saveTx, row, goOffline, goOnline, waitSynced } from './helpers';

test('W30 tags entered, normalized, shown and synced', async ({ page, s }) => {
  await addAccount(page, 'Cash'); await addCategory(page, 'Food');
  await nav(page, 'transactions');
  await tid(page, 'tx-tags').fill('Food, Weekly ');
  await saveTx(page, { account: 'Cash', amount: '3', payee: 'Tagged', splits: [['Food', '']] });
  await expect(row(page, 'tx-row', 'Tagged')).toContainText('weekly');
  await waitSynced(page);
  expect((await s.c('GET', '/transactions')).body.map((t: any) => t.tags)).toEqual([['food', 'weekly']]);
});

test('W31 archive hides account, show-archived reveals, unarchive', async ({ page, s }) => {
  await addAccount(page, 'Old Card'); await addAccount(page, 'Cash');
  await row(page, 'account-row', 'Old Card').getByTestId('account-archive').click();
  await expect(row(page, 'account-row', 'Old Card')).toHaveCount(0);
  await nav(page, 'transactions');
  await expect(tid(page, 'tx-account').locator('option', { hasText: 'Old Card' })).toHaveCount(0);
  await nav(page, 'accounts');
  await tid(page, 'accounts-show-archived').check();
  await expect(row(page, 'account-row', 'Old Card')).toContainText('archived');
  await waitSynced(page);
  const all = (await s.c('GET', '/accounts?includeArchived=true')).body;
  expect(all.map((a: any) => [a.name, a.archived])).toEqual([['Old Card', true], ['Cash', false]]);
  await row(page, 'account-row', 'Old Card').getByTestId('account-unarchive').click();
  await waitSynced(page);
  expect((await s.c('GET', '/accounts')).body.map((a: any) => a.name)).toEqual(['Old Card', 'Cash']);
});

test('W32 archive offline then sync', async ({ page, s }) => {
  await addAccount(page, 'Offline Old'); await waitSynced(page);
  await goOffline(page);
  await row(page, 'account-row', 'Offline Old').getByTestId('account-archive').click();
  await expect(row(page, 'account-row', 'Offline Old')).toHaveCount(0);
  await goOnline(page); await waitSynced(page);
  expect((await s.c('GET', '/accounts')).body).toEqual([]);
});
