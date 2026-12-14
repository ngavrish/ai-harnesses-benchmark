// Независимая модель CHANGE3.md §1–§3 (точные дроби на BigInt) — для сверки графиков.
export type Fr = { n: bigint; d: bigint };
const g = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a || 1n; };
export const fr = (n: bigint, d = 1n): Fr => { if (d < 0n) { n = -n; d = -d; } const k = g(n, d); return { n: n / k, d: d / k }; };
export const R = (x: Fr): number => { const neg = x.n < 0n; const a = neg ? -x.n : x.n; let q = a / x.d; if ((a - q * x.d) * 2n >= x.d) q++; return Number(neg ? -q : q); };
export const rate = (s: string): Fr => { const [a, b = ''] = s.split('.'); return fr(BigInt(a + b.padEnd(4, '0')), 12000000n); };
export function pv(P: number, s: string, m: number): number {
  const r = rate(s); if (r.n === 0n) return P * m;
  // Σ_{i=1..m} q^i = q(1 − q^m)/(1 − q), q = 1/(1+r) = d/(d+n)
  const D = r.d, N = r.d + r.n, Qm = D ** BigInt(m), Nm = N ** BigInt(m);
  return R(fr(BigInt(P) * D * (Nm - Qm), Nm * (N - D)));
}
const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export function dplus(s: string, k: number) { const [y, mo, d] = s.split('-').map(Number); const t = y * 12 + mo - 1 + k; const Y = Math.floor(t / 12), M = t % 12 + 1; return `${Y}-${String(M).padStart(2, '0')}-${String(Math.min(d, dim(Y, M))).padStart(2, '0')}`; }
export type Mod = { j: number; payment: number; annualRate: string; termMonths: number; liability: number; adj: number };
export function schedule(start: string, term: number, P: number, ann: string, L0: number, rou: number, mods: Mod[]) {
  const segs = [{ s: 1, n: term, L: L0, r: rate(ann), P, adj: 0 }, ...mods.map(m => ({ s: m.j + 1, n: m.termMonths, L: m.liability, r: rate(m.annualRate), P: m.payment, adj: m.adj }))];
  const rows: any[] = []; let ca = rou;
  segs.forEach((sg, i) => { const end = i + 1 < segs.length ? segs[i + 1].s - 1 : sg.n; let op = sg.L; if (i > 0) ca += sg.adj; const base = ca, m = sg.n - sg.s + 1;
    for (let k = sg.s; k <= end; k++) { const I = R(fr(BigInt(op) * sg.r.n, sg.r.d)); const pay = k === sg.n ? op + I : Math.min(sg.P, op + I); const cl = op + I - pay; const t = k - sg.s + 1;
      const dep = R(fr(BigInt(base) * BigInt(t), BigInt(m))) - R(fr(BigInt(base) * BigInt(t - 1), BigInt(m))); ca -= dep;
      rows.push({ n: k, date: dplus(start, k), opening: op, interest: I, payment: pay, principal: pay - I, closing: cl, depreciation: dep }); op = cl; } });
  return rows;
}
