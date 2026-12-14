import { describe, it, expect } from 'vitest';
import {
  RU_CHART, FR_CHART, chartRows, isLeaf, validateCustomAccount, validateEntry, nextEntryNumber, buildReversal,
  trialBalance, incomeStatement, closeYearEntries, checkCloseYear, vatReport, isValidSiren, validateBooks,
  fecAmount, fecFilename, generateFec, FEC_HEADER, effectivePercents, formatPercent6, controlPerimeter, consolidate,
  activeOwnerships, filterEntries, type Entry, type EntryLine, type ChartAccount,
} from '../../src/lib/accounting.js';
import { LibError } from '../../src/lib/errors.js';

const err = (fn: () => unknown): { code?: string; extra?: unknown } => {
  try { fn(); } catch (e) { return e instanceof LibError ? { code: e.code, extra: e.extra } : { code: 'OTHER' }; }
  return {};
};
const L = (account: string, debit: number, credit: number, partnerId: string | null = null, label = 'x'): EntryLine =>
  ({ account, debit, credit, label, partnerId });
let seq = 0;
const E = (date: string, journal: Entry['journal'], lines: EntryLine[], extra: Partial<Entry> = {}): Entry =>
  ({ id: `e${++seq}`, entityId: 'E', number: seq, date, journal, label: 'lbl', pieceRef: 'P1', validDate: date, reversalOf: null, lines, ...extra });

describe('chart', () => {
  it('builtins verbatim & sorted rows', () => {
    expect(RU_CHART).toHaveLength(26); // + 02 (CHANGE.md §2)
    expect(FR_CHART).toHaveLength(33); // + 2813, 442, 457, 6811 (CHANGE.md §2) + 1515, 476, 477, 666, 6865, 766 (CHANGE2 §4)
    expect(RU_CHART.find((x) => x.code === '84')?.name).toBe('Нераспределённая прибыль (непокрытый убыток)');
    expect(FR_CHART.find((x) => x.code === '622')?.name).toBe("Rémunérations d'intermédiaires et honoraires");
    const rows = chartRows('ru', [{ code: '51.01', name: 'Сбер' }]);
    expect(rows.slice(5, 8)).toEqual([
      { code: '51', name: 'Расчётные счета', custom: false }, { code: '51.01', name: 'Сбер', custom: true },
      { code: '52', name: 'Валютные счета', custom: false },
    ]);
    expect(chartRows('fr', [])[0]).toEqual({ code: '101', name: 'Capital', custom: false });
  });
  it('leaves', () => {
    const codes = ['51', '51.01', '68.02', '68.02.01', '68.01'];
    expect(isLeaf('ru', '51', codes)).toBe(false);
    expect(isLeaf('ru', '51.01', codes)).toBe(true);
    expect(isLeaf('ru', '68.02', codes)).toBe(false);
    expect(isLeaf('ru', '68.01', codes)).toBe(true);
    expect(isLeaf('fr', '512', ['512', '5121'])).toBe(false);
    expect(isLeaf('fr', '5121', ['512', '5121'])).toBe(true);
  });
  it('custom subaccount rules', () => {
    const ru = RU_CHART.map((x) => x.code);
    expect(validateCustomAccount('ru', { code: '51.01', name: 'Сбер' }, ru, [])).toEqual({ code: '51.01', name: 'Сбер', parent: '51', currency: null });
    expect(validateCustomAccount('ru', { code: '68.02.01', name: 'НДС 20' }, ru, []).parent).toBe('68.02');
    expect(err(() => validateCustomAccount('ru', { code: '51.1', name: 'x' }, ru, [])).code).toBe('VALIDATION');
    expect(err(() => validateCustomAccount('ru', { code: '53.01', name: 'x' }, ru, [])).code).toBe('VALIDATION');
    expect(err(() => validateCustomAccount('ru', { code: '51.01.01', name: 'x' }, [...ru, '51.01'], [])).code).toBe('VALIDATION');
    expect(err(() => validateCustomAccount('ru', { code: '51.01', name: 'a|b' }, ru, [])).code).toBe('VALIDATION');
    expect(err(() => validateCustomAccount('ru', { code: '51.01', name: '' }, ru, [])).code).toBe('VALIDATION');
    expect(err(() => validateCustomAccount('ru', { code: '51.01', name: 'x'.repeat(101) }, ru, [])).code).toBe('VALIDATION');
    expect(err(() => validateCustomAccount('ru', { code: '51.01', name: 'x' }, [...ru, '51.01'], [])).code).toBe('DUPLICATE');
    expect(err(() => validateCustomAccount('ru', { code: '51.02', name: 'x' }, ru, ['51'])).code).toBe('IN_USE');
    const fr = FR_CHART.map((x) => x.code);
    expect(validateCustomAccount('fr', { code: '5121', name: 'BNP' }, fr, []).parent).toBe('512');
    expect(validateCustomAccount('fr', { code: '51211', name: 'BNP2' }, [...fr, '5121'], []).parent).toBe('5121');
    expect(err(() => validateCustomAccount('fr', { code: '512', name: 'x' }, fr, [])).code).toBe('VALIDATION');
    expect(err(() => validateCustomAccount('fr', { code: '5131', name: 'x' }, fr, [])).code).toBe('VALIDATION');
    expect(err(() => validateCustomAccount('fr', { code: '512A', name: 'x' }, fr, [])).code).toBe('VALIDATION');
    expect(err(() => validateCustomAccount('fr', { code: '5121', name: 'x' }, [...fr, '5121'], [])).code).toBe('DUPLICATE');
    expect(err(() => validateCustomAccount('fr', { code: '5122', name: 'x' }, fr, ['512'])).code).toBe('IN_USE');
  });
});

