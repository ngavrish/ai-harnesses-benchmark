import { createServer, type IncomingMessage, type Server } from 'node:http';

export interface MockReq { method: string; path: string; headers: IncomingMessage['headers']; body: any; raw: string }
export type MockHandler = (r: MockReq) => { status?: number; body?: unknown; headers?: Record<string, string>; destroy?: boolean } | Promise<{ status?: number; body?: unknown; headers?: Record<string, string>; destroy?: boolean }>;

export class Mock {
  server!: Server;
  url = '';
  calls: MockReq[] = [];
  constructor(public handler: MockHandler) {}
  async start(): Promise<this> {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', async () => {
        const raw = Buffer.concat(chunks).toString();
        let body: any = null;
        try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
        const r: MockReq = { method: req.method!, path: req.url!, headers: req.headers, body, raw };
        this.calls.push(r);
        const out = await this.handler(r);
        if (out.destroy) { req.socket.destroy(); return; }
        res.writeHead(out.status ?? 200, { 'Content-Type': 'application/json', ...(out.headers ?? {}) });
        res.end(out.body === undefined ? '' : JSON.stringify(out.body));
      });
    });
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    const a = this.server.address() as { port: number };
    this.url = `http://127.0.0.1:${a.port}`;
    return this;
  }
  stop(): Promise<void> {
    this.server.closeAllConnections();
    return new Promise((r) => this.server.close(() => r()));
  }
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until<T>(fn: () => Promise<T | undefined | false> | T | undefined | false, ms = 8000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const x = await fn();
    if (x) return x;
    if (Date.now() > end) throw new Error('timeout waiting for condition');
    await sleep(50);
  }
}
