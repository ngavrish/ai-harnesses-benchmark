import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startApi, type Api } from './helpers.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.close();
});

function open(url: string): Promise<{ ws: WebSocket; msgs: any[]; closed: Promise<number> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const msgs: any[] = [];
    let closeResolve: (c: number) => void;
    const closed = new Promise<number>((r) => (closeResolve = r));
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    ws.on('close', (c) => closeResolve(c));
    ws.on('open', () => resolve({ ws, msgs, closed }));
    ws.on('unexpected-response', (_req, res) => reject(new Error(String(res.statusCode))));
    ws.on('error', reject);
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('live', () => {
  it('pushes changes, rejects outsiders, closes removed members', async () => {
    const o = await api.user();
    const m = await api.user();
    const x = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    await api.call('POST', `${H}/members`, { email: m.email, role: 'viewer' }, o.token);
    const wsBase = api.base.replace('http', 'ws');
    await expect(open(`${wsBase}${H}/live?token=bad`)).rejects.toThrow('401');
    await expect(open(`${wsBase}${H}/live?token=${x.token}`)).rejects.toThrow('404');
    const a = await open(`${wsBase}${H}/live?token=${o.token}`);
    const b = await open(`${wsBase}${H}/live?token=${m.token}`);
    const acc = await api.call('POST', `${H}/accounts`, { name: 'A', currency: 'USD' }, o.token);
    expect(acc.status).toBe(201);
    await wait(1000);
    const cur = (await api.call('GET', `${H}/changes?since=0`, undefined, o.token)).body.cursor;
    expect(a.msgs.some((z) => z.type === 'changes' && z.cursor === cur)).toBe(true);
    expect(b.msgs.some((z) => z.type === 'changes')).toBe(true);
    expect((await api.call('DELETE', `${H}/members/${m.id}`, undefined, o.token)).status).toBe(204);
    const code = await Promise.race([b.closed, wait(2000).then(() => -1)]);
    expect(code).not.toBe(-1);
    a.ws.close();
  });
});
