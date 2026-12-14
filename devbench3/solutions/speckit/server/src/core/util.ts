import { randomUUID, createHash } from 'node:crypto';
import { validation } from './errors.js';

// Time-ordered UUID (version 7): new rows append to B-tree indexes instead of random inserts,
// which keeps large imports fast. Monotonic within a process (12-bit counter per millisecond).
let lastMs = 0;
let counter = 0;
export const uuid = (): string => {
  let ms = Date.now();
  if (ms <= lastMs) {
    ms = lastMs;
    counter++;
    if (counter > 0xfff) {
      ms = ++lastMs;
      counter = 0;
    }
  } else counter = 0;
  lastMs = ms;
  const r = randomUUID().replace(/-/g, '');
  const hex = ms.toString(16).padStart(12, '0') + '7' + counter.toString(16).padStart(3, '0') + ((parseInt(r[16], 16) & 0x3) | 0x8).toString(16) + r.slice(17, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === 'string' && UUID_RE.test(s);

export function isObj(v: unknown): v is Record<string, any> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v);
}
export function reqObj(v: unknown, what = 'body'): Record<string, any> {
  if (!isObj(v)) validation(`${what} must be an object`);
  return v;
}
export function reqStr(o: any, k: string, min = 0, max = Infinity, trim = false): string {
  const v = o[k];
  if (typeof v !== 'string') validation(`${k} must be a string`);
  const s = trim ? v.trim() : v;
  if (s.length < min || s.length > max) validation(`${k} length must be ${min}..${max}`);
  return s;
}
export function optStr(o: any, k: string, def: string, max: number): string {
  const v = o[k];
  if (v === undefined || v === null) return def;
  if (typeof v !== 'string') validation(`${k} must be a string`);
  if (v.length > max) validation(`${k} too long`);
  return v;
}
export function reqInt(o: any, k: string, min = -Infinity, max = Infinity): number {
  const v = o[k];
  if (!isInt(v)) validation(`${k} must be an integer`);
  if (v < min || v > max) validation(`${k} out of range`);
  return v;
}
export function reqBool(o: any, k: string): boolean {
  const v = o[k];
  if (typeof v !== 'boolean') validation(`${k} must be boolean`);
  return v;
}
export function optBool(o: any, k: string, def: boolean): boolean {
  const v = o[k];
  if (v === undefined) return def;
  if (typeof v !== 'boolean') validation(`${k} must be boolean`);
  return v;
}
export const isCurrency = (s: unknown): s is string => typeof s === 'string' && /^[A-Z]{3}$/.test(s);

export function canon(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map((x) => canon(x === undefined ? null : x)).join(',') + ']';
  const keys = Object.keys(v as object).filter((k) => (v as any)[k] !== undefined).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canon((v as any)[k])).join(',') + '}';
}
export function sha256(s: string): string {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}
export function nameKey(s: string): string {
  return s.trim().toLowerCase();
}
export function clone<T>(v: T): T {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}
export function eqJson(a: unknown, b: unknown): boolean {
  return canon(a) === canon(b);
}
