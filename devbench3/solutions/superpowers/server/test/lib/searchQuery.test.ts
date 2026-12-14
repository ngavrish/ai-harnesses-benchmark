import { describe, it, expect } from 'vitest';
import {
  parseSearchQuery,
  matchTx,
  referencedNames,
  makeResolver,
  QuerySyntaxError,
  type SearchTx,
  type NameResolver,
  type QueryNode,
} from '../../src/lib/searchQuery.js';
import { LibError } from '../../src/lib/libError.js';

const term = (t: object): QueryNode => ({ type: 'term', term: t }) as QueryNode;

describe('parseSearchQuery: structure', () => {
  it('single word → text term lowercased', () => {
    expect(parseSearchQuery('Coffee')).toEqual(term({ kind: 'text', value: 'coffee' }));
  });

  it('implicit AND, OR lower precedence', () => {
    expect(parseSearchQuery('a b OR c')).toEqual({
      type: 'or',
      items: [
        { type: 'and', items: [term({ kind: 'text', value: 'a' }), term({ kind: 'text', value: 'b' })] },
        term({ kind: 'text', value: 'c' }),
      ],
    });
  });

  it('negation and parentheses', () => {
    expect(parseSearchQuery('-(a OR b) c')).toEqual({
      type: 'and',
      items: [
        { type: 'not', item: { type: 'or', items: [term({ kind: 'text', value: 'a' }), term({ kind: 'text', value: 'b' })] } },
        term({ kind: 'text', value: 'c' }),
      ],
    });
    expect(parseSearchQuery('--a')).toEqual({ type: 'not', item: { type: 'not', item: term({ kind: 'text', value: 'a' }) } });
    expect(parseSearchQuery('(a)')).toEqual(term({ kind: 'text', value: 'a' }));
  });

  it('quoted phrases with escaped quotes', () => {
    expect(parseSearchQuery('"Big \\"Shop\\" Inc"')).toEqual(term({ kind: 'text', value: 'big "shop" inc' }));
    expect(parseSearchQuery('payee:"Corner Store"')).toEqual(term({ kind: 'payee', value: 'corner store' }));
    expect(parseSearchQuery('"a\\\\b"')).toEqual(term({ kind: 'text', value: 'a\\b' }));
    expect(parseSearchQuery('"OR"')).toEqual(term({ kind: 'text', value: 'or' }));
    expect(parseSearchQuery('or')).toEqual(term({ kind: 'text', value: 'or' }));
  });

  it('typed terms', () => {
    expect(parseSearchQuery('note:Gift')).toEqual(term({ kind: 'note', value: 'gift' }));
    expect(parseSearchQuery('tag:Travel')).toEqual(term({ kind: 'tag', value: 'travel' }));
    expect(parseSearchQuery('type:expense')).toEqual(term({ kind: 'type', value: 'expense' }));
    expect(parseSearchQuery('account:"Main Card"')).toEqual(term({ kind: 'account', name: 'Main Card' }));
    expect(parseSearchQuery('category:Food')).toEqual(term({ kind: 'category', name: 'Food' }));
    expect(parseSearchQuery('PAYEE:x')).toEqual(term({ kind: 'payee', value: 'x' }));
  });

  it('amount terms in cents', () => {
    expect(parseSearchQuery('amount:12.50')).toEqual(term({ kind: 'amount', op: 'eq', value: 1250 }));
    expect(parseSearchQuery('amount:12.5')).toEqual(term({ kind: 'amount', op: 'eq', value: 1250 }));
    expect(parseSearchQuery('amount:>10')).toEqual(term({ kind: 'amount', op: 'gt', value: 1000 }));
    expect(parseSearchQuery('amount:>=10')).toEqual(term({ kind: 'amount', op: 'gte', value: 1000 }));
    expect(parseSearchQuery('amount:<0.01')).toEqual(term({ kind: 'amount', op: 'lt', value: 1 }));
    expect(parseSearchQuery('amount:<=3')).toEqual(term({ kind: 'amount', op: 'lte', value: 300 }));
    expect(parseSearchQuery('amount:1..2.99')).toEqual(term({ kind: 'amount', op: 'range', value: 100, to: 299 }));
  });

  it('date terms → inclusive from/to', () => {
    expect(parseSearchQuery('date:2024-02-10')).toEqual(term({ kind: 'date', from: '2024-02-10', to: '2024-02-10' }));
    expect(parseSearchQuery('date:2024-02')).toEqual(term({ kind: 'date', from: '2024-02-01', to: '2024-02-29' }));
    expect(parseSearchQuery('date:2023-02')).toEqual(term({ kind: 'date', from: '2023-02-01', to: '2023-02-28' }));
    expect(parseSearchQuery('date:2024-01-01..2024-03-31')).toEqual(term({ kind: 'date', from: '2024-01-01', to: '2024-03-31' }));
    expect(parseSearchQuery('date:..2024-03-31')).toEqual(term({ kind: 'date', from: null, to: '2024-03-31' }));
    expect(parseSearchQuery('date:2024-01-01..')).toEqual(term({ kind: 'date', from: '2024-01-01', to: null }));
  });
});

