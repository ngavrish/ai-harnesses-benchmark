import { createHash, randomUUID } from 'node:crypto';

export const STATUS: Record<string, number> = {
  VALIDATION: 400,
  BAD_SIGNATURE: 400,
  BANK_ERROR: 400,
  UNAUTHORIZED: 401,
  PLAN_LIMIT: 402,
  PLAN_REQUIRED: 402,
  FORBIDDEN: 403,
  SELF_APPROVAL: 403,
  NOT_FOUND: 404,
  NOT_RETRYABLE: 409,
  RESYNC_REQUIRED: 410,
  PRECONDITION_FAILED: 412,
  TOO_LARGE: 413,
  QUOTA_EXCEEDED: 413,
  RATE_MISSING: 422,
  PRICE_MISSING: 422,
  IDEMPOTENCY_MISMATCH: 422,
  RECONCILE_MISMATCH: 422,
  UNSUPPORTED_YEAR: 422,
  UNSUPPORTED: 422,
  SIREN_INVALID: 422,
  UNBALANCED: 422,
  YEAR_OPEN: 422,
  CONSOLIDATION_MISMATCH: 422,
  JURISDICTION_REQUIRED: 422,
  OUTSIDE_HOURS: 422,
  TOO_SOON: 422,
  ACCOUNT_NOT_LEAF: 422,
  INSUFFICIENT_PROFIT: 422,
  NO_OWNERS: 422,
  NOT_YEAR_END: 422,
  RESIDENCE_REQUIRED: 422,
  RATE_LIMITED: 429,
  ASSISTANT_UNAVAILABLE: 503,
};

export class ApiError extends Error {
  constructor(
    public code: string,
    message?: string,
    public extra: Record<string, unknown> = {},
    public status = STATUS[code] ?? 409,
  ) {
    super(message ?? code);
  }
}

export function fail(code: string, message?: string, extra?: Record<string, unknown>): never {
  throw new ApiError(code, message, extra);
}

export function v(message: string): never {
  return fail('VALIDATION', message);
}

export const uuid = (): string => randomUUID();
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === 'string' && UUID_RE.test(s);

export const sha256 = (s: string | Buffer): string => createHash('sha256').update(s).digest('hex');

export function canon(x: unknown): string {
  if (x === null || typeof x !== 'object') return JSON.stringify(x) ?? 'null';
  if (Array.isArray(x)) return '[' + x.map(canon).join(',') + ']';
  const keys = Object.keys(x as object)
    .filter((k) => (x as any)[k] !== undefined)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canon((x as any)[k])).join(',') + '}';
}

export const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
export const deepEqual = (a: unknown, b: unknown): boolean => canon(a) === canon(b);

// ---------- type checks ----------
export const isObj = (x: unknown): x is Record<string, any> => typeof x === 'object' && x !== null && !Array.isArray(x);
export const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);
export const isStr = (x: unknown): x is string => typeof x === 'string';
export const isBool = (x: unknown): x is boolean => typeof x === 'boolean';

export function reqStr(o: any, k: string, min: number, max: number, trim = true): string {
  const s = o?.[k];
  if (!isStr(s)) v(`${k} must be a string`);
  const t = trim ? s.trim() : s;
  if (t.length < min || t.length > max) v(`${k} length must be ${min}..${max}`);
  return t;
}
export function optStr(o: any, k: string, max: number, def = ''): string {
  const s = o?.[k];
  if (s === undefined || s === null) return def;
  if (!isStr(s)) v(`${k} must be a string`);
  if (s.length > max) v(`${k} too long`);
  return s;
}
export function reqInt(o: any, k: string, min = -Infinity, max = Infinity): number {
  const n = o?.[k];
  if (!isInt(n)) v(`${k} must be an integer`);
  if (n < min || n > max) v(`${k} out of range`);
  return n;
}
export function optBool(o: any, k: string, def: boolean): boolean {
  const b = o?.[k];
  if (b === undefined) return def;
  if (!isBool(b)) v(`${k} must be boolean`);
  return b;
}

// ---------- dates ----------
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;

export function isDate(s: unknown): s is string {
  if (!isStr(s)) return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}
