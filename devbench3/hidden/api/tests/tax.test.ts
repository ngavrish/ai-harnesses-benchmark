// TAX.md: НДФЛ (ст. 224, 52 НК РФ), IR (CGI art. 197), IFI (CGI art. 964/973/977). Ожидания пересчитаны независимо.
import { describe, it, expect } from 'vitest';
import { ok, err, hh } from './h';

describe('tax', () => {
  it('T01 НДФЛ: пятиступенчатая шкала, инвестиционная база, округление до рубля, нерезидент', async () => {
    const H = await hh('RUB'); const n = (b: any) => H.c('POST', '/tax/ru/ndfl', { year: 2026, resident: true, main: 0, investment: 0, ...b });
    const r = ok(await n({ main: 600000000, investment: 300000000 }));
    expect(r.main).toEqual({ base: 600000000, tax: 88200000, parts: [{ rate: 13, amount: 240000000 }, { rate: 15, amount: 260000000 }, { rate: 18, amount: 100000000 }] });
    expect(r.investment.tax).toBe(40200000); expect(r.total).toBe(128400000);
    expect(r.basis).toEqual(['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6']);
    expect(ok(await n({ main: 6000000000 })).main.tax).toBe(1160200000);                    // 9 402 000 + 22 % × 10 млн
    expect(ok(await n({ main: 385 })).total).toBe(100); expect(ok(await n({ main: 384 })).total).toBe(0);
    const nr = ok(await n({ resident: false, main: 1000000 })); expect([nr.total, nr.main.parts, nr.basis[0]]).toEqual([300000, [{ rate: 30, amount: 1000000 }], 'НК РФ ст. 224 п. 3']);
    err(await n({ resident: false, main: 1, investment: 1 }), 422, 'UNSUPPORTED');
    err(await n({ year: 2024 }), 422, 'UNSUPPORTED_YEAR'); err(await n({ main: -1 }), 400, 'VALIDATION'); err(await n({ main: 1.5 }), 400, 'VALIDATION');
  });
  it('T02 IR: барем 2025, plafonnement QF, décote', async () => {
    const H = await hh('EUR'); const ir = (income: number, situation: string, parts: string) => H.c('POST', '/tax/fr/ir', { year: 2025, income, situation, parts });
    const pick = (x: any) => [x.gross, x.decote, x.net, x.capApplied];
    expect(pick(ok(await ir(30000, 'single', '1')))).toEqual([2104, 0, 2104, false]);
    expect(pick(ok(await ir(20000, 'single', '1')))).toEqual([924, 479, 445, false]);
    expect(pick(ok(await ir(100000, 'couple', '2')))).toEqual([16208, 0, 16208, false]);
    expect(pick(ok(await ir(100000, 'couple', '3')))).toEqual([12594, 0, 12594, true]);
    expect(pick(ok(await ir(60000, 'couple', '3')))).toEqual([2772, 229, 2543, false]);
    expect(pick(ok(await ir(5000, 'single', '1')))).toEqual([0, 0, 0, false]);
    expect(ok(await ir(1, 'single', '1')).basis).toEqual(['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a']);
    for (const [i, s, p] of [[1, 'couple', '1.5'], [1, 'single', '1.25'], [1, 'married', '2'], [1, 'single', '21']] as const) err(await ir(i, s, p), 400, 'VALIDATION');
    err(await H.c('POST', '/tax/fr/ir', { year: 2024, income: 1, situation: 'single', parts: '1' }), 422, 'UNSUPPORTED_YEAR');
  });
  it('T03 IFI: abattement 30 %, seuil, барем, décote', async () => {
    const H = await hh('EUR'); const ifi = (assets: any[], debts = 0) => H.c('POST', '/tax/fr/ifi', { year: 2026, assets, debts });
    const pick = (x: any) => [x.netTaxable, x.gross, x.decote, x.tax];
    expect(pick(ok(await ifi([{ value: 1000000, mainResidence: true }, { value: 900000, mainResidence: false }], 200000)))).toEqual([1400000, 3200, 0, 3200]);
    expect(pick(ok(await ifi([{ value: 1350000, mainResidence: false }])))).toEqual([1350000, 2850, 625, 2225]);
    expect(pick(ok(await ifi([{ value: 1300001, mainResidence: false }])))).toEqual([1300001, 2500, 1250, 1250]);
    expect(pick(ok(await ifi([{ value: 12000000, mainResidence: false }])))).toEqual([12000000, 128190, 0, 128190]);
    expect(pick(ok(await ifi([{ value: 1857143, mainResidence: true }])))).toEqual([1300000, 0, 0, 0]);
    expect(ok(await ifi([{ value: 1, mainResidence: false }], 5)).netTaxable).toBe(0);
    err(await ifi([{ value: 1, mainResidence: true }, { value: 1, mainResidence: true }]), 400, 'VALIDATION');
    err(await H.c('POST', '/tax/fr/ifi', { year: 2025, assets: [], debts: 0 }), 422, 'UNSUPPORTED_YEAR');
  });
});
