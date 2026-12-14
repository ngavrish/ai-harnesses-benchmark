import type { IncomingMessage, ServerResponse } from 'node:http';
import type { App } from '../app.js';
import { q, writeTx } from '../db.js';
import { forbidden, notFound } from '../errors.js';
import type { AuditSource, HouseholdRow, MemberRow, ReadCtx, Role, WriteCtx } from '../core/registry.js';

export interface UserRow {
  id: string;
  email: string;
  pw: string;
  token_gen: number;
  created_at: string;
}

const RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };

export function roleAtLeast(role: Role | null | undefined, min: Role): boolean {
  return !!role && RANK[role] >= RANK[min];
}

export function loadHousehold(app: App, hid: string): HouseholdRow | undefined {
  return q(app.db, 'SELECT * FROM households WHERE id = ?').get(hid) as HouseholdRow | undefined;
}

export function loadMember(app: App, hid: string, userId: string): MemberRow | undefined {
  return q(app.db, 'SELECT * FROM members WHERE hid = ? AND user_id = ?').get(hid, userId) as MemberRow | undefined;
}

/** Per-request context. */
export class Ctx {
  params: Record<string, string> = {};
  query: Record<string, string> = {};
  body: any = undefined;
  rawBody: Buffer = Buffer.alloc(0);
  user?: UserRow;
  hh?: HouseholdRow;
  member?: MemberRow;
  idemKey?: string;
  constructor(
    public app: App,
    public req: IncomingMessage,
    public res: ServerResponse,
    public method: string,
    public path: string,
  ) {}

  get ip(): string {
    return this.req.socket.remoteAddress ?? '';
  }
  get role(): Role | null {
    return this.member?.role ?? null;
  }
  get hid(): string {
    if (!this.hh) throw notFound('household not found');
    return this.hh.id;
  }
  header(name: string): string | undefined {
    const v = this.req.headers[name.toLowerCase()];
    return Array.isArray(v) ? v[0] : v;
  }
  requireRole(min: Role): void {
    if (!roleAtLeast(this.role, min)) throw forbidden();
  }
  /** Read context for the current household (with member ⇒ ACCESS restrictions apply). */
  rc(): ReadCtx {
    if (!this.hh) throw notFound('household not found');
    return {
      app: this.app,
      db: this.app.db,
      hid: this.hh.id,
      hh: this.hh,
      userId: this.user?.id ?? null,
      role: this.role,
      member: this.member,
      now: this.app.clock.now(),
    };
  }
  /**
   * Runs fn inside writeTx with a fresh WriteCtx (household + member re-read inside the tx).
   * Throws NOT_FOUND if the user stopped being a member meanwhile.
   */
  write<T>(fn: (c: WriteCtx) => T, source: AuditSource = 'rest'): T {
    const hid = this.hid;
    return writeTx(this.app.db, () => {
      const hh = loadHousehold(this.app, hid);
      if (!hh) throw notFound('household not found');
      let member: MemberRow | undefined;
      if (this.user) {
        member = loadMember(this.app, hid, this.user.id);
        if (!member) throw notFound('household not found');
        this.member = member;
      }
      this.hh = hh;
      const c: WriteCtx = {
        app: this.app,
        db: this.app.db,
        hid,
        hh,
        userId: this.user?.id ?? null,
        role: member?.role ?? null,
        member,
        now: this.app.clock.now(),
        actor: this.user?.id ?? 'system',
        source,
      };
      return fn(c);
    });
  }
}

/** WriteCtx for background jobs (actor 'system', no access restrictions). Call inside writeTx. */
export function systemCtx(app: App, hid: string, source: AuditSource): WriteCtx {
  const hh = loadHousehold(app, hid);
  if (!hh) throw notFound('household not found');
  return { app, db: app.db, hid, hh, userId: null, role: null, member: undefined, now: app.clock.now(), actor: 'system', source };
}
