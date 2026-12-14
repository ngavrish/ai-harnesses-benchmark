import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { ApiError } from './errors.js';

export interface Req {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: IncomingHttpHeaders;
  body: any;
  rawBody: Buffer;
  params: Record<string, string>;
  userId: string;
  ip: string;
}

export interface Res {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  raw?: Buffer | string;
  stream?: (res: ServerResponse) => Promise<void>;
}

export type Handler = (req: Req) => Res | unknown | Promise<Res | unknown>;

export interface RouteOpts {
  auth?: boolean; // default true
  /** 'tx' (default for mutating): run inside a write transaction; 'async': handler manages transactions; 'read': read transaction */
  mode?: 'tx' | 'async' | 'read' | 'none';
  rateLimit?: boolean;
  idempotency?: boolean;
  status?: number; // default success status
}

export interface Route {
  method: string;
  re: RegExp;
  keys: string[];
  handler: Handler;
  opts: RouteOpts;
  pattern: string;
}

export const routes: Route[] = [];

export function route(method: string, pattern: string, handler: Handler, opts: RouteOpts = {}): void {
  const keys: string[] = [];
  const re = new RegExp(
    '^' +
      pattern.replace(/\/:([a-zA-Z]+)/g, (_m, k) => {
        keys.push(k);
        return '/([^/]+)';
      }) +
      '/?$',
  );
  routes.push({ method, re, keys, handler, opts, pattern });
}

export function matchRoute(method: string, path: string): { route: Route; params: Record<string, string> } | null {
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.re.exec(path);
    if (!m) continue;
    const params: Record<string, string> = {};
    r.keys.forEach((k, i) => {
      try {
        params[k] = decodeURIComponent(m[i + 1]);
      } catch {
        params[k] = m[i + 1];
      }
    });
    return { route: r, params };
  }
  return null;
}

export function isRes(v: unknown): v is Res {
  return typeof v === 'object' && v !== null && (v as any).__res === true;
}

export function res(status: number, body?: unknown, headers?: Record<string, string>): Res {
  return Object.assign({ status, body, headers }, { __res: true }) as Res;
}
export function rawRes(status: number, raw: Buffer | string, headers: Record<string, string>): Res {
  return Object.assign({ status, raw, headers }, { __res: true }) as Res;
}
export function streamRes(stream: (r: ServerResponse) => Promise<void>): Res {
  return Object.assign({ status: 200, stream }, { __res: true }) as Res;
}

export function errorBody(e: ApiError): unknown {
  return { error: { code: e.code, message: e.message, ...(e.extra ?? {}) } };
}

export function qstr(req: Req, k: string): string | undefined {
  const v = req.query.get(k);
  return v === null ? undefined : v;
}
