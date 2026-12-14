import { describe, it, expect } from 'vitest';
import { compileRegex, validateRegex } from '../../src/lib/regex.js';
import { perfMs } from '../helpers.js';

function t(p: string, s: string): boolean {
  const r = compileRegex(p);
  if (!r.ok) throw new Error(`compile failed: ${p}: ${r.error}`);
  return r.test(s);
}

function bad(p: string): string {
  const r = compileRegex(p);
  if (r.ok) throw new Error(`expected error for ${p}`);
  return r.error;
}

describe('compileRegex: matching', () => {
  it('literal substring search, case-insensitive', () => {
    expect(t('coffee', 'Morning COFFEE shop')).toBe(true);
    expect(t('tea', 'coffee')).toBe(false);
    expect(t('', 'anything')).toBe(true);
    expect(t('', '')).toBe(true);
  });

  it('anchors', () => {
    expect(t('^uber', 'Uber trip')).toBe(true);
    expect(t('^uber', 'my uber')).toBe(false);
    expect(t('trip$', 'Uber TRIP')).toBe(true);
    expect(t('trip$', 'trip home')).toBe(false);
    expect(t('^$', '')).toBe(true);
    expect(t('^$', 'x')).toBe(false);
    expect(t('a|^b', 'xb')).toBe(false);
    expect(t('a|^b', 'bx')).toBe(true);
  });

  it('dot and classes', () => {
    expect(t('a.c', 'abc')).toBe(true);
    expect(t('a.c', 'ac')).toBe(false);
    expect(t('a.c', 'a\nc')).toBe(false);
    expect(t('[abc]x', 'Bx')).toBe(true);
    expect(t('[a-c]+$', 'xxABC')).toBe(true);
    expect(t('^[^a-c]+$', 'xyz')).toBe(true);
    expect(t('^[^a-c]+$', 'xAz')).toBe(false);
    expect(t('[-a]', '-')).toBe(true);
    expect(t('[a-]', '-')).toBe(true);
    expect(t('[\\d.]+', '12.5')).toBe(true);
    expect(t('^[\\]]$', ']')).toBe(true);
    expect(t('[A-Z]', 'q')).toBe(true);
    expect(t('^[\\w-]+$', 'ab_c-1')).toBe(true);
    expect(t('^[\\D]$', '5')).toBe(false);
    expect(t('^[\\S\\s]$', ' ')).toBe(true);
    expect(t('^[^\\W]$', 'a')).toBe(true);
  });

  it('escapes', () => {
    expect(t('\\d+', 'no 42')).toBe(true);
    expect(t('^\\d+$', '4a2')).toBe(false);
    expect(t('^\\w+$', 'abc_1')).toBe(true);
    expect(t('\\s', 'a b')).toBe(true);
    expect(t('^\\S+$', 'a b')).toBe(false);
    expect(t('^\\D+$', 'abc')).toBe(true);
    expect(t('^\\W$', '!')).toBe(true);
    expect(t('a\\.b', 'a.b')).toBe(true);
    expect(t('a\\.b', 'axb')).toBe(false);
    expect(t('\\(\\)\\[\\]\\{\\}\\*\\+\\?\\|\\^\\$\\\\\\/', '()[]{}*+?|^$\\/')).toBe(true);
    expect(t('a\\tb', 'a\tb')).toBe(true);
    expect(t('a\\nb', 'a\nb')).toBe(true);
  });

  it('groups, alternation, quantifiers', () => {
    expect(t('^(ab)+$', 'ababab')).toBe(true);
    expect(t('^(ab)+$', 'ababa')).toBe(false);
    expect(t('^(?:x|yz)*$', 'xyzx')).toBe(true);
    expect(t('^ab?c$', 'ac')).toBe(true);
    expect(t('^ab*c$', 'abbbc')).toBe(true);
    expect(t('^a{3}$', 'aaa')).toBe(true);
    expect(t('^a{3}$', 'aa')).toBe(false);
    expect(t('^a{2,}$', 'aaaaa')).toBe(true);
    expect(t('^a{2,}$', 'a')).toBe(false);
    expect(t('^a{2,3}$', 'aaaa')).toBe(false);
    expect(t('^a{2,3}$', 'aaa')).toBe(true);
    expect(t('^a{0}b$', 'b')).toBe(true);
    expect(t('^a{0,1}b$', 'ab')).toBe(true);
    expect(t('^(a|)$', '')).toBe(true);
    expect(t('^()$', '')).toBe(true);
    expect(t('^(a*)*$', 'aaa')).toBe(true);
    expect(t('cat|dog', 'hotdog')).toBe(true);
    expect(t('^(cat|dog)s?$', 'Cats')).toBe(true);
    expect(t('a]b}', 'a]b}')).toBe(true);
  });

  it('handles non-BMP characters as single chars', () => {
    expect(t('^.$', '😀')).toBe(true);
    expect(t('^Ёлка$', 'ёЛКА')).toBe(true);
  });

  it('is linear on pathological patterns', () => {
    const s = 'a'.repeat(100) + '!';
    const start = Date.now();
    expect(t('(a+)+$', s)).toBe(false);
    expect(t('(a|aa)*b', 'a'.repeat(100))).toBe(false);
    expect(t('^(a|a?)+$', 'a'.repeat(100) + 'b')).toBe(false);
    expect(t('(a{1,100}){1,100}c', 'a'.repeat(100))).toBe(false);
    expect(Date.now() - start).toBeLessThan(perfMs(1000));
  });
});

describe('compileRegex: validation', () => {
  it('rejects too long patterns', () => {
    expect(bad('a'.repeat(201))).toMatch(/long/);
    expect(compileRegex('a'.repeat(200)).ok).toBe(true);
  });

  it('rejects non-string', () => {
    expect(compileRegex(5 as unknown as string).ok).toBe(false);
  });

  it('rejects quantifier after quantifier, incl. lazy', () => {
    for (const p of ['a**', 'a*?', 'a+?', 'a??', 'a{2}*', 'a*{2}', 'a+*', 'a{1,2}?']) bad(p);
  });

  it('rejects nothing to repeat', () => {
    for (const p of ['*a', '+', '?', 'a|*', '(*a)', '{2}', '^*', '$+']) bad(p);
  });

  it('validates counted repetition', () => {
    for (const p of ['a{3,2}', 'a{101}', 'a{0,101}', 'a{101,}', 'a{', 'a{x}', 'a{1', 'a{1,', 'a{1,x}', 'a{,3}']) bad(p);
    expect(compileRegex('a{100}').ok).toBe(true);
    expect(compileRegex('a{0,100}').ok).toBe(true);
  });

  it('rejects unsupported constructs', () => {
    for (const p of [
      '(?=a)', '(?!a)', '(?<=a)', '(?<!a)', '(?<n>a)', '(a)\\1', '\\b', '\\B', '\\x41', '\\u0041', '\\k<a>',
      '\\p{L}', '\\cA', '\\0', '[\\b]', '[a-\\d]', '[z-a]', '[]', '[^]', '[abc', '(a', 'a)', '(?', '\\',
    ]) bad(p);
  });

  it('caps NFA size', () => {
    expect(bad('((((a{100}){100}){100}){100})')).toMatch(/complex/);
  });

  it('validateRegex returns null or message', () => {
    expect(validateRegex('a+')).toBeNull();
    expect(typeof validateRegex('a**')).toBe('string');
  });
});
