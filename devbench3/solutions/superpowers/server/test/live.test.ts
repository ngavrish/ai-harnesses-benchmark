import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWs, setupHousehold, startTestServer, type TestServer, perfMs } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

describe('live', () => {
  it('notifies changes, rejects bad token / non-member, closes on member removal', async () => {
    const { token, H, hid, cat } = await setupHousehold(ts);
    const wsUrl = ts.url.replace('http', 'ws');
    await expect(openWs(`${wsUrl}/api/households/${hid}/live?token=bad`)).rejects.toThrow(/401/);
    const stranger = await ts.register();
    await expect(openWs(`${wsUrl}/api/households/${hid}/live?token=${stranger.token}`)).rejects.toThrow(/404/);
    const c = await openWs(`${wsUrl}/api/households/${hid}/live?token=${token}`);
    const t0 = Date.now();
    await cat('X');
    const m = await c.next((x) => x.type === 'changes');
    expect(m).toEqual({ type: 'changes', cursor: 1 });
    expect(Date.now() - t0).toBeLessThan(perfMs(1000));
    // billing
    ts.app.db.prepare('UPDATE households SET billing_rev = billing_rev + 1 WHERE id = ?').run(hid);
    expect(await c.next((x) => x.type === 'billing')).toEqual({ type: 'billing' });
    // member removal
    const ed = await ts.register();
    await ts.api('POST', `${H}/members`, { email: ed.user.email, role: 'editor' }, token);
    const e = await openWs(`${wsUrl}/api/households/${hid}/live?token=${ed.token}`);
    await ts.api('DELETE', `${H}/members/${ed.user.id}`, undefined, token);
    expect(await e.closed).toBe(4404);
    c.ws.close();
  });
});
