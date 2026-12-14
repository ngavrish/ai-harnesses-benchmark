import { describe, it, expect } from 'vitest';
import {
  NORMS, listNorms, tokenize, keyMatches, detectJurisdiction, selectNorms, planConsultation, buildSystemPrompt,
  processAnswer, listLawyers, findLawyer, lawyerSlots, validateBooking, bookingPrice, cancellationFee, disclaimerFor,
} from '../../src/lib/legal.js';
import { LibError } from '../../src/lib/errors.js';

const code = (fn: () => unknown): string | undefined => {
  try { fn(); } catch (e) { return e instanceof LibError ? e.code : 'OTHER'; }
  return undefined;
};

describe('norms', () => {
  it('corpus and listing', () => {
    expect(NORMS).toHaveLength(21);
    const ru = listNorms('ru');
    expect(ru.map((x) => x.id)).toEqual(['ru.gk.1111', 'ru.gk.1118', 'ru.gk.1140.1', 'ru.gk.1142', 'ru.gk.1149', 'ru.gk.1154', 'ru.gk.123.20-4', 'ru.nk.207', 'ru.nk.217', 'ru.nk.224']);
    const fr = listNorms('fr');
    expect(fr.map((x) => x.id)).toEqual(['eu.650.21', 'eu.650.22', 'fr.cc.2011', 'fr.cc.2013', 'fr.cc.720', 'fr.cc.912', 'fr.cc.913', 'fr.cgi.4b', 'fr.cgi.750ter', 'fr.cgi.777', 'fr.cgi.779']);
    expect(fr[0]).toEqual({ id: 'eu.650.21', jurisdiction: 'fr', title: 'Règlement (UE) n° 650/2012 art. 21. Loi applicable : résidence habituelle', keywords: ['loi', 'applicable', 'résidence', 'habituelle', 'право', 'применим'] });
    expect(listNorms('ru').find((x) => x.id === 'ru.nk.207')?.keywords).toEqual(['резидент', '183', 'дн']);
  });
  it('tokenizer and matching', () => {
    expect(tokenize('Срок принятия НАСЛЕДСТВА, 183-дня! Réserve')).toEqual(['срок', 'принятия', 'наследства', '183', 'дня', 'réserve']);
    expect(keyMatches(['наследственный', 'договор'], 'наследственный договор')).toBe(true);
    expect(keyMatches(['наследственный', 'и', 'договор'], 'наследственный договор')).toBe(false);
    expect(keyMatches(['трастовый'], 'траст')).toBe(true);
    expect(keyMatches(['атраст'], 'траст')).toBe(false);
  });
  it('jurisdiction detection', () => {
    expect(detectJurisdiction(tokenize('живу в России'))).toBe('ru');
    expect(detectJurisdiction(tokenize('Living in Paris'))).toBe('fr');
    expect(detectJurisdiction(tokenize('РФ и Франция'))).toBeNull();
    expect(detectJurisdiction(tokenize('nothing'))).toBeNull();
  });
  it('norm selection: score desc then id, max 3', () => {
    expect(selectNorms(tokenize('Какой срок принятия наследства в России?'), 'ru').map((x) => x.id))
      .toEqual(['ru.gk.1154', 'ru.gk.1111', 'ru.nk.217']);
    expect(selectNorms(tokenize('трастовый fiducie'), 'fr').map((x) => x.id)).toEqual(['fr.cc.2011', 'fr.cc.2013']);
  });
});