export function isMonth(s: unknown): s is string {
  if (!isStr(s)) return false;
  const m = MONTH_RE.exec(s);
  return !!m && +m[2] >= 1 && +m[2] <= 12;
}
export function reqDate(o: any, k: string): string {
  const s = o?.[k];
  if (!isDate(s)) v(`${k} must be a date YYYY-MM-DD`);
  return s;
}
export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
export const pad = (n: number, w = 2): string => String(n).padStart(w, '0');
export function dateToDays(d: string): number {
  return Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000);
}
export function daysToDate(n: number): string {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}
export const addDays = (d: string, n: number): string => daysToDate(dateToDays(d) + n);
export function addMonthsClamp(d: string, n: number, day = +d.slice(8, 10)): string {
  let y = +d.slice(0, 4);
  let m = +d.slice(5, 7) + n;
  y += Math.floor((m - 1) / 12);
  m = ((((m - 1) % 12) + 12) % 12) + 1;
  return `${pad(y, 4)}-${pad(m)}-${pad(Math.min(day, daysInMonth(y, m)))}`;
}
export function monthAdd(mo: string, n: number): string {
  return addMonthsClamp(mo + '-01', n).slice(0, 7);
}
export function monthDiff(a: string, b: string): number {
  return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
}
export const lastDay = (mo: string): string => `${mo}-${pad(daysInMonth(+mo.slice(0, 4), +mo.slice(5, 7)))}`;
export function isoWeekday(d: string): number {
  const w = new Date(d + 'T00:00:00Z').getUTCDay();
  return w === 0 ? 7 : w;
}
export function isoWeek(d: string): string {
  const days = dateToDays(d);
  const wd = isoWeekday(d);
  const thursday = days - wd + 4;
  const ty = +daysToDate(thursday).slice(0, 4);
  const jan1 = dateToDays(`${ty}-01-01`);
  const wk = Math.floor((thursday - jan1) / 7) + 1;
  return `${ty}-W${pad(wk)}`;
}

/** Local date in IANA zone for an instant (ms). */
export function zoneDate(ms: number, tz: string): string {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  return f.format(new Date(ms));
}
export function isValidZone(tz: unknown): tz is string {
  if (!isStr(tz) || !tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
/** Offset (ms) of zone at instant: local - utc. */
export function zoneOffset(ms: number, tz: string): number {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(ms))) if (x.type !== 'literal') p[x.type] = +x.value;
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  return local - Math.floor(ms / 1000) * 1000;
}
/** Local wall time ("YYYY-MM-DDTHH:MM") in zone -> UTC ms. Gap: shift forward; overlap: earlier. */
export function localToUtc(local: string, tz: string): number {
  const wall = Date.parse(local + ':00Z');
  const candidates = new Set<number>();
  for (const probe of [wall - 86400000, wall, wall + 86400000]) {
    const off = zoneOffset(probe, tz);
    candidates.add(off);
  }
  const ok: number[] = [];
  for (const off of candidates) {
    const t = wall - off;
    if (zoneOffset(t, tz) === off) ok.push(t);
  }
  if (ok.length) return Math.min(...ok);
  // gap: use offset before the transition, i.e. shift forward by the jump
  const before = zoneOffset(wall - 86400000 / 2, tz);
  const after = zoneOffset(wall + 86400000 / 2, tz);
  const offBefore = Math.min(before, after);
  return wall - offBefore;
}
export function utcToLocal(ms: number, tz: string): string {
  return new Date(ms + zoneOffset(ms, tz)).toISOString().slice(0, 16);
}

// ---------- exact numbers ----------
export const absB = (x: bigint): bigint => (x < 0n ? -x : x);
/** round(n/d) half away from zero */
export function divRound(n: bigint, d: bigint): bigint {
  if (d < 0n) { n = -n; d = -d; }
  const q = absB(n) / d;
  const r = absB(n) % d;
  const res = r * 2n >= d ? q + 1n : q;
  return n < 0n ? -res : res;
}
/** round half up (toward +inf) */
export function divRoundUp(n: bigint, d: bigint): bigint {
  if (d < 0n) { n = -n; d = -d; }
  return floorDiv(2n * n + d, 2n * d);
}
export function floorDiv(n: bigint, d: bigint): bigint {
  if (d < 0n) { n = -n; d = -d; }
  const q = n / d;
  return n % d !== 0n && n < 0n ? q - 1n : q;
}
/** Parse decimal string to scaled bigint. Returns null if invalid. */
export function parseDec(s: string, scale: number, allowNeg = false): bigint | null {
  const re = allowNeg ? /^(-)?(\d+)(?:\.(\d+))?$/ : /^()(\d+)(?:\.(\d+))?$/;
  const m = re.exec(s);
  if (!m) return null;
  const frac = m[3] ?? '';
  if (frac.length > scale) return null;
  const val = BigInt(m[2] + frac.padEnd(scale, '0'));
  return m[1] ? -val : val;
}
export function fmtDec(x: bigint, scale: number): string {
  const neg = x < 0n;
  const s = absB(x).toString().padStart(scale + 1, '0');
  const r = scale ? s.slice(0, -scale) + '.' + s.slice(-scale) : s;
  return (neg ? '-' : '') + r;
}
/** amount * rate(micro) /1e6, half away from zero */
export const convert = (amount: number, rateMicro: bigint): number => Number(divRound(BigInt(amount) * rateMicro, 1000000n));

