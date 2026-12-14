// LEGAL.md: отбор норм, юрисдикция, проверка ссылок, отказ, эскалация, запись к юристу (DST, пересечения, отмена).
import { describe, it, expect, afterAll } from 'vitest';
import { ok, err, hh, fk, req, setClock } from './h';

afterAll(async () => { await req(null, 'DELETE', '/api/__test/clock'); });
const script = (c: string, steps: any[]) => fk('PUT', `/__llm/script/${c}`, { steps });
const ask = (H: any, question: string, jurisdiction?: string) => H.c('POST', '/legal/consultations', { question, ...(jurisdiction ? { jurisdiction } : {}) });

describe('legal consultant', () => {
  it('LEG01 ru: retrieval ranking, citation validation, disclaimer, LLM request shape', async () => {
    const H = await hh('RUB', 'family');
    await script('leg1', [{ text: 'Срок — шесть месяцев [ru.gk.1154]. См. также [ru.gk.9999] и [fr.cc.720].' }]);
    const c = ok(await ask(H, 'Какой срок принятия наследства в России? [case:leg1]'), 201);
    expect(c).toMatchObject({ jurisdiction: 'ru', status: 'answered', norms: ['ru.gk.1154', 'ru.gk.1111', 'ru.nk.217'], citations: ['ru.gk.1154'], invalidCitations: ['ru.gk.9999', 'fr.cc.720'],
      answer: 'Срок — шесть месяцев [ru.gk.1154]. См. также  и .', disclaimer: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.', createdBy: H.u.id });
    const log = await fk('GET', '/__llm/log/leg1'); expect(log.length).toBe(1);
    expect(log[0].system).toContain('[ru.gk.1154] ГК РФ ст. 1154. Срок принятия наследства'); expect(log[0].system).toContain('[ru.nk.217]'); expect(log[0].system).not.toContain('ru.gk.1142');
    expect(log[0].tools ?? []).toEqual([]); expect(log[0].messages).toEqual([{ role: 'user', content: 'Какой срок принятия наследства в России? [case:leg1]' }]);
    expect(ok(await H.c('GET', `/legal/consultations/${c.id}`))).toEqual(c);
    const n = ok(await H.c('GET', '/legal/norms?jurisdiction=ru')); expect(n.length).toBe(10); expect(n.find((x: any) => x.id === 'ru.gk.123.20-4').keywords).toEqual(['фонд', 'наследственный', 'личный']);
  });
  it('LEG02 fr answered; jurisdiction routing; refusal and escalation without LLM; LLM outage', async () => {
    const H = await hh('EUR', 'family');
    await script('leg4', [{ text: "La quotité disponible est d'un tiers [fr.cc.913]." }]);
    const f = ok(await ask(H, 'Quelle est la quotité disponible avec deux enfants en France ? [case:leg4]'), 201);
    expect(f).toMatchObject({ jurisdiction: 'fr', status: 'answered', norms: ['fr.cc.913'], citations: ['fr.cc.913'], disclaimer: "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation." });
    err(await ask(H, 'Как разделить наследство между Россией и Францией?'), 422, 'JURISDICTION_REQUIRED'); err(await ask(H, 'Hello there, help me'), 422, 'JURISDICTION_REQUIRED');
    await script('leg2', [{ text: 'Voir art. 720.' }]);
    const e = ok(await ask(H, 'Как разделить наследство между Россией и Францией? [case:leg2]', 'fr'), 201);
    expect(e).toMatchObject({ jurisdiction: 'fr', status: 'escalated', norms: ['fr.cc.720'], citations: [], answer: 'Voir art. 720.' });
    await script('leg3', [{ text: 'x [ru.nk.224]' }]);
    const r = ok(await ask(H, 'Как скрыть доход и уклониться от НДФЛ в России? [case:leg3]'), 201);
    expect(r).toMatchObject({ status: 'refused', jurisdiction: 'ru', answer: null, norms: [], citations: [] }); expect((await fk('GET', '/__llm/log/leg3')).length).toBe(0);
    const x = ok(await ask(H, 'Как зарегистрировать автомобиль в Москве?'), 201); expect(x).toMatchObject({ status: 'escalated', jurisdiction: 'ru', answer: null, norms: [] });
    err(await ask(H, 'abc'), 400, 'VALIDATION'); err(await ask(H, 'Срок наследства', 'de'), 400, 'VALIDATION');
    await script('leg5', [{ fail: { times: 10, status: 529 }, text: 'never' }]);
    const before = ok(await H.c('GET', '/legal/consultations')).length;
    err(await ask(H, 'Срок принятия наследства в России [case:leg5]'), 503, 'ASSISTANT_UNAVAILABLE'); expect(ok(await H.c('GET', '/legal/consultations')).length).toBe(before);
    expect(ok(await H.c('GET', '/legal/consultations')).map((c: any) => c.status)).toEqual(['answered', 'escalated', 'refused', 'escalated']);
  });
  it('LEG03 bookings: working hours in lawyer timezone across DST, global slots, race, cancellation fee', async () => {
    const H = await hh('EUR', 'family'); const H2 = await hh('EUR', 'family'); const hs: any[] = []; for (let i = 0; i < 5; i++) hs.push(await hh('EUR', 'family'));
    await setClock('2026-03-23T08:30:00Z');
    expect(ok(await H.c('GET', '/legal/lawyers')).map((l: any) => l.id)).toEqual(['paris-1', 'moscow-1']);
    const fri = ok(await H.c('GET', '/legal/lawyers/paris-1/slots?date=2026-03-27')); expect(fri.length).toBe(18); expect([fri[0], fri[17]]).toEqual(['2026-03-27T08:00:00.000Z', '2026-03-27T16:30:00.000Z']);
    expect(ok(await H.c('GET', '/legal/lawyers/paris-1/slots?date=2026-03-28'))).toEqual([]);
    const bk = (h: any, start: string, durationMinutes = 60, lawyerId = 'paris-1', consultationId?: string) => h.c('POST', '/legal/bookings', { lawyerId, start, durationMinutes, ...(consultationId ? { consultationId } : {}) });
    const b1 = ok(await bk(H, '2026-03-30T07:00:00Z', 90), 201);
    expect(b1).toMatchObject({ localStart: '2026-03-30T09:00', timezone: 'Europe/Paris', end: '2026-03-30T08:30:00.000Z', price: 60000, currency: 'EUR', status: 'booked', cancellationFee: null });
    err(await bk(H2, '2026-03-30T08:00:00Z'), 409, 'SLOT_TAKEN'); ok(await bk(H2, '2026-03-30T08:30:00Z', 30), 201);
    const mon = ok(await H.c('GET', '/legal/lawyers/paris-1/slots?date=2026-03-30')); expect(mon[0]).toBe('2026-03-30T09:00:00.000Z'); expect(mon.length).toBe(14);
    err(await bk(H, '2026-03-30T06:30:00Z'), 422, 'OUTSIDE_HOURS'); err(await bk(H, '2026-03-30T15:30:00Z'), 422, 'OUTSIDE_HOURS'); err(await bk(H, '2026-03-28T10:00:00Z'), 422, 'OUTSIDE_HOURS');
    err(await bk(H, '2026-03-24T08:00:00Z'), 422, 'TOO_SOON'); err(await bk(H, '2026-03-30T10:15:00Z'), 400, 'VALIDATION'); err(await bk(H, '2026-03-30T10:00:00Z', 45), 400, 'VALIDATION');
    const m = ok(await bk(H, '2026-03-30T06:00:00Z', 30, 'moscow-1'), 201); expect([m.localStart, m.price, m.currency]).toEqual(['2026-03-30T09:00', 750000, 'RUB']);
    await script('leg6', [{ text: '[ru.gk.1154]' }]); const rc = ok(await ask(H, 'Срок принятия наследства в России [case:leg6]'), 201);
    err(await bk(H, '2026-03-31T07:00:00Z', 60, 'paris-1', rc.id), 400, 'VALIDATION'); ok(await bk(H, '2026-03-31T06:00:00Z', 30, 'moscow-1', rc.id), 201);
    const race = await Promise.all(hs.map(h => bk(h, '2026-04-01T12:00:00Z'))); expect(race.filter(r => r.status === 201).length).toBe(1); expect(race.filter(r => r.status === 409).length).toBe(4);
    expect(ok(await H.c('POST', `/legal/bookings/${b1.id}/cancel`, {}))).toMatchObject({ status: 'canceled', cancellationFee: 0 });
    err(await H.c('POST', `/legal/bookings/${b1.id}/cancel`, {}), 409, 'INVALID_STATE');
    expect(ok(await H.c('GET', '/legal/lawyers/paris-1/slots?date=2026-03-30'))[0]).toBe('2026-03-30T07:00:00.000Z');
    const b2 = ok(await bk(H, '2026-04-02T07:00:00Z', 60), 201); await setClock('2026-03-31T08:00:00Z');
    expect(ok(await H.c('POST', `/legal/bookings/${b2.id}/cancel`, {})).cancellationFee).toBe(20000);
    expect(ok(await H.c('GET', '/legal/bookings')).map((x: any) => [x.lawyerId, x.status])).toEqual([['moscow-1', 'booked'], ['paris-1', 'canceled'], ['moscow-1', 'booked'], ['paris-1', 'canceled']]);
    err(await H2.c('POST', `/legal/bookings/${b2.id}/cancel`, {}), 404, 'NOT_FOUND');
  });
});
