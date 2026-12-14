import type { Role } from '../core/registry.js';
import type { Ctx } from './context.js';

export interface RouteOpts {
  /** require Bearer token (default true) */
  auth?: boolean;
  /** minimal household role for /api/households/:hid/... routes (default 'viewer'); 'owner' ⇒ 403 for others */
  minRole?: Role;
  /** count towards per-user RATE_LIMIT (default true) */
  rateLimit?: boolean;
  /** accept Idempotency-Key on non-GET (default true) */
  idempotency?: boolean;
  /** load household + membership for :hid (default true when the pattern has :hid) */
  household?: boolean;
  /** max request body bytes (default 50 MB) */
  maxBody?: number;
}

export type Handler = (ctx: Ctx) => unknown | Promise<unknown>;

export interface Route {
  method: string;
  pattern: string;
  parts: string[];
  nParams: number;
  handler: Handler;
  opts: RouteOpts;
}

export class Reply {
  constructor(
    public status: number,
    public body?: unknown,
    public headers: Record<string, string> = {},
  ) {}
}

export const reply = (status: number, body?: unknown, headers?: Record<string, string>): Reply => new Reply(status, body, headers);
export const created = (body: unknown): Reply => new Reply(201, body);
export const noContent = (): Reply => new Reply(204);
/** Return from a handler that already wrote to ctx.res (SSE, streaming). */
export const HANDLED = Symbol('handled');

export class Router {
  routes: Route[] = [];
  add(method: string, pattern: string, handler: Handler, opts: RouteOpts = {}): this {
    const parts = pattern.split('/').filter(Boolean);
    this.routes.push({ method: method.toUpperCase(), pattern, parts, nParams: parts.filter((p) => p.startsWith(':')).length, handler, opts });
    return this;
  }
  get(p: string, h: Handler, o?: RouteOpts): this {
    return this.add('GET', p, h, o);
  }
  post(p: string, h: Handler, o?: RouteOpts): this {
    return this.add('POST', p, h, o);
  }
  put(p: string, h: Handler, o?: RouteOpts): this {
    return this.add('PUT', p, h, o);
  }
  patch(p: string, h: Handler, o?: RouteOpts): this {
    return this.add('PATCH', p, h, o);
  }
  delete(p: string, h: Handler, o?: RouteOpts): this {
    return this.add('DELETE', p, h, o);
  }
  /** Best match: fewest params among routes matching method+path. */
  match(method: string, path: string): { route: Route; params: Record<string, string> } | null {
    const segs = path.split('/').filter(Boolean);
    let best: { route: Route; params: Record<string, string> } | null = null;
    for (const r of this.routes) {
      if (r.method !== method || r.parts.length !== segs.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < segs.length; i++) {
        const p = r.parts[i];
        if (p.startsWith(':')) {
          try {
            params[p.slice(1)] = decodeURIComponent(segs[i]);
          } catch {
            ok = false;
            break;
          }
        } else if (p !== segs[i]) {
          ok = false;
          break;
        }
      }
      if (ok && (!best || r.nParams < best.route.nParams)) best = { route: r, params };
    }
    return best;
  }
}
