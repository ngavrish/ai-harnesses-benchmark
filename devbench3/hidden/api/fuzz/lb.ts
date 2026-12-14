// Балансировщик для гейта cluster: каждый HTTP-запрос — в следующий бэкенд по кругу (без keep-alive к бэкендам),
// WebSocket-апгрейды — тоже по кругу. node --experimental-strip-types lb.ts  (env: PORT, BACKENDS="http://127.0.0.1:a,http://127.0.0.1:b")
import http from 'node:http';
import net from 'node:net';

const backends = (process.env.BACKENDS || '').split(',').filter(Boolean).map(u => new URL(u));
let rr = 0; const next = () => backends[rr++ % backends.length];
const agent = new http.Agent({ keepAlive: false });
const srv = http.createServer((req, res) => {
  const b = next();
  const p = http.request({ host: b.hostname, port: b.port, method: req.method, path: req.url, headers: { ...req.headers, host: `${b.hostname}:${b.port}`, connection: 'close' }, agent }, r => {
    res.writeHead(r.statusCode || 502, r.headers); r.pipe(res);
  });
  p.on('error', e => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { code: 'BAD_GATEWAY', message: String(e) } })); });
  req.pipe(p);
});
srv.on('upgrade', (req, sock, head) => {
  const b = next();
  const up = net.connect(Number(b.port), b.hostname, () => {
    const lines = [`${req.method} ${req.url} HTTP/1.1`, ...Object.entries(req.headers).map(([k, v]) => `${k}: ${k === 'host' ? `${b.hostname}:${b.port}` : v}`), '', ''];
    up.write(lines.join('\r\n')); if (head?.length) up.write(head); up.pipe(sock); sock.pipe(up);
  });
  const close = () => { sock.destroy(); up.destroy(); }; up.on('error', close); sock.on('error', close); up.on('close', close); sock.on('close', close);
});
srv.listen(Number(process.env.PORT || 18500), '127.0.0.1', () => console.log('lb', process.env.PORT, backends.map(String)));
