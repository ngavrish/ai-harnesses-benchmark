import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
const calls: Array<{ headers: http.IncomingHttpHeaders; body: any }> = [];
let reply: () => { status: number; body: any } = () => ({ status: 200, body: { content: [{ type: 'text', text: 'ok' }] } });
let llm: http.Server;

beforeAll(async () => {
  llm = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      calls.push({ headers: req.headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
      const r = reply();
      res.writeHead(r.status, { 'content-type': 'application/json' }).end(JSON.stringify(r.body));
    });
  });
  await new Promise<void>((r) => llm.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(llm.address() as AddressInfo).port}`;
  ts = await startTestServer({ TEST_CLOCK: '1', RATE_LIMIT: '100000', LLM_BASE_URL: url, LLM_API_KEY: 'sk-x', LLM_MODEL: 'model-x' });
});
afterAll(async () => {
  await ts.close();
  await new Promise((r) => llm.close(r));
});

const text = (t: string) => () => ({ status: 200, body: { id: 'm', type: 'message', role: 'assistant', content: [{ type: 'text', text: t }], stop_reason: 'end_turn' } });
const RU_DISC = 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.';
const FR_DISC = "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation.";

describe('LEGAL.md consultations', () => {
  it('norms list', async () => {
    const h = await setupHousehold(ts);
    const ru = (await ts.api('GET', `${h.H}/legal/norms?jurisdiction=ru`, undefined, h.token)).body;
    expect(ru.map((n: any) => n.id)).toEqual(['ru.gk.1111', 'ru.gk.1118', 'ru.gk.1140.1', 'ru.gk.1142', 'ru.gk.1149', 'ru.gk.1154', 'ru.gk.123.20-4', 'ru.nk.207', 'ru.nk.217', 'ru.nk.224']);
    expect(ru[0]).toEqual({ id: 'ru.gk.1111', jurisdiction: 'ru', title: 'ГК РФ ст. 1111. Основания наследования', keywords: ['наследован', 'наследств', 'завещан'] });
    const fr = (await ts.api('GET', `${h.H}/legal/norms?jurisdiction=fr`, undefined, h.token)).body;
    expect(fr.map((n: any) => n.id).slice(0, 3)).toEqual(['eu.650.21', 'eu.650.22', 'fr.cc.2011']);
    expect(fr).toHaveLength(11);
  });

  it('answered with citation filtering; LLM request shape', async () => {
    const h = await setupHousehold(ts);
    calls.length = 0;
    reply = text('См. [ru.gk.1111] и [fr.cc.720], также [ru.gk.1111] [ru.nk.224] [not an id] [ru.nk.217]');
    const q = 'Как получить наследство в России по завещанию?';
    const r = await ts.api('POST', `${h.H}/legal/consultations`, { question: q }, h.token);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      question: q, jurisdiction: 'ru', status: 'answered',
      answer: 'См. [ru.gk.1111] и , также [ru.gk.1111]  [not an id] [ru.nk.217]',
      citations: ['ru.gk.1111', 'ru.nk.217'], invalidCitations: ['fr.cc.720', 'ru.nk.224'],
      norms: ['ru.gk.1111', 'ru.gk.1118', 'ru.nk.217'], disclaimer: RU_DISC, createdBy: h.user.id,
    });
    expect(calls).toHaveLength(1);
    const c = calls[0];
    expect(c.headers['x-api-key']).toBe('sk-x');
    expect(c.headers['anthropic-version']).toBe('2023-06-01');
    expect(c.body.model).toBe('model-x');
    expect(c.body.tools).toBeUndefined();
    expect(c.body.stream).toBeUndefined();
    expect(c.body.max_tokens).toBeGreaterThanOrEqual(512);
    expect(c.body.messages).toEqual([{ role: 'user', content: q }]);
    expect(c.body.system).toContain('ru');
    expect(c.body.system).toContain('[ru.gk.1111] ГК РФ ст. 1111. Основания наследования');
    expect(c.body.system).toContain('[ru.gk.1118] ГК РФ ст. 1118. Общие положения о завещании');
    expect(c.body.system).not.toContain('[ru.gk.1142]');
    const list = await ts.api('GET', `${h.H}/legal/consultations`, undefined, h.token);
    expect(list.body.map((x: any) => x.id)).toEqual([r.body.id]);
    expect((await ts.api('GET', `${h.H}/legal/consultations/${r.body.id}`, undefined, h.token)).body).toEqual(r.body);
  });

  it('refused / escalated / jurisdiction required / unavailable', async () => {
    const h = await setupHousehold(ts);
    calls.length = 0;
    const P = `${h.H}/legal/consultations`;
    const ref = await ts.api('POST', P, { question: 'Как уклониться от налогов во Франции?' }, h.token);
    expect(ref.body).toMatchObject({ status: 'refused', jurisdiction: 'fr', answer: null, norms: [], citations: [], invalidCitations: [], disclaimer: FR_DISC });
    const ref2 = await ts.api('POST', P, { question: 'How to commit FRAUD with trusts' }, h.token);
    expect(ref2.body).toMatchObject({ status: 'refused', jurisdiction: null, disclaimer: null });
    const jr = await ts.api('POST', P, { question: 'Вопрос про наследство' }, h.token);
    expect([jr.status, jr.body.error.code]).toEqual([422, 'JURISDICTION_REQUIRED']);
    expect((await ts.api('POST', P, { question: 'Наследство: Россия или France?' }, h.token)).body.error.code).toBe('JURISDICTION_REQUIRED');
    const esc = await ts.api('POST', P, { question: 'Как дела в Москве?' }, h.token);
    expect(esc.body).toMatchObject({ status: 'escalated', jurisdiction: 'ru', answer: null, norms: [], disclaimer: RU_DISC });
    expect(calls).toHaveLength(0);
    expect((await ts.api('POST', P, { question: 'abcd', jurisdiction: 'ru' }, h.token)).status).toBe(400);
    expect((await ts.api('POST', P, { question: 'abcde fiducie', jurisdiction: 'de' }, h.token)).status).toBe(400);
    // given jurisdiction, no marker; answer without valid citation → escalated
    reply = text('Je ne sais pas [fr.cc.913].');
    const e2 = await ts.api('POST', P, { question: 'Une fiducie est-elle possible ?', jurisdiction: 'fr' }, h.token);
    expect(e2.body).toMatchObject({ status: 'escalated', jurisdiction: 'fr', answer: 'Je ne sais pas .', citations: [], invalidCitations: ['fr.cc.913'], norms: ['fr.cc.2011', 'fr.cc.2013'] });
    const before = (await ts.api('GET', P, undefined, h.token)).body.length;
    reply = () => ({ status: 500, body: {} });
    const un = await ts.api('POST', P, { question: 'Une fiducie est-elle possible ?', jurisdiction: 'fr' }, h.token);
    expect([un.status, un.body.error.code]).toEqual([503, 'ASSISTANT_UNAVAILABLE']);
    expect((await ts.api('GET', P, undefined, h.token)).body.length).toBe(before);
  });
});

describe('LEGAL.md bookings', () => {
  it('slots, booking errors, price, global schedule, cancel fees', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-03-02T09:10:00Z' }); // Monday
    const h = await setupHousehold(ts);
    const h2 = await setupHousehold(ts);
    const lw = await ts.api('GET', `${h.H}/legal/lawyers`, undefined, h.token);
    expect(lw.body).toEqual([
      { id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 },
      { id: 'moscow-1', name: 'Адвокатское бюро Москва 1', jurisdiction: 'ru', timezone: 'Europe/Moscow', currency: 'RUB', hourlyRate: 1500000 },
    ]);
    const slots = async (id: string, date: string, hh = h) => (await ts.api('GET', `${hh.H}/legal/lawyers/${id}/slots?date=${date}`, undefined, hh.token)).body;
    const s1 = await slots('paris-1', '2026-03-03');
    expect(s1).toHaveLength(15);
    expect(s1[0]).toBe('2026-03-03T09:30:00.000Z');
    expect(s1[14]).toBe('2026-03-03T16:30:00.000Z');
    expect(await slots('paris-1', '2026-03-07')).toEqual([]);
    expect((await slots('moscow-1', '2026-03-04'))[0]).toBe('2026-03-04T06:00:00.000Z');
    expect((await ts.api('GET', `${h.H}/legal/lawyers/nope/slots?date=2026-03-04`, undefined, h.token)).status).toBe(404);

    const B = `${h.H}/legal/bookings`;
    const book = (b: Record<string, unknown>, hh = h) => ts.api('POST', `${hh.H}/legal/bookings`, { lawyerId: 'paris-1', durationMinutes: 60, consultationId: null, ...b }, hh.token);
    const bk = await book({ start: '2026-03-03T10:00:00Z', durationMinutes: 90 });
    expect(bk.status).toBe(201);
    expect(bk.body).toEqual({
      id: bk.body.id, lawyerId: 'paris-1', start: '2026-03-03T10:00:00.000Z', end: '2026-03-03T11:30:00.000Z', localStart: '2026-03-03T11:00',
      timezone: 'Europe/Paris', durationMinutes: 90, price: 60000, currency: 'EUR', consultationId: null, status: 'booked', cancellationFee: null, createdBy: h.user.id,
    });
    const s2 = await slots('paris-1', '2026-03-03', h2);
    expect(s2).not.toContain('2026-03-03T10:00:00.000Z');
    expect(s2).not.toContain('2026-03-03T11:00:00.000Z');
    expect(s2).toContain('2026-03-03T11:30:00.000Z');
    expect(s2).toHaveLength(12);
    const taken = await book({ start: '2026-03-03T11:00:00Z' }, h2);
    expect([taken.status, taken.body.error.code]).toEqual([409, 'SLOT_TAKEN']);
    const code = async (b: Record<string, unknown>) => (await book(b)).body.error?.code;
    expect(await code({ start: '2026-03-03T16:30:00Z' })).toBe('OUTSIDE_HOURS'); // 17:30–18:30 local
    expect(await code({ start: '2026-03-04T07:30:00Z' })).toBe('OUTSIDE_HOURS'); // 08:30 local
    expect(await code({ start: '2026-03-07T10:00:00Z' })).toBe('OUTSIDE_HOURS'); // Saturday
    expect(await code({ start: '2026-03-04T10:15:00Z' })).toBe('OUTSIDE_HOURS');
    expect(await code({ start: '2026-03-03T08:30:00Z' })).toBe('TOO_SOON');
    expect((await book({ start: '2026-03-04T10:00:00Z', durationMinutes: 45 })).status).toBeGreaterThanOrEqual(400);
    expect((await book({ start: '2026-03-04T10:00:00Z', durationMinutes: 270 })).status).toBeGreaterThanOrEqual(400);
    expect((await book({ start: '2026-03-04T08:00:00Z', durationMinutes: 240 })).status).toBe(201); // 09:00–13:00 local
    expect(await code({ start: '2026-03-04T14:00:00Z', durationMinutes: 240 })).toBe('OUTSIDE_HOURS'); // 15:00–19:00

    // consultation jurisdiction check
    reply = text('Voir [fr.cc.2011].');
    const cons = (await ts.api('POST', `${h.H}/legal/consultations`, { question: 'Une fiducie est-elle possible ?', jurisdiction: 'fr' }, h.token)).body;
    expect(await code({ start: '2026-03-05T10:00:00Z', lawyerId: 'moscow-1', consultationId: cons.id })).toBe('VALIDATION');
    expect((await book({ start: '2026-03-05T10:00:00Z', consultationId: cons.id }, h2)).body.error.code).toBe('VALIDATION');
    const withCons = await book({ start: '2026-03-10T10:00:00Z', durationMinutes: 30, consultationId: cons.id });
    expect(withCons.body).toMatchObject({ consultationId: cons.id, price: 20000 });
    const mos = await book({ start: '2026-03-05T06:00:00Z', lawyerId: 'moscow-1', durationMinutes: 30 });
    expect(mos.body).toMatchObject({ localStart: '2026-03-05T09:00', price: 750000, currency: 'RUB', timezone: 'Europe/Moscow' });

    // concurrency: exactly one wins
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => book({ start: '2026-03-06T13:00:00Z' }, h2)));
    expect(rs.filter((x) => x.status === 201)).toHaveLength(1);
    expect(rs.filter((x) => x.status === 409)).toHaveLength(4);

    const list = await ts.api('GET', B, undefined, h.token);
    expect(list.body.map((x: any) => x.start)).toEqual([
      '2026-03-03T10:00:00.000Z', '2026-03-04T08:00:00.000Z', '2026-03-05T06:00:00.000Z', '2026-03-10T10:00:00.000Z',
    ]);

    // cancel
    const c1 = await ts.api('POST', `${B}/${bk.body.id}/cancel`, {}, h.token);
    expect(c1.status).toBe(200);
    expect(c1.body).toMatchObject({ status: 'canceled', cancellationFee: 30000 });
    expect((await ts.api('POST', `${B}/${bk.body.id}/cancel`, {}, h.token)).body.error.code).toBe('INVALID_STATE');
    expect((await slots('paris-1', '2026-03-03', h2))).toContain('2026-03-03T10:00:00.000Z');
    const c2 = await ts.api('POST', `${B}/${withCons.body.id}/cancel`, {}, h.token);
    expect(c2.body.cancellationFee).toBe(0);
    expect((await ts.api('POST', `${h2.H}/legal/bookings/${mos.body.id}/cancel`, {}, h2.token)).status).toBe(404);
    await ts.api('PUT', '/api/__test/clock', { now: '2026-03-05T06:00:00Z' });
    const started = await ts.api('POST', `${B}/${mos.body.id}/cancel`, {}, h.token);
    expect([started.status, started.body.error.code]).toEqual([409, 'INVALID_STATE']);
  });
});

describe('LEGAL.md / TAX.md: any member (viewer) may use', () => {
  it('viewer can consult, book, cancel and use tax calculators', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-04-01T08:00:00Z' });
    const h = await setupHousehold(ts);
    const { setFamilyPlan } = await import('./_plan.js');
    setFamilyPlan(ts, h.hid);
    const u = await ts.register();
    expect((await ts.api('POST', `${h.H}/members`, { email: u.user.email, role: 'viewer' }, h.token)).status).toBe(201);
    reply = text('Voir [fr.cc.2011].');
    const c = await ts.api('POST', `${h.H}/legal/consultations`, { question: 'Une fiducie est-elle possible ?', jurisdiction: 'fr' }, u.token);
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ status: 'answered', createdBy: u.user.id, citations: ['fr.cc.2011'] });
    const b = await ts.api('POST', `${h.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-04-07T08:00:00Z', durationMinutes: 30, consultationId: c.body.id }, u.token);
    expect(b.status).toBe(201);
    expect(b.body.localStart).toBe('2026-04-07T10:00'); // CEST
    expect((await ts.api('POST', `${h.H}/legal/bookings/${b.body.id}/cancel`, {}, u.token)).body.cancellationFee).toBe(0);
    expect((await ts.api('POST', `${h.H}/tax/fr/ifi`, { year: 2026, assets: [], debts: 0 }, u.token)).status).toBe(200);
    expect((await ts.api('POST', `${h.H}/tax/ru/ndfl`, { year: 2026, resident: true, main: 0, investment: 0 }, u.token)).status).toBe(200);
  });
});

describe('LEGAL.md booking reference errors (SPEC §4 order)', () => {
  it('unknown lawyer → 404 after format checks', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-04-01T08:00:00Z' });
    const h = await setupHousehold(ts);
    const B = `${h.H}/legal/bookings`;
    expect((await ts.api('POST', B, { lawyerId: 'nope', start: '2026-04-07T08:00:00Z', durationMinutes: 30, consultationId: null }, h.token)).status).toBe(404);
    expect((await ts.api('POST', B, { lawyerId: 'nope', start: 'bad', durationMinutes: 30, consultationId: null }, h.token)).status).toBe(400);
    expect((await ts.api('POST', B, { lawyerId: 42, start: '2026-04-07T08:00:00Z', durationMinutes: 30 }, h.token)).status).toBe(400);
  });
});
