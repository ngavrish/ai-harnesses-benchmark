import { getMeta } from './db.js';

let offset = 0;
export const testClockEnabled = process.env.TEST_CLOCK === '1';

export function now(): number {
  return Date.now() + offset;
}
export function nowIso(): string {
  return new Date(now()).toISOString();
}
export function todayUtc(): string {
  return nowIso().slice(0, 10);
}
export function refreshClock(): void {
  if (!testClockEnabled) return;
  const v = getMeta('clock_offset');
  offset = v ? Number(v) : 0;
}
export function setOffsetLocal(o: number): void {
  offset = o;
}
