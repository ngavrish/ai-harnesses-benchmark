import http from 'node:http';
import { createHmac } from 'node:crypto';

export interface Fake {
  url: string;
  requests: Array<{ method: string; path: string; headers: http.IncomingHttpHeaders; body: any }>;
  handler: (req: { method: string; path: string; headers: http.IncomingHttpHeaders; body: any }, res: http.ServerResponse) => void;
  close(): Promise<void>;
}

export async function fakeServer(): Promise<Fake> {
  const f: Fake = {
    url: '',
    requests: [],
    handler: (_r, res) => {
      res.writeHead(404);
      res.end();
    },
    close: async () => {},
  };
  const srv = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body: any = raw;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {}
      const r = { method: req.method ?? 'GET', path: req.url ?? '/', headers: req.headers, body };
      f.requests.push(r);
      f.handler(r, res);
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const addr = srv.address() as any;
  f.url = `http://127.0.0.1:${addr.port}`;
  f.close = () => new Promise((r) => {
    srv.closeAllConnections();
    srv.close(() => r());
  });
  return f;
}

export function json(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

export function paybillSign(secret: string, body: string, t = Math.floor(Date.now() / 1000)): string {
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
}
