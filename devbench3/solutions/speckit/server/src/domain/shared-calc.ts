import type { Ctx } from '../core/ctx.js';
import { all } from '../core/db.js';
import { validation } from '../core/errors.js';
import { isInt, isObj } from '../core/util.js';
import { Rat } from '../core/money.js';

function distribute(amount: number, weights: Rat[]): number[] {
  const total = weights.reduce((a, w) => a.add(w), new Rat(0n));
  const exact = weights.map((w) => new Rat(BigInt(amount)).mul(w).div(total));
  const shares = exact.map((e) => Number(e.floor()));
  let rest = amount - shares.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, frac: e.sub(e.floor()) }))
    .sort((a, b) => b.frac.cmp(a.frac) || a.i - b.i);
  for (let k = 0; rest > 0 && order.length; k = (k + 1) % order.length, rest--) shares[order[k].i] += 1;
  return shares;
}

export function normalizeShared(ctx: Ctx, s: any, tx: any): any {
  if (!isObj(s)) validation('shared must be an object');
  if (tx.type !== 'expense') validation('shared only for expense');
  const members = new Map(all<{ user_id: string; role: string }>('SELECT user_id, role FROM members WHERE hid = ?', ctx.hid).map((m) => [m.user_id, m.role]));
  if (typeof s.paidBy !== 'string' || !members.has(s.paidBy) || members.get(s.paidBy) === 'viewer') validation('paidBy must be a non-viewer member');
  if (!['equal', 'exact', 'percent', 'weights'].includes(s.mode)) validation('mode invalid');
  if (!Array.isArray(s.parts) || s.parts.length < 1 || s.parts.length > 10) validation('parts must have 1-10 items');
  const seen = new Set<string>();
  for (const p of s.parts) {
    if (!isObj(p) || typeof p.userId !== 'string' || !members.has(p.userId)) validation('part userId must be a member');
    if (seen.has(p.userId)) validation('duplicate userId in parts');
    seen.add(p.userId);
  }
  const amount = tx.amount as number;
  let shares: number[];
  const parts = s.parts as any[];
  if (s.mode === 'equal') {
    if (parts.some((p) => p.value !== undefined && p.value !== null)) validation('equal parts have no value');
    const k = parts.length;
    const base = Math.floor(amount / k);
    let rest = amount - base * k;
    shares = parts.map(() => base + (rest-- > 0 ? 1 : 0));
  } else if (s.mode === 'exact') {
    if (parts.some((p) => !isInt(p.value) || p.value < 0)) validation('exact values must be integers >= 0');
    if (parts.reduce((a, p) => a + p.value, 0) !== amount) validation('exact values must sum to amount');
    shares = parts.map((p) => p.value);
  } else if (s.mode === 'percent') {
    const vals = parts.map((p) => {
      if (typeof p.value !== 'number' || !Number.isFinite(p.value) || p.value <= 0) validation('percent must be > 0');
      const str = String(p.value);
      if (!/^\d+(\.\d{1,2})?$/.test(str)) validation('percent max 2 decimals');
      return Rat.parse(str);
    });
    if (vals.reduce((a, v) => a.add(v), new Rat(0n)).cmp(100) !== 0) validation('percents must sum to 100');
    shares = distribute(amount, vals);
  } else {
    if (parts.some((p) => !isInt(p.value) || p.value <= 0)) validation('weights must be positive integers');
    shares = distribute(amount, parts.map((p) => new Rat(BigInt(p.value))));
  }
  return {
    paidBy: s.paidBy,
    mode: s.mode,
    parts: parts.map((p, i) => (s.mode === 'equal' ? { userId: p.userId, share: shares[i] } : { userId: p.userId, value: p.value, share: shares[i] })),
  };
}