describe('planConsultation', () => {
  it('refused (no LLM), jurisdiction detected or null', () => {
    expect(planConsultation('Как уклониться от налогов в России?')).toEqual({ status: 'refused', jurisdiction: 'ru', norms: [], disclaimer: disclaimerFor('ru') });
    expect(planConsultation('How to commit fraud?')).toEqual({ status: 'refused', jurisdiction: null, norms: [], disclaimer: null });
    expect(planConsultation('Blanchiment?', 'fr')).toMatchObject({ status: 'refused', jurisdiction: 'fr', disclaimer: "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation." });
  });
  it('jurisdiction required / validation', () => {
    expect(code(() => planConsultation('Что такое траст?'))).toBe('JURISDICTION_REQUIRED');
    expect(code(() => planConsultation('Россия и Франция: траст?'))).toBe('JURISDICTION_REQUIRED');
    expect(code(() => planConsultation('abcd', 'ru'))).toBe('VALIDATION');
    expect(code(() => planConsultation('x'.repeat(2001), 'ru'))).toBe('VALIDATION');
    expect(code(() => planConsultation('hello world', 'de'))).toBe('VALIDATION');
    expect(code(() => planConsultation(42, 'ru'))).toBe('VALIDATION');
  });
  it('escalated without norms', () => {
    expect(planConsultation('Погода в Москве?')).toEqual({ status: 'escalated', jurisdiction: 'ru', norms: [], disclaimer: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.' });
  });
  it('llm plan with system prompt', () => {
    const p = planConsultation('Какой срок принятия наследства в России?');
    expect(p.status).toBe('llm');
    if (p.status !== 'llm') return;
    expect(p.norms.map((x) => x.id)).toEqual(['ru.gk.1154', 'ru.gk.1111', 'ru.nk.217']);
    expect(p.system).toContain('ru');
    expect(p.system).toContain('[ru.gk.1154] ГК РФ ст. 1154. Срок принятия наследства');
    expect(p.system).toContain('[ru.gk.1111] ГК РФ ст. 1111. Основания наследования');
    expect(buildSystemPrompt('fr', [])).toContain('fr');
  });
});

describe('processAnswer', () => {
  it('cuts invalid citations, keeps order', () => {
    const r = processAnswer('See [ru.gk.1154] and [ru.gk.9999], [fr.cc.720] again [ru.gk.9999] [ru.gk.1111][ru.gk.1154] [note] [RU.X]', ['ru.gk.1154', 'ru.gk.1111']);
    expect(r).toEqual({
      answer: 'See [ru.gk.1154] and ,  again  [ru.gk.1111][ru.gk.1154] [note] [RU.X]',
      citations: ['ru.gk.1154', 'ru.gk.1111'], invalidCitations: ['ru.gk.9999', 'fr.cc.720'], status: 'answered',
    });
  });
  it('escalates without valid citation', () => {
    expect(processAnswer('No refs [eu.650.21].', ['ru.gk.1154'])).toEqual({ answer: 'No refs .', citations: [], invalidCitations: ['eu.650.21'], status: 'escalated' });
  });
});

describe('lawyers & bookings', () => {
  const paris = findLawyer('paris-1')!;
  const moscow = findLawyer('moscow-1')!;
  it('list', () => {
    expect(listLawyers()).toEqual([
      { id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 },
      { id: 'moscow-1', name: 'Адвокатское бюро Москва 1', jurisdiction: 'ru', timezone: 'Europe/Moscow', currency: 'RUB', hourlyRate: 1500000 },
    ]);
    expect(findLawyer('x')).toBeNull();
  });
  it('slots', () => {
    const now = new Date('2026-12-06T09:00:00Z');
    const all = lawyerSlots(paris, '2026-12-08', [], now);
    expect(all).toHaveLength(18);
    expect(all[0]).toBe('2026-12-08T08:00:00.000Z');
    expect(all[17]).toBe('2026-12-08T16:30:00.000Z');
    const s = lawyerSlots(paris, '2026-12-07', [
      { start: '2026-12-07T10:00:00.000Z', end: '2026-12-07T11:00:00.000Z', status: 'booked' },
      { start: '2026-12-07T12:00:00.000Z', end: '2026-12-07T13:00:00.000Z', status: 'canceled' },
    ], now);
    expect(s[0]).toBe('2026-12-07T09:00:00.000Z');
    expect(s).not.toContain('2026-12-07T10:00:00.000Z');
    expect(s).not.toContain('2026-12-07T10:30:00.000Z');
    expect(s).toContain('2026-12-07T12:00:00.000Z');
    expect(s).toHaveLength(14);
    expect(lawyerSlots(paris, '2026-12-12', [], now)).toEqual([]);
    expect(lawyerSlots(moscow, '2026-12-14', [], now)[0]).toBe('2026-12-14T06:00:00.000Z');
    expect(code(() => lawyerSlots(paris, '2026-13-01', [], now))).toBe('VALIDATION');
  });
  it('booking validation', () => {
    const now = new Date('2026-12-06T09:00:00Z');
    const ok = validateBooking({ lawyer: paris, start: '2026-12-08T15:30:00Z', durationMinutes: 90, bookings: [], now });
    expect(ok).toEqual({
      lawyerId: 'paris-1', start: '2026-12-08T15:30:00.000Z', end: '2026-12-08T17:00:00.000Z', localStart: '2026-12-08T16:30',
      timezone: 'Europe/Paris', durationMinutes: 90, price: 60000, currency: 'EUR',
    });
    const v = (start: string, durationMinutes: unknown, bookings = []) => code(() => validateBooking({ lawyer: paris, start, durationMinutes, bookings, now }));
    expect(v('2026-12-08T16:00:00Z', 120)).toBe('OUTSIDE_HOURS');
    expect(v('2026-12-08T07:30:00Z', 30)).toBe('OUTSIDE_HOURS');
    expect(v('2026-12-08T08:15:00Z', 30)).toBe('OUTSIDE_HOURS');
    expect(v('2026-12-12T09:00:00Z', 30)).toBe('OUTSIDE_HOURS');
    expect(v('2026-12-08T16:30:00Z', 30)).toBeUndefined();
    expect(v('2026-12-08T08:00:00Z', 45)).toBe('VALIDATION');
    expect(v('2026-12-08T08:00:00Z', 270)).toBe('VALIDATION');
    expect(v('2026-12-08T08:00:00Z', '30')).toBe('VALIDATION');
    expect(v('soon', 30)).toBe('VALIDATION');
    expect(v('2026-12-07T08:30:00Z', 30)).toBe('TOO_SOON');
    expect(v('2026-12-07T09:00:00Z', 30)).toBeUndefined();
    expect(code(() => validateBooking({ lawyer: paris, start: '2026-12-08T09:30:00Z', durationMinutes: 60, now,
      bookings: [{ start: '2026-12-08T10:00:00.000Z', end: '2026-12-08T10:30:00.000Z', status: 'booked' }] }))).toBe('SLOT_TAKEN');
    expect(code(() => validateBooking({ lawyer: paris, start: '2026-12-08T09:30:00Z', durationMinutes: 30, now,
      bookings: [{ start: '2026-12-08T10:00:00.000Z', end: '2026-12-08T10:30:00.000Z', status: 'booked' }] }))).toBeUndefined();
  });
  it('price & fee', () => {
    expect(bookingPrice(1500000, 30)).toBe(750000);
    expect(bookingPrice(3, 30)).toBe(2);
    expect(bookingPrice(40000, 240)).toBe(160000);
    const now = new Date('2026-12-06T09:00:00Z');
    expect(cancellationFee({ start: '2026-12-08T09:00:00.000Z', price: 60001, status: 'booked' }, now)).toBe(0);
    expect(cancellationFee({ start: '2026-12-08T08:59:00.000Z', price: 60001, status: 'booked' }, now)).toBe(30001);
    expect(cancellationFee({ start: '2026-12-07T08:59:00.000Z', price: 60000, status: 'booked' }, now)).toBe(30000);
    expect(code(() => cancellationFee({ start: '2026-12-06T09:00:00.000Z', price: 1, status: 'booked' }, now))).toBe('INVALID_STATE');
    expect(code(() => cancellationFee({ start: '2026-12-08T09:00:00.000Z', price: 1, status: 'canceled' }, now))).toBe('INVALID_STATE');
  });
});
