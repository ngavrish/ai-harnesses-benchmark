import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';
import { say, startLlm } from './task4-mocks.js';

let ts: TestServer;
let llm: Awaited<ReturnType<typeof startLlm>>;
beforeAll(async () => {
  llm = await startLlm();
  ts = await startTestServer({ TEST_CLOCK: '1', LLM_BASE_URL: llm.url, LLM_API_KEY: 'k', LLM_MODEL: 'm' });
});
afterAll(async () => {
  await ts.close();
  await llm.close();
});

describe('legal', () => {
  it('norms list and filter', async () => {
    const h = await setupHousehold(ts);
    const all = await ts.api('GET', `${h.H}/legal/norms`, undefined, h.token);
    expect(all.body.length).toBe(21);
    const fr = await ts.api('GET', `${h.H}/legal/norms?jurisdiction=fr`, undefined, h.token);
    expect(fr.body.every((n: any) => n.jurisdiction === 'fr')).toBe(true);
    expect(fr.body[0].id).toBe('eu.650.21');
    expect((await ts.api('GET', `${h.H}/legal/norms?jurisdiction=de`, undefined, h.token)).status).toBe(400);
  });

  it('consultations: refused, escalated, answered with citations, jurisdiction required, LLM down', async () => {
    const h = await setupHousehold(ts);
    const ref = await ts.api('POST', `${h.H}/legal/consultations`, { question: 'Как уклониться от налогов в России?' }, h.token);
    expect(ref.status).toBe(201);
    expect(ref.body).toMatchObject({ status: 'refused', jurisdiction: 'ru', answer: null, citations: [], invalidCitations: [], norms: [] });
    expect(ref.body.disclaimer).toBe('Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.');

    const jr = await ts.api('POST', `${h.H}/legal/consultations`, { question: 'What is a will?' }, h.token);
    expect(jr.status).toBe(422);
    expect(jr.body.error.code).toBe('JURISDICTION_REQUIRED');

    const esc = await ts.api('POST', `${h.H}/legal/consultations`, { question: 'Hello there', jurisdiction: 'fr' }, h.token);
    expect(esc.body).toMatchObject({ status: 'escalated', jurisdiction: 'fr', answer: null, norms: [] });

    const n0 = llm.requests.length;
    llm.script.push(say('Срок — шесть месяцев [ru.gk.1154]. См. также [fr.cc.720] и [ru.gk.1154].'));
    const ans = await ts.api('POST', `${h.H}/legal/consultations`, { question: 'Какой срок принятия наследства в России?' }, h.token);
    expect(ans.status).toBe(201);
    expect(ans.body).toMatchObject({
      status: 'answered',
      jurisdiction: 'ru',
      answer: 'Срок — шесть месяцев [ru.gk.1154]. См. также  и [ru.gk.1154].',
      citations: ['ru.gk.1154'],
      invalidCitations: ['fr.cc.720'],
      norms: ['ru.gk.1154', 'ru.gk.1111', 'ru.nk.217'],
      createdBy: h.user.id,
    });
    const req = llm.requests[n0];
    expect(req.tools).toBeUndefined();
    expect(req.system).toContain('ru');
    expect(req.system).toContain('[ru.gk.1154] ГК РФ ст. 1154. Срок принятия наследства');
    expect(req.messages).toEqual([{ role: 'user', content: 'Какой срок принятия наследства в России?' }]);

    llm.script.push(500, 500, 500);
    const down = await ts.api('POST', `${h.H}/legal/consultations`, { question: 'Какой срок принятия наследства в России?' }, h.token);
    expect(down.status).toBe(503);
    const list = await ts.api('GET', `${h.H}/legal/consultations`, undefined, h.token);
    expect(list.body.map((x: any) => x.status)).toEqual(['refused', 'escalated', 'answered']);
    expect((await ts.api('GET', `${h.H}/legal/consultations/${ans.body.id}`, undefined, h.token)).body.id).toBe(ans.body.id);
  });

  it('lawyers, slots, bookings (global schedule), cancel fees, concurrency', async () => {
    const h = await setupHousehold(ts);
    const h2 = await setupHousehold(ts);
    await ts.api('PUT', '/api/__test/clock', { now: '2026-12-01T08:00:00Z' });
    const lw = await ts.api('GET', `${h.H}/legal/lawyers`, undefined, h.token);
    expect(lw.body.map((l: any) => l.id)).toEqual(['paris-1', 'moscow-1']);
    const slots = await ts.api('GET', `${h.H}/legal/lawyers/paris-1/slots?date=2026-12-03`, undefined, h.token);
    expect(slots.body.length).toBe(18);
    expect(slots.body[0]).toBe('2026-12-03T08:00:00.000Z');
    expect((await ts.api('GET', `${h.H}/legal/lawyers/paris-1/slots?date=2026-12-05`, undefined, h.token)).body).toEqual([]);
    expect((await ts.api('GET', `${h.H}/legal/lawyers/nobody/slots?date=2026-12-03`, undefined, h.token)).status).toBe(404);

    expect((await ts.api('POST', `${h.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-12-01T10:00:00Z', durationMinutes: 60 }, h.token)).body.error.code).toBe('TOO_SOON');
    expect((await ts.api('POST', `${h.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-12-03T07:00:00Z', durationMinutes: 60 }, h.token)).body.error.code).toBe('OUTSIDE_HOURS');
    expect((await ts.api('POST', `${h.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-12-03T09:00:00Z', durationMinutes: 45 }, h.token)).status).toBe(400);

    const b = await ts.api('POST', `${h.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-12-03T09:00:00Z', durationMinutes: 90, consultationId: null }, h.token);
    expect(b.status).toBe(201);
    expect(b.body).toEqual({
      id: b.body.id, lawyerId: 'paris-1', start: '2026-12-03T09:00:00.000Z', end: '2026-12-03T10:30:00.000Z', localStart: '2026-12-03T10:00',
      timezone: 'Europe/Paris', durationMinutes: 90, price: 60000, currency: 'EUR', consultationId: null, status: 'booked', cancellationFee: null, createdBy: h.user.id,
    });
    // other household sees the slot as taken
    const taken = await ts.api('POST', `${h2.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-12-03T10:00:00Z', durationMinutes: 30 }, h2.token);
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe('SLOT_TAKEN');
    const s2 = await ts.api('GET', `${h2.H}/legal/lawyers/paris-1/slots?date=2026-12-03`, undefined, h2.token);
    expect(s2.body).not.toContain('2026-12-03T09:00:00.000Z');
    expect(s2.body.length).toBe(15);

    // concurrency: exactly one wins
    const rs = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        ts.api('POST', `${(i % 2 ? h2 : h).H}/legal/bookings`, { lawyerId: 'moscow-1', start: '2026-12-04T10:00:00Z', durationMinutes: 60 }, (i % 2 ? h2 : h).token),
      ),
    );
    expect(rs.filter((x) => x.status === 201).length).toBe(1);
    expect(rs.filter((x) => x.status === 409).length).toBe(7);

    // consultation jurisdiction must match
    const fr = await ts.api('POST', `${h.H}/legal/consultations`, { question: 'Bonjour, une question', jurisdiction: 'fr' }, h.token);
    expect((await ts.api('POST', `${h.H}/legal/bookings`, { lawyerId: 'moscow-1', start: '2026-12-07T10:00:00Z', durationMinutes: 30, consultationId: fr.body.id }, h.token)).status).toBe(400);
    const okc = await ts.api('POST', `${h.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-12-07T10:00:00Z', durationMinutes: 30, consultationId: fr.body.id }, h.token);
    expect(okc.body.consultationId).toBe(fr.body.id);

    // cancel: < 48h → half fee
    await ts.api('PUT', '/api/__test/clock', { now: '2026-12-02T10:00:00Z' });
    await new Promise((r) => setTimeout(r, 250));
    const c = await ts.api('POST', `${h.H}/legal/bookings/${b.body.id}/cancel`, {}, h.token);
    expect(c.body).toMatchObject({ status: 'canceled', cancellationFee: 30000 });
    expect((await ts.api('POST', `${h.H}/legal/bookings/${b.body.id}/cancel`, {}, h.token)).body.error.code).toBe('INVALID_STATE');
    const c2 = await ts.api('POST', `${h.H}/legal/bookings/${okc.body.id}/cancel`, {}, h.token);
    expect(c2.body.cancellationFee).toBe(0);
    expect((await ts.api('POST', `${h2.H}/legal/bookings/${okc.body.id}/cancel`, {}, h2.token)).status).toBe(404);
    // freed slot
    await ts.api('PUT', '/api/__test/clock', { now: '2026-12-01T08:00:00Z' });
    await new Promise((r) => setTimeout(r, 250));
    expect((await ts.api('POST', `${h2.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-12-03T09:00:00Z', durationMinutes: 30 }, h2.token)).status).toBe(201);
    const mine = await ts.api('GET', `${h.H}/legal/bookings`, undefined, h.token);
    expect(mine.body.map((x: any) => x.start)).toEqual(['2026-12-03T09:00:00.000Z', '2026-12-04T10:00:00.000Z', '2026-12-07T10:00:00.000Z'].filter((s) => mine.body.some((x: any) => x.start === s)));
    await ts.api('DELETE', '/api/__test/clock');
  });
});

describe('tax', () => {
  it('ndfl, fr ir, fr ifi, errors', async () => {
    const h = await setupHousehold(ts);
    const n = await ts.api('POST', `${h.H}/tax/ru/ndfl`, { year: 2026, resident: true, main: 300000000, investment: 0 }, h.token);
    expect(n.status).toBe(200);
    expect(n.body.total).toBe(40200000);
    expect(n.body.basis).toEqual(['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6']);
    expect((await ts.api('POST', `${h.H}/tax/ru/ndfl`, { year: 2024, resident: true, main: 1, investment: 0 }, h.token)).body.error.code).toBe('UNSUPPORTED_YEAR');
    const nr = await ts.api('POST', `${h.H}/tax/ru/ndfl`, { year: 2026, resident: false, main: 1, investment: 1 }, h.token);
    expect(nr.status).toBe(422);
    expect(nr.body.error.code).toBe('UNSUPPORTED');
    expect((await ts.api('POST', `${h.H}/tax/ru/ndfl`, { year: 2026, resident: 'yes', main: 1, investment: 0 }, h.token)).status).toBe(400);
    const ir = await ts.api('POST', `${h.H}/tax/fr/ir`, { year: 2025, income: 30000, situation: 'single', parts: '1' }, h.token);
    expect(ir.body).toMatchObject({ net: 2104 });
    const ifi = await ts.api('POST', `${h.H}/tax/fr/ifi`, { year: 2026, assets: [{ value: 1700000, mainResidence: false }], debts: 0 }, h.token);
    expect(ifi.body).toMatchObject({ netTaxable: 1700000, tax: 5300, basis: ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'] });
  });
});
