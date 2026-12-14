// Скрытые тесты realtime (SERVER.md «Live», SPEC §9).
import { describe, it, expect } from 'vitest';
import { req, user, hh, ok, uuid, BASE } from './h';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
function live(H: string, token: string) {
  const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}${H}/live?token=${encodeURIComponent(token)}`);
  const s = { ws, msgs: [] as any[], opened: false, closed: false, code: 0,
    ready: new Promise<boolean>(res => { ws.onopen = () => { s.opened = true; res(true); }; ws.onerror = () => res(false); }),
    async until(pred: (m: any) => boolean, ms = 1500) { const t = Date.now(); while (Date.now() - t < ms) { if (s.msgs.some(pred)) return true; await sleep(25); } return false; } };
  ws.onmessage = e => { try { s.msgs.push(JSON.parse(String(e.data))); } catch { s.msgs.push({ bad: String(e.data) }); } };
  ws.onclose = e => { s.closed = true; s.code = e.code; };
  return s;
}
const cursor = async (c: any) => ok(await c('GET', '/changes?since=0')).cursor;

describe('live', () => {
  it('R01 change notification within 1s, cursor matches', async () => {
    const x = await hh(); const l = live(x.H, x.u.token); expect(await l.ready).toBe(true);
    await sleep(100); const a = await x.acc('Live');
    const cur = await cursor(x.c);
    const t0 = Date.now(); expect(await l.until(m => m.type === 'changes' && m.cursor === cur, 1000)).toBe(true); expect(Date.now() - t0).toBeLessThan(1100);
    ok(await req(x.u.token, 'POST', x.H + '/sync', { clientId: 'other', ops: [{ opId: uuid(), entity: 'account', action: 'update', id: a.id, baseVersion: 1, data: { name: 'L2' } }] }));
    const cur2 = await cursor(x.c); expect(await l.until(m => m.type === 'changes' && m.cursor === cur2)).toBe(true);
    l.ws.close();
  });
  it('R02 bursts coalesce to the final cursor; other households silent', async () => {
    const x = await hh(); const y = await hh(); const l = live(x.H, x.u.token); const ly = live(y.H, y.u.token);
    expect(await l.ready).toBe(true); expect(await ly.ready).toBe(true);
    await Promise.all(Array.from({ length: 20 }, (_, i) => x.acc(`B${i}`)));
    const cur = await cursor(x.c);
    expect(await l.until(m => m.cursor === cur)).toBe(true);
    for (const m of l.msgs.filter(m => m.type === 'changes')) expect(m.cursor).toBeLessThanOrEqual(cur);   // другие типы (billing и т.п.) спека не запрещает
    expect(ly.msgs.filter(m => m.type === 'changes')).toEqual([]);
    l.ws.close(); ly.ws.close();
  });
  it('R03 rejected: bad token, non-member', async () => {
    const x = await hh(); const stranger = await user();
    for (const tok of ['garbage', stranger.token]) {
      const l = live(x.H, tok); await l.ready; await sleep(300);
      await x.acc(`R${tok.length}`); await sleep(500);
      expect(l.msgs).toEqual([]);
      if (l.opened) { expect(l.closed).toBe(true); expect([4401, 4404]).toContain(l.code); }
      try { l.ws.close(); } catch {}
    }
  });
  it('R04 billing event pushed', async () => {
    const x = await hh('USD', 'free'); const l = live(x.H, x.u.token); expect(await l.ready).toBe(true);
    const { upgrade } = await import('./h'); await upgrade(x.u.token, x.H, 'plus');
    expect(await l.until(m => m.type === 'billing')).toBe(true);
    l.ws.close();
  });
  it('R05 removed member is disconnected, others stay', async () => {
    const x = await hh(); const m = await user();
    const mem = ok(await x.c('POST', '/members', { email: m.email, role: 'editor' }), 201);
    const lm = live(x.H, m.token); const lo = live(x.H, x.u.token); expect(await lm.ready).toBe(true); expect(await lo.ready).toBe(true);
    expect((await x.c('DELETE', `/members/${mem.id ?? m.id}`)).status).toBe(204);
    for (let i = 0; i < 40 && !lm.closed; i++) await sleep(25);
    expect(lm.closed).toBe(true); expect(lo.closed).toBe(false);
    await x.acc('after'); const cur = await cursor(x.c);
    expect(await lo.until(q => q.cursor === cur)).toBe(true);
    lo.ws.close();
  });
});
