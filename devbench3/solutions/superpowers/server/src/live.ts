import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { App } from './app.js';
import { q } from './db.js';
import { authenticate } from './http/pipeline.js';

interface Sock {
  ws: WebSocket;
  hid: string;
  userId: string;
  gen: number;
  seq: number;
  billing: number;
}

const LIVE_RE = /^\/api\/households\/([^/]+)\/live\/?$/;

/** WebSocket live notifications. Each process polls households.seq / billing_rev every 200 ms for its own sockets. */
export class Live {
  private wss = new WebSocketServer({ noServer: true });
  private socks = new Set<Sock>();
  private timer?: NodeJS.Timeout;
  constructor(private app: App) {}

  /** Never throws: any failure (malformed URL, DB error, household vanished) rejects the upgrade instead of crashing. */
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const reject = (code: number, text: string) => {
      try {
        socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      } catch {}
      socket.destroy();
    };
    socket.on('error', () => socket.destroy());
    try {
      this.upgrade(req, socket, head, reject);
    } catch (e) {
      if (e instanceof TypeError && (e as NodeJS.ErrnoException).code === 'ERR_INVALID_URL') return reject(400, 'Bad Request');
      if (!this.app.closing) console.error('live upgrade failed', e);
      reject(500, 'Internal Server Error');
    }
  }

  private upgrade(req: IncomingMessage, socket: Duplex, head: Buffer, reject: (code: number, text: string) => void): void {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const m = LIVE_RE.exec(url.pathname);
    if (!m) return reject(404, 'Not Found');
    let hid: string;
    try {
      hid = decodeURIComponent(m[1]);
    } catch {
      return reject(404, 'Not Found');
    }
    const u = authenticate(this.app, url.searchParams.get('token') ?? undefined);
    if (!u) return reject(401, 'Unauthorized');
    const mem = q(this.app.db, 'SELECT 1 AS x FROM members WHERE hid = ? AND user_id = ?').get(hid, u.id);
    if (!mem) return reject(404, 'Not Found');
    const hh = q(this.app.db, 'SELECT seq, billing_rev FROM households WHERE id = ?').get(hid) as { seq: number; billing_rev: number } | undefined;
    if (!hh) return reject(404, 'Not Found');
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      const s: Sock = { ws, hid, userId: u.id, gen: u.token_gen, seq: hh.seq, billing: hh.billing_rev };
      this.socks.add(s);
      ws.on('close', () => this.socks.delete(s));
      ws.on('error', () => this.socks.delete(s));
    });
  }

  start(): void {
    this.timer = setInterval(() => {
      try {
        this.poll();
      } catch (e) {
        if (!this.app.closing) console.error('live poll failed', e);
      }
    }, 200);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    for (const s of this.socks) s.ws.terminate();
    this.socks.clear();
    this.wss.close();
  }

  poll(): void {
    if (this.socks.size === 0) return;
    const hids = [...new Set([...this.socks].map((s) => s.hid))];
    const users = [...new Set([...this.socks].map((s) => s.userId))];
    const db = this.app.db;
    const hh = new Map(
      (q(db, 'SELECT id, seq, billing_rev FROM households WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(hids)) as Array<{
        id: string;
        seq: number;
        billing_rev: number;
      }>).map((r) => [r.id, r]),
    );
    const members = new Set(
      (q(db, 'SELECT hid, user_id FROM members WHERE hid IN (SELECT value FROM json_each(?))').all(JSON.stringify(hids)) as Array<{
        hid: string;
        user_id: string;
      }>).map((r) => `${r.hid}|${r.user_id}`),
    );
    const gens = new Map(
      (q(db, 'SELECT id, token_gen FROM users WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(users)) as Array<{
        id: string;
        token_gen: number;
      }>).map((r) => [r.id, r.token_gen]),
    );
    for (const s of [...this.socks]) {
      if (s.ws.readyState !== WebSocket.OPEN) continue;
      const h = hh.get(s.hid);
      if (!gens.has(s.userId) || gens.get(s.userId) !== s.gen) {
        this.close(s, 4401);
        continue;
      }
      if (!h || !members.has(`${s.hid}|${s.userId}`)) {
        this.close(s, 4404);
        continue;
      }
      if (h.seq > s.seq) {
        s.seq = h.seq;
        s.ws.send(JSON.stringify({ type: 'changes', cursor: h.seq }));
      }
      if (h.billing_rev > s.billing) {
        s.billing = h.billing_rev;
        s.ws.send(JSON.stringify({ type: 'billing' }));
      }
    }
  }

  private close(s: Sock, code: number): void {
    this.socks.delete(s);
    try {
      s.ws.close(code);
    } catch {}
  }

  /** Close this process's sockets of a removed member (other processes notice within one poll). */
  closeMember(hid: string, userId: string): void {
    for (const s of [...this.socks]) if (s.hid === hid && s.userId === userId) this.close(s, 4404);
  }

  /** Close all sockets of a user (deleted user / revoked tokens). */
  closeUser(userId: string): void {
    for (const s of [...this.socks]) if (s.userId === userId) this.close(s, 4401);
  }
}
