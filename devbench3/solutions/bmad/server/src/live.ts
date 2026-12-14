import type http from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { db } from './db.js';
import { userFromToken } from './auth.js';

interface Conn {
  ws: WebSocket;
  userId: string;
}

interface HState {
  conns: Set<Conn>;
  seq: number;
  billing: number;
  member: number;
}

const byHousehold = new Map<string, HState>();
let wss: WebSocketServer | null = null;
let timer: NodeJS.Timeout | null = null;

function reject(socket: Duplex, status: number, text: string): void {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\nAccess-Control-Allow-Origin: *\r\n\r\n`);
  socket.destroy();
}

export function attachLive(server: http.Server): void {
  wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      return reject(socket, 404, 'Not Found');
    }
    const m = /^\/api\/households\/([^/]+)\/live\/?$/.exec(url.pathname);
    if (!m) return reject(socket, 404, 'Not Found');
    let hid: string;
    try {
      hid = decodeURIComponent(m[1]);
    } catch {
      return reject(socket, 404, 'Not Found');
    }
    let token = url.searchParams.get('token');
    if (!token) {
      const a = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '');
      token = a?.[1] ?? null;
    }
    const user = userFromToken(token);
    if (!user) return reject(socket, 401, 'Unauthorized');
    const h = db().get<{ seq: number; billing_rev: number; member_rev: number }>(
      'SELECT h.seq, h.billing_rev, h.member_rev FROM households h JOIN members m ON m.hid = h.id WHERE h.id = ? AND h.deleted = 0 AND m.user_id = ?',
      hid, user.id,
    );
    if (!h) return reject(socket, 404, 'Not Found');
    wss!.handleUpgrade(req, socket, head, (ws) => {
      let st = byHousehold.get(hid);
      if (!st) {
        st = { conns: new Set(), seq: h.seq, billing: h.billing_rev, member: h.member_rev };
        byHousehold.set(hid, st);
      }
      const conn: Conn = { ws, userId: user.id };
      st.conns.add(conn);
      ws.on('close', () => {
        const s = byHousehold.get(hid);
        if (!s) return;
        s.conns.delete(conn);
        if (s.conns.size === 0) byHousehold.delete(hid);
      });
      ws.on('error', () => {});
      ws.on('message', (msg) => {
        if (String(msg) === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
      });
      ws.send(JSON.stringify({ type: 'hello', cursor: h.seq }));
    });
  });
  timer = setInterval(poll, 150);
  timer.unref();
}

function poll(): void {
  if (byHousehold.size === 0) return;
  for (const [hid, st] of byHousehold) {
    let h: { seq: number; billing_rev: number; member_rev: number; deleted: number } | undefined;
    try {
      h = db().get('SELECT seq, billing_rev, member_rev, deleted FROM households WHERE id = ?', hid);
    } catch {
      continue;
    }
    if (!h || h.deleted) {
      for (const c of st.conns) c.ws.close(4404, 'household deleted');
      byHousehold.delete(hid);
      continue;
    }
    if (h.member_rev !== st.member) {
      st.member = h.member_rev;
      for (const c of [...st.conns]) {
        const ok = db().get('SELECT 1 FROM members m JOIN users u ON u.id = m.user_id WHERE m.hid = ? AND m.user_id = ? AND u.deleted = 0', hid, c.userId);
        if (!ok) {
          c.ws.close(4404, 'not a member');
          st.conns.delete(c);
        }
      }
    }
    if (h.seq !== st.seq) {
      st.seq = h.seq;
      const msg = JSON.stringify({ type: 'changes', cursor: h.seq });
      for (const c of st.conns) c.ws.send(msg);
    }
    if (h.billing_rev !== st.billing) {
      st.billing = h.billing_rev;
      const msg = JSON.stringify({ type: 'billing' });
      for (const c of st.conns) c.ws.send(msg);
    }
  }
}

/** close all live connections of a user (account deletion) */
export function closeUserConnections(userId: string): void {
  for (const st of byHousehold.values()) for (const c of [...st.conns]) if (c.userId === userId) c.ws.close(4401, 'user deleted');
}

export function stopLive(): void {
  if (timer) clearInterval(timer);
  timer = null;
  for (const st of byHousehold.values()) for (const c of st.conns) c.ws.terminate();
  byHousehold.clear();
  wss?.close();
  wss = null;
}
