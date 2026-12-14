import { randomBytes } from 'node:crypto';
import { invalid } from './errors.js';

export type Obj = Record<string, any>;

export const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
export const CURRENCY_RE = /^[A-Z]{3}$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_RE = /^\d{4}-\d{2}$/;

let lastMs = 0;
let ctr = 0;
/** RFC 9562 UUIDv7: time-ordered ids keep B-tree inserts local (fast bulk imports on large households). */
export function uuid(): string {
  const r = randomBytes(16);
  let ms = Date.now();
  if (ms <= lastMs) {
    ms = lastMs;
    ctr = (ctr + 1) & 0xfff;
    if (ctr === 0) ms = ++lastMs;
  } else {
    lastMs = ms;
    ctr = r[6] & 0x07;
  }
  r[0] = Math.floor(ms / 2 ** 40) & 0xff;
  r[1] = Math.floor(ms / 2 ** 32) & 0xff;
  r[2] = (ms >>> 24) & 0xff;
  r[3] = (ms >>> 16) & 0xff;
  r[4] = (ms >>> 8) & 0xff;
  r[5] = ms & 0xff;
  r[6] = 0x70 | ((ctr >> 8) & 0x0f);
  r[7] = ctr & 0xff;
  r[8] = (r[8] & 0x3f) | 0x80;
  const h = r.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function reqObj(v: unknown, what = 'body'): Obj {
  if (!isObj(v)) invalid(`${what} must be an object`);
  return v;
}

export function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v);
}

export function reqInt(v: unknown, name: string, min?: number, max?: number): number {
  if (!isInt(v)) invalid(`${name} must be an integer`);
  if (min !== undefined && v < min) invalid(`${name} must be >= ${min}`);
  if (max !== undefined && v > max) invalid(`${name} must be <= ${max}`);
  return v;
}

export function reqStr(v: unknown, name: string, min = 0, max = Infinity): string {
  if (typeof v !== 'string') invalid(`${name} must be a string`);
  if (v.length < min || v.length > max) invalid(`${name} length must be ${min}..${max}`);
  return v;
}

export function reqBool(v: unknown, name: string): boolean {
  if (typeof v !== 'boolean') invalid(`${name} must be a boolean`);
  return v;
}

export function optBool(v: unknown, name: string, def: boolean): boolean {
  if (v === undefined) return def;
  return reqBool(v, name);
}

export function reqName(v: unknown, name = 'name', max = 50): string {
  if (typeof v !== 'string') invalid(`${name} must be a string`);
  const t = v.trim();
  if (t.length < 1 || t.length > max) invalid(`${name} length must be 1..${max}`);
  return t;
}

export function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function reqDate(v: unknown, name = 'date'): string {
  if (!isValidDate(v)) invalid(`${name} must be a valid YYYY-MM-DD date`);
  return v;
}

export function optDate(v: unknown, name: string): string | null {
  if (v === undefined || v === null) return null;
  return reqDate(v, name);
}

export function isValidMonth(s: unknown): s is string {
  if (typeof s !== 'string' || !MONTH_RE.test(s)) return false;
  const m = +s.slice(5, 7);
  return m >= 1 && m <= 12;
}

export function reqMonth(v: unknown, name = 'month'): string {
  if (!isValidMonth(v)) invalid(`${name} must be YYYY-MM`);
  return v;
}

export function reqCurrency(v: unknown, name = 'currency'): string {
  if (typeof v !== 'string' || !CURRENCY_RE.test(v)) invalid(`${name} must be ^[A-Z]{3}$`);
  return v;
}

export function reqUuid(v: unknown, name = 'id'): string {
  if (typeof v !== 'string' || !UUID_RE.test(v)) invalid(`${name} must be a UUID`);
  return v;
}

export function reqIdStr(v: unknown, name = 'id'): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 200) invalid(`${name} must be a string id`);
  return v;
}

export function optNullStr(v: unknown, name: string, max: number): string | null {
  if (v === undefined || v === null) return null;
  return reqStr(v, name, 0, max);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function ymd(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
}

export function parseYmd(s: string): [number, number, number] {
  return [+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10)];
}

export function dateToDays(s: string): number {
  const [y, m, d] = parseYmd(s);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function daysToDate(n: number): string {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}

export function addDays(s: string, n: number): string {
  return daysToDate(dateToDays(s) + n);
}

/** add months keeping day of `anchorDay`, clamped to month end */
export function addMonthsClamp(s: string, months: number, anchorDay?: number): string {
  const [y, m, d] = parseYmd(s);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12), nm = (total % 12) + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return ymd(ny, nm, day);
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function lastDayOfMonth(month: string): string {
  const y = +month.slice(0, 4), m = +month.slice(5, 7);
  return ymd(y, m, daysInMonth(y, m));
}

export function addMonth(month: string, n: number): string {
  const y = +month.slice(0, 4), m = +month.slice(5, 7);
  const total = y * 12 + (m - 1) + n;
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${pad2((total % 12) + 1)}`;
}

export function monthDiff(a: string, b: string): number {
  return (+b.slice(0, 4) * 12 + +b.slice(5, 7)) - (+a.slice(0, 4) * 12 + +a.slice(5, 7));
}

export function isoWeekday(date: string): number {
  const d = new Date(dateToDays(date) * 86400000).getUTCDay();
  return d === 0 ? 7 : d;
}

export function isoWeek(date: string): string {
  const days = dateToDays(date);
  const wd = isoWeekday(date);
  const thursday = days - wd + 4;
  const ty = +daysToDate(thursday).slice(0, 4);
  const jan1 = dateToDays(`${String(ty).padStart(4, '0')}-01-01`);
  const week = Math.floor((thursday - jan1) / 7) + 1;
  return `${String(ty).padStart(4, '0')}-W${pad2(week)}`;
}

/** Decimal money string -> minor units. Returns null when not valid. */
export function parseMoney(s: string, allowNeg = true): number | null {
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(s.trim());
  if (!m) return null;
  if (m[1] && !allowNeg) return null;
  const frac = (m[3] ?? '').padEnd(2, '0');
  const v = Number(m[2]) * 100 + Number(frac);
  if (!Number.isSafeInteger(v)) return null;
  return m[1] ? -v : v;
}

export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : stableStringify(x))).join(',') + ']';
  const keys = Object.keys(v as Obj).filter((k) => (v as Obj)[k] !== undefined).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify((v as Obj)[k])).join(',') + '}';
}

export function deepEqual(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

export function clone<T>(v: T): T {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

export function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

import { createHash } from 'node:crypto';
export function sha256Hex(s: string): string {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}
