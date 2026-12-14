import { test as base, expect, type Page } from '@playwright/test';
export { expect };
export const API = process.env.API_URL || 'http://127.0.0.1:8080';
let n = 0;
export const uniq = () => `w${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export async function api(token: string | null, method: string, path: string, body?: unknown) {
  const h: Record<string, string> = {}; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(API + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
/** Пользователь + бюджет через API. */
export async function seed(base = 'USD') {
  const email = `${uniq()}@w.dev`;
  const u = (await api(null, 'POST', '/api/auth/register', { email, password: 'password123' })).body;
  const h = (await api(u.token, 'POST', '/api/households', { name: `H ${uniq()}`, baseCurrency: base })).body;
  const H = `/api/households/${h.id}`;
  const c = (m: string, p: string, b?: unknown) => api(u.token, m, H + p, b);
  return { email, token: u.token, userId: u.user.id, h, H, c };
}
export const tid = (p: Page, id: string) => p.getByTestId(id);
export async function login(page: Page, email: string, password = 'password123') {
  await page.goto('/');
  await tid(page, 'server-url').fill(API);
  await tid(page, 'auth-email').fill(email); await tid(page, 'auth-password').fill(password);
  await tid(page, 'auth-login').click();
}
export async function openHousehold(page: Page, name: string) {
  await tid(page, 'household-row').filter({ hasText: name }).first().click();
  await expect(tid(page, 'nav-accounts')).toBeVisible();
}
export async function nav(page: Page, s: string) { await tid(page, `nav-${s}`).click(); }
export async function addAccount(page: Page, name: string, opening = '', currency?: string) {
  await nav(page, 'accounts');
  await tid(page, 'account-name').fill(name);
  if (currency) await tid(page, 'account-currency').fill(currency);
  await tid(page, 'account-opening').fill(opening);
  await tid(page, 'account-add').click();
  await expect(tid(page, 'account-row').filter({ hasText: name })).toHaveCount(1);
}
export async function addCategory(page: Page, name: string, kind: 'income' | 'expense' = 'expense') {
  await nav(page, 'categories');
  await tid(page, 'category-name').fill(name);
  await tid(page, 'category-kind').selectOption({ label: kind });
  await tid(page, 'category-add').click();
  await expect(tid(page, 'category-row').filter({ hasText: name })).toHaveCount(1);
}
export async function fillTx(page: Page, o: { type?: 'expense' | 'income' | 'transfer'; account: string; amount: string; date?: string; payee?: string; note?: string;
  splits?: [string, string][]; to?: string; toAmount?: string }) {
  await nav(page, 'transactions');
  await tid(page, `tx-type-${o.type || 'expense'}`).click();
  await tid(page, 'tx-account').selectOption({ label: o.account });
  await tid(page, 'tx-amount').fill(o.amount);
  if (o.date) await tid(page, 'tx-date').fill(o.date);
  if (o.payee !== undefined) await tid(page, 'tx-payee').fill(o.payee);
  if (o.note !== undefined) await tid(page, 'tx-note').fill(o.note);
  if (o.type === 'transfer') {
    await tid(page, 'tx-to-account').selectOption({ label: o.to! });
    if (o.toAmount) await tid(page, 'tx-to-amount').fill(o.toAmount);
  } else {
    const sp = o.splits || [];
    for (let i = 0; i < sp.length; i++) {
      if (i > 0 && (await tid(page, 'tx-split-category').count()) <= i) await tid(page, 'tx-split-add').click();
      await tid(page, 'tx-split-category').nth(i).selectOption({ label: sp[i][0] });
      if (sp[i][1] !== '') await tid(page, 'tx-split-amount').nth(i).fill(sp[i][1]);
    }
  }
}
export async function saveTx(page: Page, o: Parameters<typeof fillTx>[1]) { await fillTx(page, o); await tid(page, 'tx-save').click(); }
export const row = (page: Page, id: string, text: string) => tid(page, id).filter({ hasText: text });
/** Фикстура: страница с уже залогиненным пользователем и открытым бюджетом. */
export const test = base.extend<{ s: Awaited<ReturnType<typeof seed>> }>({
  s: async ({ page }, use) => { const s = await seed(); await login(page, s.email); await openHousehold(page, s.h.name); await use(s); },
});
export async function goOffline(page: Page) { await page.route(`${API}/**`, r => r.abort('connectionrefused')); }
export async function goOnline(page: Page) { await page.unroute(`${API}/**`); }
export async function syncNow(page: Page) { await tid(page, 'sync-now').click(); }
export async function waitSynced(page: Page) { await syncNow(page); await expect(tid(page, 'sync-pending')).toHaveText('0', { timeout: 15000 }); await expect(tid(page, 'sync-status')).toHaveText('online'); }
// ---- v3 ----
export const FAKES = process.env.FAKES || 'http://127.0.0.1:18090';
export async function upgradeApi(s: { token: string; H: string }, plan: 'plus' | 'family' = 'plus') {
  const r = await api(s.token, 'POST', s.H + '/billing/checkout', { plan, successUrl: 'http://app.test/ok', cancelUrl: 'http://app.test/no' });
  if (r.status !== 200) throw new Error('checkout ' + JSON.stringify(r.body));
  await fetch(`${FAKES}/__paybill/checkout/${String(r.body.url).split('/checkout/')[1]}/complete`, { method: 'POST' });
  for (let i = 0; i < 100; i++) { if ((await api(s.token, 'GET', s.H + '/billing')).body?.plan === plan) return; await new Promise(res => setTimeout(res, 100)); }
  throw new Error('plan not applied');
}
export async function llmScript(cs: string, steps: unknown[]) {
  await fetch(`${FAKES}/__llm/script/${cs}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ steps }) });
}
/** «Без сети» v3: HTTP к серверу падает, новые WebSocket к серверу закрываются. */
export async function goOffline3(page: Page) {
  await goOffline(page);
  await page.routeWebSocket(new RegExp('^' + API.replace(/^http/, 'ws').replace(/[.:/]/g, m => '\\' + m)), ws => ws.close({ code: 1006 }).catch(() => {}));
}
export async function goOnline3(page: Page) { await goOnline(page); await page.unrouteAll({ behavior: 'ignoreErrors' }); }
