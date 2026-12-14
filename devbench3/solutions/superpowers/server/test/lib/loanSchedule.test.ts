import { describe, it, expect } from 'vitest';
import { loanSchedule, loanBalanceAt, annuity, addMonthsClamped, type LoanInput } from '../../src/lib/loanSchedule.js';
import { Q } from '../../src/lib/rational.js';

const base: LoanInput = {
  principal: 100000,
  annualRate: '12',
  termMonths: 12,
  firstPaymentDate: '2024-01-15',
  extra: [],
  rateChanges: [],
};

describe('addMonthsClamped', () => {
  it('clamps to month end', () => {
    expect(addMonthsClamped('2024-01-31', 0)).toBe('2024-01-31');
    expect(addMonthsClamped('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonthsClamped('2024-01-31', 2)).toBe('2024-03-31');
    expect(addMonthsClamped('2023-01-31', 1)).toBe('2023-02-28');
    expect(addMonthsClamped('2024-11-30', 3)).toBe('2025-02-28');
    expect(addMonthsClamped('2024-12-15', 12)).toBe('2025-12-15');
  });
});

describe('annuity', () => {
  it('r > 0: 100000 @ 1%/month over 12 → 8885 (8884.88)', () => {
    expect(annuity(100000n, Q('0.01'), 12)).toBe(8885n);
  });
  it('r = 0: B/m rounded half up', () => {
    expect(annuity(1000n, Q(0), 3)).toBe(333n);
    expect(annuity(1001n, Q(0), 2)).toBe(501n); // 500.5 → 501
  });
});

describe('loanSchedule', () => {
  it('standard annuity 100000 @ 12% over 12 months', () => {
    const s = loanSchedule(base);
    expect(s.payment).toBe(8885);
    expect(s.rows).toHaveLength(12);
    expect(s.rows[0]).toEqual({ n: 1, date: '2024-01-15', payment: 8885, interest: 1000, principal: 7885, extra: 0, balance: 92115 });
    // 92115 × 0.01 = 921.15 → 921
    expect(s.rows[1]).toEqual({ n: 2, date: '2024-02-15', payment: 8885, interest: 921, principal: 7964, extra: 0, balance: 84151 });
    const last = s.rows[11];
    expect(last.balance).toBe(0);
    expect(last.date).toBe('2024-12-15');
    expect(s.payoffDate).toBe('2024-12-15');
    const sumPrincipal = s.rows.reduce((a, r) => a + r.principal + r.extra, 0);
    expect(sumPrincipal).toBe(100000);
    expect(s.totalInterest).toBe(s.rows.reduce((a, r) => a + r.interest, 0));
    expect(s.totalPaid).toBe(100000 + s.totalInterest);
    // Check balance chain consistency
    let b = 100000;
    for (const r of s.rows) {
      expect(BigInt(r.interest)).toBe(Q(b).mul('0.01').roundHalfUp());
      b = b + r.interest - r.payment - r.extra;
      expect(r.balance).toBe(b);
    }
    // last payment = B + I
    expect(last.payment).toBe(s.rows[10].balance + last.interest);
  });

  it('zero rate: equal payments, last absorbs remainder', () => {
    const s = loanSchedule({ ...base, principal: 1000, annualRate: '0', termMonths: 3 });
    expect(s.payment).toBe(333);
    expect(s.rows.map((r) => r.payment)).toEqual([333, 333, 334]);
    expect(s.totalInterest).toBe(0);
    expect(s.totalPaid).toBe(1000);
  });

  it('rate change recomputes annuity over remaining term', () => {
    const s = loanSchedule({
      ...base,
      principal: 120000,
      annualRate: '0',
      termMonths: 12,
      rateChanges: [{ date: '2024-07-01', annualRate: '12' }],
    });
    expect(s.payment).toBe(10000);
    expect(s.rows[5]).toMatchObject({ n: 6, payment: 10000, interest: 0, balance: 60000 });
    // annuity(60000, 1%, 6) = 10352.90… → 10353
    expect(s.rows[6]).toMatchObject({ n: 7, date: '2024-07-15', payment: 10353, interest: 600, principal: 9753, balance: 50247 });
    expect(s.rows).toHaveLength(12);
    expect(s.rows[11].balance).toBe(0);
  });

  it('latest rate change within the window wins; changes before first payment apply at row 1', () => {
    const s = loanSchedule({
      ...base,
      principal: 120000,
      annualRate: '12',
      termMonths: 12,
      rateChanges: [
        { date: '2024-01-10', annualRate: '6' },
        { date: '2023-12-01', annualRate: '24' },
      ],
    });
    // initial payment uses original rate
    expect(s.payment).toBe(Number(annuity(120000n, Q('0.01'), 12)));
    // row 1 uses 6% → r = 0.005, interest 600
    expect(s.rows[0].interest).toBe(600);
    expect(s.rows[0].payment).toBe(Number(annuity(120000n, Q('0.005'), 12)));
  });

  it('extra payments counted in window (d_{k-1}, d_k], capped at remaining balance', () => {
    const s = loanSchedule({
      ...base,
      principal: 120000,
      annualRate: '0',
      termMonths: 12,
      extra: [
        { date: '2024-02-01', amount: 30000 },
        { date: '2024-02-15', amount: 20000 },
        { date: '2024-05-01', amount: 999999 },
        { date: '2030-01-01', amount: 5 },
      ],
    });
    expect(s.rows[0]).toMatchObject({ extra: 0, balance: 110000 });
    expect(s.rows[1]).toMatchObject({ n: 2, payment: 10000, extra: 50000, balance: 50000 });
    expect(s.rows[2]).toMatchObject({ n: 3, extra: 0, balance: 40000 });
    expect(s.rows[3]).toMatchObject({ n: 4, extra: 0, balance: 30000 });
    // 2024-05-01 is in (2024-04-15, 2024-05-15] → row 5, capped at B1 = 20000
    expect(s.rows[4]).toMatchObject({ n: 5, payment: 10000, extra: 20000, balance: 0 });
    expect(s.rows).toHaveLength(5);
    expect(s.payoffDate).toBe('2024-05-15');
    expect(s.totalPaid).toBe(120000);
  });

  it('extras dated before the first payment count in row 1', () => {
    const s = loanSchedule({ ...base, annualRate: '0', principal: 1200, extra: [{ date: '2020-01-01', amount: 100 }] });
    expect(s.rows[0]).toMatchObject({ payment: 100, extra: 100, balance: 1000 });
  });

  it('single-month loan pays everything in row 1', () => {
    const s = loanSchedule({ ...base, termMonths: 1, principal: 5000, annualRate: '12' });
    expect(s.payment).toBe(5050);
    expect(s.rows).toEqual([{ n: 1, date: '2024-01-15', payment: 5050, interest: 50, principal: 5000, extra: 0, balance: 0 }]);
  });

  it('long term with fractional rate stays exact and terminates', () => {
    const s = loanSchedule({ ...base, principal: 30000000, annualRate: '5.2575', termMonths: 360 });
    expect(s.rows[s.rows.length - 1].balance).toBe(0);
    expect(s.rows.length).toBe(360);
    expect(s.rows.reduce((a, r) => a + r.principal + r.extra, 0)).toBe(30000000);
  });

  it('works without optional arrays', () => {
    const s = loanSchedule({ principal: 1000, annualRate: '0', termMonths: 2, firstPaymentDate: '2024-03-31' });
    expect(s.rows.map((r) => r.date)).toEqual(['2024-03-31', '2024-04-30']);
  });
});

describe('loanBalanceAt', () => {
  it('principal before first row, else balance of last row ≤ D', () => {
    expect(loanBalanceAt(base, '2024-01-14')).toBe(100000);
    expect(loanBalanceAt(base, '2024-01-15')).toBe(92115);
    expect(loanBalanceAt(base, '2024-02-14')).toBe(92115);
    expect(loanBalanceAt(base, '2024-02-15')).toBe(84151);
    expect(loanBalanceAt(base, '2030-01-01')).toBe(0);
  });
  it('accepts a precomputed schedule', () => {
    const s = loanSchedule(base);
    expect(loanBalanceAt(base, '2024-02-15', s)).toBe(84151);
  });
});