export class Q {
  n: bigint;
  d: bigint;
  constructor(n: bigint | number, d: bigint | number = 1n) {
    let N = BigInt(n), D = BigInt(d);
    if (D < 0n) { N = -N; D = -D; }
    const g = gcd(absB(N), D) || 1n;
    this.n = N / g;
    this.d = D / g;
  }
  static dec(s: string): Q {
    const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s)!;
    const frac = m[3] ?? '';
    const q = new Q(BigInt(m[2] + frac), 10n ** BigInt(frac.length));
    return m[1] ? q.neg() : q;
  }
  add(o: Q | number): Q { const b = toQ(o); return new Q(this.n * b.d + b.n * this.d, this.d * b.d); }
  sub(o: Q | number): Q { const b = toQ(o); return new Q(this.n * b.d - b.n * this.d, this.d * b.d); }
  mul(o: Q | number): Q { const b = toQ(o); return new Q(this.n * b.n, this.d * b.d); }
  div(o: Q | number): Q { const b = toQ(o); return new Q(this.n * b.d, this.d * b.n); }
  neg(): Q { return new Q(-this.n, this.d); }
  pow(k: number): Q { let r = new Q(1); for (let i = 0; i < k; i++) r = r.mul(this); return r; }
  cmp(o: Q | number): number { const b = toQ(o); const x = this.n * b.d - b.n * this.d; return x < 0n ? -1 : x > 0n ? 1 : 0; }
  isZero(): boolean { return this.n === 0n; }
  /** half away from zero */
  round(): bigint { return divRound(this.n, this.d); }
  roundUp(): bigint { return divRoundUp(this.n, this.d); }
  floor(): bigint { return floorDiv(this.n, this.d); }
  toFixed(scale: number, mode: 'away' | 'up' = 'away'): string {
    const k = 10n ** BigInt(scale);
    const scaled = mode === 'away' ? divRound(this.n * k, this.d) : divRoundUp(this.n * k, this.d);
    return fmtDec(scaled, scale);
  }
  toNumber(): number { return Number(this.n) / Number(this.d); }
}
const toQ = (x: Q | number): Q => (x instanceof Q ? x : new Q(BigInt(x)));
function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** IRR via bisection on [-0.99, 10], 200 iterations; flows [{days, amount}] */
export function irr(flows: { t: number; a: number }[]): string | null {
  const nz = flows.filter((f) => f.a !== 0);
  if (nz.length < 2) return null;
  const t0 = Math.min(...nz.map((f) => f.t));
  const npv = (r: number) => nz.reduce((s, f) => s + f.a / Math.pow(1 + r, (f.t - t0) / 365), 0);
  let lo = -0.99, hi = 10;
  let flo = npv(lo);
  const fhi = npv(hi);
  if (Math.sign(flo) === Math.sign(fhi) || flo === 0 || fhi === 0) {
    if (flo === 0) return fmtRate(lo);
    if (fhi === 0) return fmtRate(hi);
    return null;
  }
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid);
    if (fm === 0) { lo = hi = mid; break; }
    if (Math.sign(fm) === Math.sign(flo)) { lo = mid; flo = fm; } else hi = mid;
  }
  return fmtRate((lo + hi) / 2);
}
function fmtRate(r: number): string {
  const x = Math.round(Math.abs(r) * 10000 + 1e-9) * Math.sign(r);
  return (x / 10000).toFixed(4) === '-0.0000' ? '0.0000' : (x / 10000).toFixed(4);
}

export function parseMoneyInput(s: string): number | null {
  const x = parseDec(s, 2, true);
  return x === null ? null : Number(x);
}