describe('entries', () => {
  const ctx = { framework: 'fr' as const, chartCodes: [...FR_CHART.map((x) => x.code), '5121'], entityId: 'E', partnerIds: ['E', 'B'], closedYears: [2025] };
  const ok = { date: '2026-01-10', journal: 'VE', label: 'Sale', pieceRef: 'F1', lines: [{ account: '411', debit: 1200, credit: 0, partnerId: 'B' }, { account: '706', debit: 0, credit: 1200, label: 'Prest' }] };
  it('normalizes', () => {
    expect(validateEntry(ok, ctx)).toEqual({
      date: '2026-01-10', journal: 'VE', label: 'Sale', pieceRef: 'F1',
      lines: [{ account: '411', debit: 1200, credit: 0, label: 'Sale', partnerId: 'B' }, { account: '706', debit: 0, credit: 1200, label: 'Prest', partnerId: null }],
    });
  });
  it.each([
    [{ date: '2026-02-30' }], [{ journal: 'CL' }], [{ journal: 'XX' }], [{ label: '' }], [{ label: 'a\nb' }], [{ pieceRef: 'x'.repeat(51) }],
    [{ lines: [{ account: '411', debit: 1, credit: 0 }] }],
    [{ lines: [{ account: '411', debit: 1, credit: 1 }, { account: '706', debit: 0, credit: 2 }] }],
    [{ lines: [{ account: '411', debit: 0, credit: 0 }, { account: '706', debit: 0, credit: 0 }] }],
    [{ lines: [{ account: '411', debit: 1.5, credit: 0 }, { account: '706', debit: 0, credit: 1.5 }] }],
    [{ lines: [{ account: '411', debit: -1, credit: 0 }, { account: '706', debit: 0, credit: -1 }] }],
    [{ lines: [{ account: '999', debit: 1, credit: 0 }, { account: '706', debit: 0, credit: 1 }] }],
    [{ lines: [{ account: '512', debit: 1, credit: 0 }, { account: '706', debit: 0, credit: 1 }] }],
    [{ lines: [{ account: '411', debit: 1, credit: 0, partnerId: 'E' }, { account: '706', debit: 0, credit: 1 }] }],
    [{ lines: [{ account: '411', debit: 1, credit: 0, partnerId: 'Z' }, { account: '706', debit: 0, credit: 1 }] }],
    [{ lines: [{ account: '411', debit: 1, credit: 0, label: 'a|b' }, { account: '706', debit: 0, credit: 1 }] }],
  ])('VALIDATION %j', (patch) => {
    expect(err(() => validateEntry({ ...ok, ...patch }, ctx)).code).toBe('VALIDATION');
  });
  it('UNBALANCED with difference, then YEAR_CLOSED; CL allowed for closing', () => {
    expect(err(() => validateEntry({ ...ok, lines: [{ account: '411', debit: 1500, credit: 0 }, { account: '706', debit: 0, credit: 1200 }] }, ctx)))
      .toEqual({ code: 'UNBALANCED', extra: { difference: 300 } });
    expect(err(() => validateEntry({ ...ok, date: '2025-12-31' }, ctx)).code).toBe('YEAR_CLOSED');
    expect(validateEntry({ ...ok, journal: 'CL' }, { ...ctx, allowClosingJournal: true }).journal).toBe('CL');
  });
  it('numbering per year', () => {
    const ex = [{ date: '2025-12-31', number: 7 }, { date: '2026-01-02', number: 1 }, { date: '2026-01-01', number: 2 }];
    expect(nextEntryNumber(ex, '2026-05-01')).toBe(3);
    expect(nextEntryNumber(ex, '2025-01-01')).toBe(8);
    expect(nextEntryNumber(ex, '2027-01-01')).toBe(1);
  });
  it('reversal', () => {
    const orig = E('2026-01-10', 'VE', [L('411', 1200, 0, 'B', 'a'), L('706', 0, 1200, null, 'b')], { number: 5, pieceRef: 'F1' });
    expect(buildReversal(orig, '2026-02-01', 'fr')).toEqual({
      date: '2026-02-01', journal: 'VE', label: 'Extourne 5', pieceRef: 'F1', reversalOf: orig.id,
      lines: [L('411', 0, 1200, 'B', 'a'), L('706', 1200, 0, null, 'b')],
    });
    expect(buildReversal(orig, '2026-02-01', 'ru').label).toBe('Сторно 5');
    expect(err(() => buildReversal(orig, '2026-02-01', 'fr', { alreadyReversed: true })).code).toBe('ALREADY_REVERSED');
    expect(err(() => buildReversal(orig, 'bad', 'fr')).code).toBe('VALIDATION');
    expect(err(() => buildReversal(orig, '2025-02-01', 'fr', { closedYears: [2025] })).code).toBe('YEAR_CLOSED');
  });
  it('filterEntries', () => {
    const a = E('2026-02-01', 'OD', [L('512', 1, 0), L('706', 0, 1)], { number: 2 });
    const b = E('2026-01-01', 'OD', [L('411', 1, 0), L('706', 0, 1)], { number: 3 });
    const c = E('2026-01-01', 'OD', [L('411', 1, 0), L('706', 0, 1)], { number: 1 });
    expect(filterEntries([a, b, c], {}).map((x) => x.number)).toEqual([1, 3, 2]);
    expect(filterEntries([a, b, c], { account: '512' })).toEqual([a]);
    expect(filterEntries([a, b, c], { from: '2026-01-02', to: '2026-12-31' })).toEqual([a]);
  });
});

