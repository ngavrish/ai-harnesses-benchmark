import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';
import { routes } from '../src/core/http.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.close();
});

// Endpoints a viewer may legitimately call with a mutating method.
const VIEWER_OK = [
  /\/leave$/, /\/reports\/query$/, /\/assistant\//, /\/legal\//, /\/tax\//, /\/lawyers\//, /\/bookings/, /\/consultations/,
  /\/search/, /\/billing\/checkout$/, /\/billing\/cancel$/, /\/restore$/,
];

describe('permission matrix', () => {
  it('viewer cannot mutate household data through any route; outsider gets 404', async () => {
    const o = await api.user();
    const v = await api.user();
    const x = await api.user();
    const hid = await api.household(o.token);
    await api.call('POST', `/api/households/${hid}/members`, { email: v.email, role: 'viewer' }, o.token);
    const acc = (await api.call('POST', `/api/households/${hid}/accounts`, { name: 'A', currency: 'USD' }, o.token)).body;
    const bad: string[] = [];
    for (const r of routes) {
      if (!r.pattern.startsWith('/api/households/:hid') || r.method === 'GET') continue;
      if (VIEWER_OK.some((re) => re.test(r.pattern))) continue;
      const p = r.pattern.replace(':hid', hid).replace(/:id\b/, acc.id).replace(/:[a-zA-Z]+/g, 'x');
      const resV = await api.call(r.method, p, {}, v.token);
      if (resV.status < 400 || resV.status === 500) bad.push(`viewer ${r.method} ${r.pattern} -> ${resV.status}`);
      const resX = await api.call(r.method, p, {}, x.token);
      if (resX.status !== 404) bad.push(`outsider ${r.method} ${r.pattern} -> ${resX.status}`);
    }
    expect(bad).toEqual([]);
  }, 60000);
});
