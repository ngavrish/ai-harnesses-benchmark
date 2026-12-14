// Family Office в вебе: обход экранов (наличие элементов UI.md 13–22) и по одному сквозному сценарию на модуль. Значения считает сервер.
import { test, expect } from '@playwright/test';
import { api, seed, login, openHousehold, nav, tid, upgradeApi, llmScript } from './helpers';

const digits = (s: string | null) => (s ?? '').replace(/[^\d]/g, '');
async function setup(page: any, base = 'EUR') { const s = await seed(base); await upgradeApi(s, 'family'); await login(page, s.email); await openHousehold(page, s.h.name); return s; }
const SCREENS: Record<string, string[]> = {
  entities: ['entity-name', 'entity-type', 'entity-add', 'own-percent', 'structure-show'], assets: ['asset-name', 'asset-kind', 'asset-add'], performance: ['perf-account', 'perf-from', 'perf-to', 'perf-show'],
  payables: ['vendor-name', 'vendor-add', 'bill-number', 'bill-add'], forecast: ['fc-account', 'fc-from', 'fc-to', 'fc-show'], tax: ['tax-tab-ndfl', 'tax-tab-ir', 'tax-tab-ifi', 'tax-calc'],
  accounting: ['acc-entity', 'tb-show'], documents: ['doc-file', 'doc-upload'], calendar: ['event-title', 'event-start', 'event-timezone', 'event-add', 'cal-show'], legal: ['legal-question', 'legal-ask', 'lawyer-select'],
};
test('F01 all Family Office screens reachable with contract elements', async ({ page }) => {
  await setup(page);
  for (const [scr, ids] of Object.entries(SCREENS)) { await nav(page, scr); for (const id of ids) await expect(tid(page, id).first(), `${scr}: ${id}`).toBeAttached(); }
});
test('F02 tax: НДФЛ by UI equals server, basis listed', async ({ page }) => {
  await setup(page, 'RUB'); await nav(page, 'tax'); await tid(page, 'tax-tab-ndfl').click();
  await tid(page, 'tax-ndfl-main').fill('6000000'); await tid(page, 'tax-calc').click();
  await expect(tid(page, 'tax-result')).toContainText(/882\s?000/); await expect(tid(page, 'tax-basis')).toContainText('НК РФ ст. 224 п. 1');
});
test('F03 legal: answered with valid citation and disclaimer', async ({ page }) => {
  await setup(page); await llmScript('wfo1', [{ text: 'Шесть месяцев [ru.gk.1154] [ru.gk.1]' }]); await nav(page, 'legal');
  await tid(page, 'legal-question').fill('Какой срок принятия наследства в России? [case:wfo1]'); await tid(page, 'legal-ask').click();
  await expect(tid(page, 'legal-status').first()).toHaveText('answered'); await expect(tid(page, 'legal-citation')).toHaveCount(1);
  await expect(tid(page, 'legal-citation').first()).toContainText('ru.gk.1154'); await expect(tid(page, 'legal-disclaimer').first()).toContainText('Это не юридическая консультация');
});
test('F04 calendar: DST gap shown in UTC; payables: submit and status', async ({ page }) => {
  const s = await setup(page);
  await s.c('POST', '/events', { title: 'Board', kind: 'meeting', start: '2026-03-29T02:30', timezone: 'Europe/Paris', durationMinutes: 60 });
  await nav(page, 'calendar'); await tid(page, 'cal-from').fill('2026-03-01'); await tid(page, 'cal-to').fill('2026-04-01'); await tid(page, 'cal-show').click();
  await expect(tid(page, 'cal-utc').first()).toContainText('01:30');
  const acc = (await s.c('POST', '/accounts', { name: 'Ops', currency: 'EUR', openingBalance: 0 })).body; const cat = (await s.c('POST', '/categories', { name: 'Fees', kind: 'expense' })).body;
  const v = (await s.c('POST', '/vendors', { name: 'Notaire', country: 'FR', defaultCategoryId: cat.id })).body;
  await s.c('POST', '/bills', { vendorId: v.id, accountId: acc.id, number: 'N-1', issueDate: '2026-03-01', dueDate: '2026-03-31', amount: 1000 });
  await nav(page, 'payables'); const r = tid(page, 'bill-row').filter({ hasText: 'N-1' });
  await expect(r.getByTestId('bill-status')).toHaveText('draft'); await r.getByTestId('bill-submit').click(); await expect(r.getByTestId('bill-status')).toHaveText('approved');
});
test('F05 accounting trial balance and documents listing reflect server data', async ({ page }) => {
  const s = await setup(page);
  const e = (await s.c('POST', '/entities', { name: 'SCI Test', type: 'llc', taxId: '100055433' })).body; await s.c('PUT', `/entities/${e.id}/books`, { framework: 'fr', currency: 'EUR' });
  await s.c('POST', `/entities/${e.id}/entries`, { date: '2026-01-15', journal: 'VE', label: 'Facture', pieceRef: 'F1', lines: [{ account: '411', debit: 123456, credit: 0 }, { account: '706', debit: 0, credit: 123456 }] });
  await s.c('POST', '/documents', { name: 'Statuts.pdf', mime: 'application/pdf', content: Buffer.from('x').toString('base64') });
  await nav(page, 'accounting'); await tid(page, 'acc-entity').selectOption({ label: 'SCI Test' });
  await tid(page, 'tb-from').fill('2026-01-01'); await tid(page, 'tb-to').fill('2026-12-31'); await tid(page, 'tb-show').click();
  await expect(tid(page, 'tb-row')).toHaveCount(2); expect(digits(await tid(page, 'tb-totals').textContent())).toContain('123456');
  await nav(page, 'documents'); await expect(tid(page, 'doc-row').filter({ hasText: 'Statuts.pdf' })).toHaveCount(1);
});
test('F06 forecast and performance show server values', async ({ page }) => {
  const s = await setup(page, 'USD');
  const a = (await s.c('POST', '/accounts', { name: 'Ops', currency: 'USD', openingBalance: 10000 })).body; const c = (await s.c('POST', '/categories', { name: 'Food', kind: 'expense' })).body;
  await s.c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 30000, date: '2026-03-05', splits: [{ categoryId: c.id, amount: 30000 }] });
  await nav(page, 'forecast'); await tid(page, 'fc-account').selectOption({ label: 'Ops' }); await tid(page, 'fc-from').fill('2026-03-01'); await tid(page, 'fc-to').fill('2026-03-31'); await tid(page, 'fc-show').click();
  await expect(tid(page, 'fc-first-negative')).toContainText('2026-03-05'); await expect(tid(page, 'fc-point')).toHaveCount(1);
  await nav(page, 'performance'); await tid(page, 'perf-account').selectOption({ label: 'Ops' }); await tid(page, 'perf-from').fill('2026-03'); await tid(page, 'perf-to').fill('2026-03'); await tid(page, 'perf-show').click();
  await expect(tid(page, 'perf-row')).toHaveCount(1);
});