const frEntries = (): Entry[] => [
  E('2026-01-10', 'VE', [L('411', 120000, 0), L('706', 0, 100000), L('44571', 0, 20000)]),
  E('2026-02-01', 'AC', [L('606', 30000, 0), L('44566', 6000, 0), L('401', 0, 36000)]),
  E('2026-03-01', 'BQ', [L('512', 120000, 0), L('411', 0, 120000)]),
];
const frChart: ChartAccount[] = FR_CHART.map((x) => ({ ...x }));

describe('reports fr', () => {
  it('trial balance', () => {
    const tb = trialBalance('fr', frChart, [...frEntries(), E('2027-01-01', 'OD', [L('512', 5, 0), L('706', 0, 5)])], '2026-02-01', '2026-12-31');
    expect(tb.rows.map((r) => [r.code, r.openingDebit, r.openingCredit, r.debit, r.credit, r.closingDebit, r.closingCredit])).toEqual([
      ['401', 0, 0, 0, 36000, 0, 36000],
      ['411', 120000, 0, 0, 120000, 0, 0],
      ['44566', 0, 0, 6000, 0, 6000, 0],
      ['44571', 0, 20000, 0, 0, 0, 20000],
      ['512', 0, 0, 120000, 0, 120000, 0],
      ['606', 0, 0, 30000, 0, 30000, 0],
      ['706', 0, 100000, 0, 0, 0, 100000],
    ]);
    expect(tb.rows[0].name).toBe('Fournisseurs');
    expect(tb.totals).toEqual({ openingDebit: 120000, openingCredit: 120000, debit: 156000, credit: 156000, closingDebit: 156000, closingCredit: 156000 });
  });
  it('income statement excludes CL', () => {
    const es = [...frEntries(), E('2026-12-31', 'CL', [L('706', 100000, 0), L('120', 0, 100000)])];
    expect(incomeStatement('fr', es, 2026)).toEqual({ year: 2026, revenue: 100000, expenses: 30000, result: 70000 });
    expect(incomeStatement('fr', es, 2025)).toEqual({ year: 2025, revenue: 0, expenses: 0, result: 0 });
  });
  it('close year: profit, loss, zero, nothing', () => {
    expect(closeYearEntries('fr', frEntries(), 2026)).toEqual([{
      date: '2026-12-31', journal: 'CL', label: 'Clôture 2026', pieceRef: 'CL2026',
      lines: [L('606', 0, 30000, null, 'Clôture 2026'), L('706', 100000, 0, null, 'Clôture 2026'), L('120', 0, 70000, null, 'Clôture 2026')],
    }]);
    expect(closeYearEntries('fr', [E('2026-05-01', 'OD', [L('606', 500, 0), L('512', 0, 500)])], 2026)[0].lines.map((l) => [l.account, l.debit, l.credit]))
      .toEqual([['606', 0, 500], ['129', 500, 0]]);
    expect(closeYearEntries('fr', [E('2026-05-01', 'OD', [L('606', 100, 0), L('706', 0, 100)])], 2026)[0].lines.map((l) => [l.account, l.debit, l.credit]))
      .toEqual([['606', 0, 100], ['706', 100, 0]]);
    expect(closeYearEntries('fr', [E('2026-05-01', 'OD', [L('512', 100, 0), L('101', 0, 100)])], 2026)).toEqual([]);
    expect(closeYearEntries('fr', frEntries(), 2025)).toEqual([]);
  });
  it('checkCloseYear', () => {
    expect(err(() => checkCloseYear(2026, [2026], [2026])).code).toBe('YEAR_CLOSED');
    expect(err(() => checkCloseYear(2026, [], [2025, 2026])).code).toBe('PREVIOUS_YEAR_OPEN');
    expect(err(() => checkCloseYear(2026, [2025], [2025, 2026])).code).toBeUndefined();
    expect(err(() => checkCloseYear(2026, [], [2026, 2027])).code).toBeUndefined();
  });
  it('vat', () => {
    expect(vatReport('fr', frEntries(), '2026-01-01', '2026-12-31')).toEqual({ collected: 20000, deductible: 6000, net: 14000 });
    expect(vatReport('fr', frEntries(), '2026-01-11', '2026-12-31')).toEqual({ collected: 0, deductible: 6000, net: -6000 });
  });
});

