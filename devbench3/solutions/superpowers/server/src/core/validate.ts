import { validation } from '../errors.js';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isObj(v: unknown): v is Record<string, any> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function requireObj(v: unknown, what = 'body'): Record<string, any> {
  if (!isObj(v)) throw validation(`${what} must be an object`);
  return v;
}

/** Trimmed string with length in [min,max] after trim. */
export function reqName(v: unknown, field: string, min = 1, max = 50): string {
  if (typeof v !== 'string') throw validation(`${field} must be a string`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw validation(`${field} must be ${min}-${max} characters`);
  return s;
}

/** Optional (untrimmed) string with max length; undefined/null → default. */
export function optStr(v: unknown, field: string, max: number, dflt = ''): string {
  if (v === undefined || v === null) return dflt;
  if (typeof v !== 'string') throw validation(`${field} must be a string`);
  if (v.length > max) throw validation(`${field} must be at most ${max} characters`);
  return v;
}

export function reqInt(v: unknown, field: string, min = -Number.MAX_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) throw validation(`${field} must be an integer`);
  if (v < min || v > max) throw validation(`${field} out of range`);
  return v;
}

export function reqBool(v: unknown, field: string): boolean {
  if (typeof v !== 'boolean') throw validation(`${field} must be a boolean`);
  return v;
}

export function reqIdStr(v: unknown, field: string): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 200) throw validation(`${field} must be an id string`);
  return v;
}

export function isCurrency(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Z]{3}$/.test(v);
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => deepEqual(x, bb[i]));
  }
  const ka = Object.keys(a as object).filter((k) => (a as any)[k] !== undefined);
  const kb = Object.keys(b as object).filter((k) => (b as any)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual((a as any)[k], (b as any)[k]));
}