describe('parseSearchQuery: errors', () => {
  const bad = [
    '', '   ', '(', ')', '(a', 'a)', '()', 'a OR', 'OR a', 'a OR OR b', '-', '- a', 'a -', '"unterminated', 'foo:bar',
    'payee:', 'type:loan', 'amount:', 'amount:abc', 'amount:1.234', 'amount:-5', 'amount:>', 'amount:1..', 'amount:..2',
    'amount:=5', 'date:2024-13-01', 'date:2024-02-30', 'date:2024', 'date:..', 'date:2024-01..2024-02', 'date:>2024-01-01',
    'a"b"', '"a"b', 'payee:"x"y', '""', 'tag:',
  ];
  for (const q of bad) {
    it(`rejects ${JSON.stringify(q)}`, () => {
      let err: unknown;
      try {
        parseSearchQuery(q);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(QuerySyntaxError);
      expect(err).toBeInstanceOf(LibError);
      expect((err as LibError).code).toBe('VALIDATION');
    });
  }
  it('rejects non-string', () => {
    expect(() => parseSearchQuery(undefined as unknown as string)).toThrow(QuerySyntaxError);
  });
});

describe('referencedNames', () => {
  it('collects unique account and category names', () => {
    const ast = parseSearchQuery('account:Cash (category:Food OR -category:food) account:"Main Card" account:Cash');
    expect(referencedNames(ast)).toEqual({ accounts: ['Cash', 'Main Card'], categories: ['Food', 'food'] });
  });
});

describe('matchTx', () => {
  const tx: SearchTx = {
    type: 'expense',
    date: '2024-02-15',
    amount: 1250,
    payee: 'Corner Store',
    note: 'Weekly groceries',
    tags: ['food', 'weekly'],
    accountId: 'acc1',
    toAccountId: null,
    splits: [{ categoryId: 'cat1' }, { categoryId: 'cat2' }],
  };
  const resolve: NameResolver = {
    account: (n) => (n.toLowerCase() === 'cash' ? new Set(['acc1']) : n.toLowerCase() === 'bank' ? new Set(['acc2']) : new Set()),
    category: (n) => (n.toLowerCase() === 'food' ? new Set(['cat2']) : new Set()),
  };
  const m = (q: string, t: SearchTx = tx) => matchTx(parseSearchQuery(q), t, resolve);

  it('text terms search payee and note', () => {
    expect(m('corner')).toBe(true);
    expect(m('GROCER')).toBe(true);
    expect(m('"store weekly"')).toBe(false);
    expect(m('payee:weekly')).toBe(false);
    expect(m('note:weekly')).toBe(true);
    expect(m('xyz')).toBe(false);
    expect(m('x', { ...tx, payee: null, note: null })).toBe(false);
  });

  it('tag/type/account/category', () => {
    expect(m('tag:food')).toBe(true);
    expect(m('tag:foo')).toBe(false);
    expect(m('type:expense')).toBe(true);
    expect(m('type:income')).toBe(false);
    expect(m('account:cash')).toBe(true);
    expect(m('account:bank')).toBe(false);
    expect(m('account:bank', { ...tx, type: 'transfer', toAccountId: 'acc2', splits: [] })).toBe(true);
    expect(m('category:FOOD')).toBe(true);
    expect(m('category:other')).toBe(false);
    expect(m('x', { ...tx, tags: undefined, splits: undefined })).toBe(false);
    expect(m('tag:food', { ...tx, tags: undefined })).toBe(false);
    expect(m('category:food', { ...tx, splits: undefined })).toBe(false);
  });

  it('amount ops', () => {
    expect(m('amount:12.50')).toBe(true);
    expect(m('amount:12.51')).toBe(false);
    expect(m('amount:>12.49')).toBe(true);
    expect(m('amount:>12.50')).toBe(false);
    expect(m('amount:>=12.50')).toBe(true);
    expect(m('amount:<12.50')).toBe(false);
    expect(m('amount:<=12.50')).toBe(true);
    expect(m('amount:10..12.50')).toBe(true);
    expect(m('amount:12.51..20')).toBe(false);
  });

  it('date ops', () => {
    expect(m('date:2024-02-15')).toBe(true);
    expect(m('date:2024-02-14')).toBe(false);
    expect(m('date:2024-02')).toBe(true);
    expect(m('date:2024-03')).toBe(false);
    expect(m('date:..2024-02-15')).toBe(true);
    expect(m('date:2024-02-16..')).toBe(false);
    expect(m('date:2024-01-01..2024-02-14')).toBe(false);
  });

  it('boolean composition', () => {
    expect(m('corner -tag:travel')).toBe(true);
    expect(m('corner -tag:food')).toBe(false);
    expect(m('xyz OR tag:food')).toBe(true);
    expect(m('xyz OR (tag:food type:income)')).toBe(false);
  });
});

describe('makeResolver', () => {
  it('indexes names case-insensitively', () => {
    const r = makeResolver(
      [{ id: 'a1', name: 'Cash' }, { id: 'a2', name: 'CASH' }],
      [{ id: 'c1', name: 'Food' }],
    );
    expect([...r.account('cash')]).toEqual(['a1', 'a2']);
    expect(r.account('bank').size).toBe(0);
    expect(r.category('FOOD').has('c1')).toBe(true);
    expect(r.category('x').size).toBe(0);
  });
});