describe('reports ru', () => {
  const es = (): Entry[] => [
    E('2026-01-10', 'VE', [L('62', 120000, 0), L('90.01', 0, 120000)]),
    E('2026-01-10', 'VE', [L('90.03', 20000, 0), L('68.02', 0, 20000)]),
    E('2026-01-11', 'OD', [L('90.02', 50000, 0), L('41', 0, 50000)]),
    E('2026-02-01', 'OD', [L('91.02', 10000, 0), L('51', 0, 10000)]),
    E('2026-02-02', 'AC', [L('19', 3000, 0), L('60', 0, 3000)]),
    E('2026-02-03', 'OD', [L('68.02', 3000, 0), L('19', 0, 3000)]),
  ];
  it('income & vat', () => {
    expect(incomeStatement('ru', es(), 2026)).toEqual({ year: 2026, revenue: 100000, expenses: 60000, result: 40000 });
    expect(vatReport('ru', es(), '2026-01-01', '2026-12-31')).toEqual({ collected: 20000, deductible: 3000, net: 17000 });
  });
  it('close year: two entries', () => {
    const lbl = 'Закрытие 2026';
    expect(closeYearEntries('ru', es(), 2026)).toEqual([
      { date: '2026-12-31', journal: 'CL', label: lbl, pieceRef: 'CL2026', lines: [
        L('90.01', 120000, 0, null, lbl), L('90.02', 0, 50000, null, lbl), L('90.03', 0, 20000, null, lbl),
        L('91.02', 0, 10000, null, lbl), L('99', 0, 40000, null, lbl)] },
      { date: '2026-12-31', journal: 'CL', label: lbl, pieceRef: 'CL2026', lines: [L('99', 40000, 0, null, lbl), L('84', 0, 40000, null, lbl)] },
    ]);
    const loss = closeYearEntries('ru', [E('2026-03-01', 'OD', [L('91.02', 700, 0), L('51', 0, 700)])], 2026);
    expect(loss.map((e) => e.lines.map((l) => [l.account, l.debit, l.credit]))).toEqual([
      [['91.02', 0, 700], ['99', 700, 0]], [['99', 0, 700], ['84', 700, 0]],
    ]);
    expect(closeYearEntries('ru', [E('2026-03-01', 'OD', [L('51', 700, 0), L('80', 0, 700)])], 2026)).toEqual([]);
  });
});

