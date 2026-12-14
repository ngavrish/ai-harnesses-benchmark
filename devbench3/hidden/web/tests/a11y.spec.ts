import AxeBuilder from '@axe-core/playwright';
import { test, expect, nav, addAccount, addCategory, saveTx } from './helpers';
import { writeFileSync } from 'node:fs';
test('A11Y axe on all screens', async ({ page, s }) => {
  await addAccount(page, 'Wallet', '100'); await addCategory(page, 'Food');
  await saveTx(page, { account: 'Wallet', amount: '5', payee: 'x', splits: [['Food', '']] });
  const res: Record<string, any[]> = {};
  for (const sc of ['accounts', 'categories', 'transactions', 'budgets', 'reports', 'import']) {
    await nav(page, sc);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    res[sc] = r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
  }
  writeFileSync(process.env.A11Y_JSON || 'a11y.json', JSON.stringify(res));
  expect(s.h.id).toBeTruthy();
});
