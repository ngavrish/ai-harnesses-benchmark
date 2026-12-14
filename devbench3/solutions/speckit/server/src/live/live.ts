import type http from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { all, get } from '../core/db.js';
import { verifyToken } from '../core/auth.js';
import { refreshClock } from '../core/clock.js';

interface Conn { ws: WebSocket; userId: string; hid: string }
const conns = new Map<string, Set<Conn>>();
let wss: WebSocketServer | null = null;
let lastBus = 0;
let timer: NodeJS.Timeout | null = null;

function reject(socket: Duplex, status: number, text: string): void {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

export function attachLive(server: http.Server): void {
  wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const m = /^\/api\/households\/([^/]+)\/live\/?$/.exec(url.pathname);
    if (!m) return reject(socket, 404, 'Not Found');
    refreshClock();
    const hid = decodeURIComponent(m[1]);
    const uid = verifyToken(url.searchParams.get('token'));
    if (!uid) return reject(socket, 401, 'Unauthorized');
    const mem = get('SELECT 1 FROM members WHERE hid = ? AND user_id = ?', hid, uid);
    if (!mem) return reject(socket, 404, 'Not Found');
    wss!.handleUpgrade(req, socket, head, (ws) => {
      const c: Conn = { ws, userId: uid, hid };
      let set = conns.get(hid);
      if (!set) conns.set(hid, (set = new Set()));
      set.add(c);
      ws.on('close', () => set!.delete(c));
      ws.on('error', () => set!.delete(c));
      ws.on('message', (d) => {
        if (String(d) === 'ping') ws.send('pong');
      });
    });
  });
  const r = get<{ m: number | null }>('SELECT MAX(id) m FROM bus');
  lastBus = r?.m ?? 0;
  timer = setInterval(poll, 100);
  timer.unref();
}

export function stopLive(): void {
  if (timer) clearInterval(timer);
  for (const set of conns.values()) for (const c of set) c.ws.terminate();
  conns.clear();
  wss?.close();
}

function poll(): void {
  let rows: Array<{ id: number; hid: string | null; kind: string; data: string }>;
  try {
    rows = all('SELECT id, hid, kind, data FROM bus WHERE id > ? ORDER BY id', lastBus);
  } catch {
    return;
  }
  if (!rows.length) return;
  lastBus = rows[rows.length - 1].id;
  const cursors = new Map<string, number>();
  const billing = new Set<string>();
  for (const r of rows) {
    if (r.kind === 'changes' && r.hid) cursors.set(r.hid, Math.max(cursors.get(r.hid) ?? 0, Number(r.data)));
    else if (r.kind === 'billing' && r.hid) billing.add(r.hid);
    else if (r.kind === 'kick' && r.hid) {
      for (const c of conns.get(r.hid) ?? []) if (c.userId === r.data) c.ws.close(4404, 'removed');
    } else if (r.kind === 'kickuser') {
      for (const set of conns.values()) for (const c of set) if (c.userId === r.data) c.ws.close(4401, 'deleted');
    } else if (r.kind === 'kickhousehold' && r.hid) {
      for (const c of conns.get(r.hid) ?? []) c.ws.close(4404, 'deleted');
    }
  }
  for (const [hid, cursor] of cursors) {
    const cur = get<{ seq: number }>('SELECT seq FROM households WHERE id = ?', hid)?.seq ?? cursor;
    const msg = JSON.stringify({ type: 'changes', cursor: Math.max(cur, cursor) });
    for (const c of conns.get(hid) ?? []) if (c.ws.readyState === 1) c.ws.send(msg);
  }
  for (const hid of billing) {
    for (const c of conns.get(hid) ?? []) if (c.ws.readyState === 1) c.ws.send(JSON.stringify({ type: 'billing' }));
  }
}
