import { describe, it, expect } from 'vitest';
import {
  parseQuantity,
  quantityToMicro,
  microToQuantity,
  cash,
  cashEffect,
  runFifo,
  checkQuantities,
  priceOn,
  holdings,
  type TradeInput,
} from '../../src/lib/invest.js';

describe('quantity', () => {
  it('parses and normalizes to 6 decimals', () => {
    expect(parseQuantity('1.5')).toBe('1.500000');
    expect(parseQuantity('10')).toBe('10.000000');
    expect(parseQuantity('0.000001')).toBe('0.000001');
    expect(parseQuantity('007.25')).toBe('7.250000');
  });
  it('rejects invalid', () => {
    for (const q of ['0', '0.000000', '-1', '1.1234567', '1.', '.5', 'abc', '', ' 1']) expect(parseQuantity(q)).toBeNull();
    expect(parseQuantity(1.5)).toBeNull();
  });
  it('micro conversions', () => {
    expect(quantityToMicro('1.5')).toBe(1500000n);
    expect(microToQuantity(1500000n)).toBe('1.500000');
    expect(microToQuantity(1n)).toBe('0.000001');
    expect(microToQuantity(0n)).toBe('0.000000');
  });
});

describe('cash', () => {
  it('quantity × price rounded half away from zero', () => {
    expect(cash('10', 1000)).toBe(10000);
    expect(cash('0.333333', 100)).toBe(33);
    expect(cash('0.005', 100)).toBe(1);
    expect(cash('1.5', 333)).toBe(500);
    expect(cash('1.499999', 1)).toBe(1);
  });
  it('cashEffect: buy −(cash+fee), sell +(cash−fee)', () => {
    expect(cashEffect({ side: 'buy', quantity: '2', price: 100, fee: 5 })).toBe(-205);
    expect(cashEffect({ side: 'sell', quantity: '2', price: 100, fee: 5 })).toBe(195);
    expect(cashEffect({ side: 'sell', quantity: '2', price: 100 })).toBe(200);
  });
});

const T = (date: string, symbol: string, side: 'buy' | 'sell', quantity: string, price: number, fee = 0, id?: string): TradeInput => ({
  id,
  date,
  symbol,
  side,
  quantity,
  price,
  fee,
});

describe('runFifo', () => {
  it('creates lots and consumes FIFO with realized P&L', () => {
    const r = runFifo([
      T('2024-01-01', 'AAPL', 'buy', '10', 1000, 10),
      T('2024-01-05', 'AAPL', 'buy', '5', 1200),
      T('2024-02-01', 'AAPL', 'sell', '12', 1500, 15),
    ]);
    expect(r.violation).toBeNull();
    expect(r.realized).toBe(17985 - (10010 + 2400));
    expect(r.sales).toEqual([{ index: 2, date: '2024-02-01', symbol: 'AAPL', realized: 5575 }]);
    expect(r.positions).toEqual([
      { symbol: 'AAPL', quantity: '3.000000', cost: 3600, lots: [{ date: '2024-01-05', quantity: '3.000000', cost: 3600 }] },
    ]);
  });

  it('partial lot cost rounding', () => {
    const r = runFifo([
      T('2024-01-01', 'X', 'buy', '3', 333, 1), // cost 1000
      T('2024-01-02', 'X', 'sell', '1', 400),
      T('2024-01-03', 'X', 'sell', '1', 400),
    ]);
    // 1000/3 = 333.33 → 333; then (2, 667): 333.5 → 334
    expect(r.sales.map((s) => s.realized)).toEqual([400 - 333, 400 - 334]);
    expect(r.positions[0]).toMatchObject({ quantity: '1.000000', cost: 333 });
  });

  it('asOf filter, multiple symbols sorted, zero positions dropped, stable date sort', () => {
    const r = runFifo(
      [
        T('2024-03-01', 'ZZ', 'buy', '1', 100),
        T('2024-01-01', 'MSFT', 'buy', '2', 50),
        T('2024-01-01', 'MSFT', 'sell', '2', 60),
        T('2024-01-02', 'AA', 'buy', '1.5', 10),
        T('2024-05-01', 'AA', 'sell', '1.5', 10),
      ],
      '2024-03-31',
    );
    expect(r.positions.map((p) => p.symbol)).toEqual(['AA', 'ZZ']);
    expect(r.realized).toBe(20);
  });

  it('detects quantity going negative', () => {
    const trades = [
      T('2024-01-01', 'X', 'buy', '1', 100, 0, 't1'),
      T('2024-01-02', 'X', 'sell', '1.000001', 100, 0, 't2'),
    ];
    expect(runFifo(trades).violation).toEqual({ index: 1, id: 't2', symbol: 'X', date: '2024-01-02' });
    expect(checkQuantities(trades)).toEqual({ index: 1, id: 't2', symbol: 'X', date: '2024-01-02' });
    expect(checkQuantities([T('2024-01-01', 'X', 'sell', '1', 1)])).toMatchObject({ index: 0, symbol: 'X' });
    expect(checkQuantities(trades.slice(0, 1))).toBeNull();
    // later-dated buy does not cure an earlier sell
    expect(checkQuantities([T('2024-02-01', 'X', 'buy', '1', 1), T('2024-01-01', 'X', 'sell', '1', 1)])).toMatchObject({ date: '2024-01-01' });
  });
});

describe('prices and holdings', () => {
  const prices = [
    { symbol: 'AAPL', date: '2024-01-10', price: 1100 },
    { symbol: 'AAPL', date: '2024-02-10', price: 1300 },
    { symbol: 'MSFT', date: '2024-03-01', price: 500 },
  ];
  it('priceOn picks latest date ≤ D', () => {
    expect(priceOn(prices, 'AAPL', '2024-01-09')).toBeNull();
    expect(priceOn(prices, 'AAPL', '2024-01-10')).toBe(1100);
    expect(priceOn(prices, 'AAPL', '2024-12-31')).toBe(1300);
    expect(priceOn(prices, 'NONE', '2024-12-31')).toBeNull();
  });

  it('holdings builds response with market values', () => {
    const trades = [T('2024-01-01', 'AAPL', 'buy', '1.5', 1000, 3), T('2024-01-02', 'MSFT', 'buy', '1', 400)];
    expect(holdings(trades, prices, '2024-02-15')).toEqual({
      asOf: '2024-02-15',
      positions: [
        {
          symbol: 'AAPL',
          quantity: '1.500000',
          cost: 1503,
          price: 1300,
          marketValue: 1950,
          unrealized: 447,
          lots: [{ date: '2024-01-01', quantity: '1.500000', cost: 1503 }],
        },
        { symbol: 'MSFT', quantity: '1.000000', cost: 400, price: null, marketValue: null, unrealized: null, lots: [{ date: '2024-01-02', quantity: '1.000000', cost: 400 }] },
      ],
      realized: 0,
    });
  });
});