describe('books & FEC', () => {
  it('siren & books', () => {
    expect(isValidSiren('443061841')).toBe(true);
    expect(isValidSiren('542107651')).toBe(true);
    expect(isValidSiren('123456789')).toBe(false);
    expect(isValidSiren('44306184')).toBe(false);
    const llc = { type: 'llc', taxId: '443061841' };
    expect(validateBooks({ framework: 'fr', currency: 'EUR' }, llc, null, false)).toEqual({ framework: 'fr', currency: 'EUR' });
    expect(err(() => validateBooks({ framework: 'fr', currency: 'USD' }, llc, null, false)).code).toBe('VALIDATION');
    expect(err(() => validateBooks({ framework: 'fr', currency: 'EUR' }, { type: 'llc', taxId: '123456789' }, null, false)).code).toBe('SIREN_INVALID');
    expect(err(() => validateBooks({ framework: 'ru', currency: 'RUB' }, { type: 'individual', taxId: null }, null, false)).code).toBe('VALIDATION');
    expect(err(() => validateBooks({ framework: 'ru', currency: 'RUB' }, llc, { framework: 'fr', currency: 'EUR' }, true)).code).toBe('IN_USE');
    expect(validateBooks({ framework: 'ru', currency: 'RUB' }, llc, { framework: 'fr', currency: 'EUR' }, false).framework).toBe('ru');
  });
  it('amounts / filename', () => {
    expect(fecAmount(123450)).toBe('1234,50');
    expect(fecAmount(0)).toBe('0,00');
    expect(fecAmount(5)).toBe('0,05');
    expect(fecFilename('443061841', 2026)).toBe('443061841FEC20261231.txt');
  });
  it('generates exact text', () => {
    const e1 = E('2026-01-10', 'VE', [L('411', 120000, 0, 'B', 'Sale'), L('706', 0, 120000, null, 'Sale')], { number: 1, pieceRef: 'F1', validDate: '2026-01-11' });
    const e0 = E('2026-01-05', 'OD', [L('512', 5, 0, null, 'Op'), L('101', 0, 5, null, 'Op')], { number: 2, pieceRef: 'X', validDate: '2026-01-05' });
    const cl = E('2026-12-31', 'CL', [L('706', 120000, 0, null, 'Clôture 2026'), L('120', 0, 120000, null, 'Clôture 2026')], { number: 3, pieceRef: 'CL2026', validDate: '2027-01-02' });
    const old = E('2025-06-01', 'OD', [L('512', 1, 0), L('101', 0, 1)], { number: 1 });
    const txt = generateFec({
      entries: [cl, e1, e0, old], year: 2026,
      accountNames: new Map(FR_CHART.map((x) => [x.code, x.name])), partnerNames: { B: 'Beta SAS' },
    });
    expect(txt).toBe([
      FEC_HEADER,
      'OD|Opérations diverses|2|20260105|512|Banques|||X|20260105|Op|0,05|0,00|||20260105||',
      'OD|Opérations diverses|2|20260105|101|Capital|||X|20260105|Op|0,00|0,05|||20260105||',
      'VE|Ventes|1|20260110|411|Clients|B|Beta SAS|F1|20260110|Sale|1200,00|0,00|||20260111||',
      'VE|Ventes|1|20260110|706|Prestations de services|||F1|20260110|Sale|0,00|1200,00|||20260111||',
      "CL|Clôture|3|20261231|706|Prestations de services|||CL2026|20261231|Clôture 2026|1200,00|0,00|||20270102||",
      "CL|Clôture|3|20261231|120|Résultat de l'exercice (bénéfice)|||CL2026|20261231|Clôture 2026|0,00|1200,00|||20270102||",
    ].join('\r\n') + '\r\n');
    expect(FEC_HEADER.split('|')).toHaveLength(18);
  });
});

