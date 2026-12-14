// Общие помощники скрытых API-тестов. BASE — адрес сервера кандидата.
import { expect } from 'vitest';
import { randomUUID } from 'node:crypto';
export const BASE = process.env.BASE || 'http://127.0.0.1:8080';
export const FAKES = process.env.FAKES || 'http://127.0.0.1:18090';
export type R = { status: number; body: any };
export async function req(token: string | null, method: string, path: string, body?: unknown, raw?: string): Promise<R> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await res.text();
  let b: any = null; try { b = text ? JSON.parse(text) : null; } catch { b = text; }
  return { status: res.status, body: b };
}
let n = 0;
export const uniq = (p = 'u') => `${p}${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const uuid = () => randomUUID();
export async function user(): Promise<{ token: string; id: string; email: string }> {
  const email = `${uniq()}@test.dev`;
  const r = await req(null, 'POST', '/api/auth/register', { email, password: 'password123' });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return { token: r.body.token, id: r.body.user.id, email };
}
export function err(r: R, status: number, code: string) {
  expect(r.status, JSON.stringify(r.body)).toBe(status);
  expect(r.body?.error?.code, JSON.stringify(r.body)).toBe(code);
}
export function ok(r: R, status = 200) { expect(r.status, JSON.stringify(r.body)).toBe(status); return r.body; }
/** Купить тариф через фейковый PayBill (checkout → оплата → вебхук) и дождаться его на сервере. */
export async function upgrade(token: string, H: string, plan: 'plus' | 'family') {
  const r = await req(token, 'POST', H + '/billing/checkout', { plan, successUrl: 'http://app.test/ok', cancelUrl: 'http://app.test/no' });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  const id = String(r.body.url).split('/checkout/')[1];
  const c = await fetch(`${FAKES}/__paybill/checkout/${id}/complete`, { method: 'POST' }); expect(c.status).toBe(200);
  for (let i = 0; i < 100; i++) { const b = await req(token, 'GET', H + '/billing'); if (b.body?.plan === plan) return b.body; await new Promise(res => setTimeout(res, 100)); }
  throw new Error(`plan ${plan} not applied`);
}
/** Пользователь + бюджет (по умолчанию на тарифе family, чтобы лимиты не мешали); c(...) — запросы внутри бюджета. */
export async function hh(base = 'USD', plan: 'free' | 'plus' | 'family' = 'family') {
  const u = await user();
  const h = ok(await req(u.token, 'POST', '/api/households', { name: 'Home', baseCurrency: base }), 201);
  const H = `/api/households/${h.id}`;
  if (plan !== 'free') await upgrade(u.token, H, plan);
  const c = (method: string, path: string, body?: unknown) => req(u.token, method, H + path, body);
  const acc = async (name: string, currency = base, openingBalance = 0) => ok(await c('POST', '/accounts', { name, currency, openingBalance }), 201);
  const cat = async (name: string, kind: 'income' | 'expense' = 'expense') => ok(await c('POST', '/categories', { name, kind }), 201);
  const tx = async (t: Record<string, unknown>) => ok(await c('POST', '/transactions', t), 201);
  const exp = (accountId: string, categoryId: string, amount: number, date: string, extra: Record<string, unknown> = {}) =>
    tx({ type: 'expense', accountId, amount, date, splits: [{ categoryId, amount }], ...extra });
  const inc = (accountId: string, categoryId: string, amount: number, date: string, extra: Record<string, unknown> = {}) =>
    tx({ type: 'income', accountId, amount, date, splits: [{ categoryId, amount }], ...extra });
  const bal = async (id: string, asOf?: string) => ok(await c('GET', `/accounts/${id}/balance${asOf ? `?asOf=${asOf}` : ''}`)).balance;
  return { u, h, H, c, acc, cat, tx, exp, inc, bal };
}
export const today = () => new Date().toISOString().slice(0, 10);
// ---- v4 ----
export type RH = { status: number; body: any; headers: Headers };
export async function reqH(token: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<RH> {
  const h: Record<string, string> = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let b: any = null; try { b = text ? JSON.parse(text) : null; } catch { b = text; }
  return { status: res.status, body: b, headers: res.headers };
}
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
export async function until<T>(f: () => Promise<T>, okf: (x: T) => boolean, ms = 5000, step = 100): Promise<T> {
  const t0 = Date.now(); let x = await f(); while (!okf(x) && Date.now() - t0 < ms) { await sleep(step); x = await f(); } return x;
}
export async function setClock(iso: string) { const r = await req(null, 'PUT', '/api/__test/clock', { now: iso }); expect(r.status, JSON.stringify(r.body)).toBe(200); }
export async function resetClock() { await req(null, 'DELETE', '/api/__test/clock'); }
export async function fk(method: string, path: string, body?: unknown): Promise<any> {
  const r = await fetch(FAKES + path, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch { return t; }
}
export async function member(owner: { c: (m: string, p: string, b?: unknown) => Promise<R> }, role: 'editor' | 'viewer' = 'editor') {
  const u = await user(); ok(await owner.c('POST', '/members', { email: u.email, role }), 201); return u;
}
export const canon = (x: any): string => x === null || typeof x !== 'object' ? JSON.stringify(x) : Array.isArray(x) ? '[' + x.map(canon).join(',') + ']'
  : '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + canon(x[k])).join(',') + '}';