describe('ownership & consolidation', () => {
  it('effective percents over all paths, exact', () => {
    const eff = effectivePercents('P', [
      { ownerId: 'P', ownedId: 'A', percent: '50' }, { ownerId: 'P', ownedId: 'B', percent: '50' },
      { ownerId: 'A', ownedId: 'C', percent: '40' }, { ownerId: 'B', ownedId: 'C', percent: '40' },
      { ownerId: 'P', ownedId: 'D', percent: '33.3333' }, { ownerId: 'D', ownedId: 'F', percent: '33.3333' },
      { ownerId: 'X', ownedId: 'P', percent: '10' },
    ]);
    expect(Object.fromEntries([...eff].map(([k, v]) => [k, formatPercent6(v)]))).toEqual({
      A: '50.000000', B: '50.000000', C: '40.000000', D: '33.333300', F: '11.111089',
    });
    expect(() => effectivePercents('P', [{ ownerId: 'P', ownedId: 'A', percent: '10' }, { ownerId: 'A', ownedId: 'P', percent: '10' }]))
      .toThrow(LibError);
  });
  it('active ownerships & perimeter fixed point', () => {
    const edges = [
      { ownerId: 'P', ownedId: 'A', percent: '51', from: '2020-01-01', to: null },
      { ownerId: 'A', ownedId: 'C', percent: '30', from: '2020-01-01', to: null },
      { ownerId: 'P', ownedId: 'C', percent: '21', from: '2020-01-01', to: null },
      { ownerId: 'P', ownedId: 'D', percent: '50', from: '2020-01-01', to: null },
      { ownerId: 'P', ownedId: 'E', percent: '60', from: '2020-01-01', to: '2026-12-30' },
      { ownerId: 'P', ownedId: 'G', percent: '60', from: '2027-01-01', to: null },
    ];
    const act = activeOwnerships(edges, '2026-12-31');
    expect(act).toHaveLength(4);
    expect(controlPerimeter('P', act)).toEqual(['P', 'A', 'C']);
    expect(controlPerimeter('Z', act)).toEqual(['Z']);
  });
  it('consolidation vector', () => {
    const books = { P: { framework: 'fr' as const, currency: 'EUR' }, A: { framework: 'fr' as const, currency: 'EUR' }, B: { framework: 'fr' as const, currency: 'EUR' } };
    const ownerships = [
      { ownerId: 'P', ownedId: 'A', percent: '60', from: '2020-01-01', to: null },
      { ownerId: 'A', ownedId: 'B', percent: '30', from: '2020-01-01', to: null },
      { ownerId: 'P', ownedId: 'B', percent: '25', from: '2020-01-01', to: null },
      { ownerId: 'P', ownedId: 'X', percent: '40', from: '2020-01-01', to: null },
      { ownerId: 'P', ownedId: 'X', percent: '20', from: '2020-01-01', to: '2025-06-30' },
    ];
    const entries = {
      P: [
        E('2026-01-01', 'OD', [L('512', 1000000, 0), L('101', 0, 1000000)]),
        E('2026-02-01', 'BQ', [L('455', 50000, 0, 'A'), L('512', 0, 50000)]),
        E('2026-03-01', 'VE', [L('411', 500, 0, 'X'), L('706', 0, 500)]),
        E('2027-01-01', 'OD', [L('512', 1, 0), L('101', 0, 1)]),
      ],
      A: [
        E('2026-02-01', 'BQ', [L('512', 50000, 0), L('455', 0, 50000, 'P')]),
        E('2026-01-01', 'OD', [L('512', 100000, 0), L('101', 0, 100000)]),
      ],
      B: [
        E('2026-04-01', 'BQ', [L('512', 7000, 0), L('455', 0, 7000, 'A')]),
        E('2026-01-01', 'OD', [L('512', 1001, 0), L('101', 0, 1001)]),
      ],
      X: [E('2026-01-01', 'OD', [L('512', 9, 0), L('101', 0, 9)])],
    };
    expect(consolidate({ parentId: 'P', year: 2026, ownerships, books, entries })).toEqual({
      currency: 'EUR', translation: [], totalTranslation: 0, associates: [], totalAssociates: 0, // CHANGE2 §5
      parentId: 'P', year: 2026,
      perimeter: [{ entityId: 'P', interest: '100.000000' }, { entityId: 'A', interest: '60.000000' }, { entityId: 'B', interest: '43.000000' }],
      accounts: [{ code: '101', balance: -1101001 }, { code: '411', balance: 500 }, { code: '512', balance: 1108001 }, { code: '706', balance: -500 }],
      intercompany: [{ a: 'A', b: 'B', difference: -7000 }],
      minorityInterests: [{ entityId: 'A', amount: 40000 }, { entityId: 'B', amount: 571 }],
      totalMinority: 40571,
    });
    expect(err(() => consolidate({ parentId: 'P', year: 2026, ownerships, books: { ...books, B: { framework: 'ru', currency: 'EUR' } }, entries })))
      .toEqual({ code: 'CONSOLIDATION_MISMATCH', extra: { entityId: 'B' } });
    // CHANGE2 §5: a different books currency is translated (no rates here → RATE_MISSING, earliest line date of B)
    expect(err(() => consolidate({ parentId: 'P', year: 2026, ownerships, books: { ...books, B: { framework: 'fr', currency: 'USD' } }, entries })))
      .toEqual({ code: 'RATE_MISSING', extra: { currency: 'EUR', date: '2026-01-01' } }); // both EUR (P) and USD (B) missing → smaller
    expect(err(() => consolidate({ parentId: 'P', year: 2026, ownerships, books: { P: books.P, B: books.B }, entries })))
      .toEqual({ code: 'CONSOLIDATION_MISMATCH', extra: { entityId: 'A' } });
    expect(err(() => consolidate({ parentId: 'P', year: 2026, ownerships, books: {}, entries })).extra).toEqual({ entityId: 'P' });
  });
  it('ru equity accounts & 100% subsidiary', () => {
    const books = { P: { framework: 'ru' as const, currency: 'RUB' }, S: { framework: 'ru' as const, currency: 'RUB' }, T: { framework: 'ru' as const, currency: 'RUB' } };
    const r = consolidate({
      parentId: 'P', year: 2026, books,
      ownerships: [{ ownerId: 'P', ownedId: 'S', percent: '100' }, { ownerId: 'P', ownedId: 'T', percent: '75.5' }],
      entries: {
        T: [E('2026-01-01', 'OD', [L('51', 1000, 0), L('80', 0, 999), L('84', 0, 1)]), E('2026-12-31', 'CL', [L('99', 300, 0), L('84', 0, 300)])],
        S: [E('2026-01-01', 'OD', [L('51', 10, 0), L('80', 0, 10)])],
      },
    });
    expect(r.perimeter.map((p) => p.interest)).toEqual(['100.000000', '100.000000', '75.500000']);
    // T capital = 999 + 1 + 300 - 300 = 1000 → 24.5% = 245
    expect(r.minorityInterests).toEqual([{ entityId: 'T', amount: 245 }]);
    expect(r.totalMinority).toBe(245);
  });
});
