import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Api } from './helpers.js';

// ---- fake Anthropic Messages API ----
interface Seen { headers: http.IncomingHttpHeaders; body: any; url: string }
const seen: Seen[] = [];
let queue: Array<{ status: number; text?: string }> = [];
const defaultText = 'ok';
const llm = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    seen.push({ headers: req.headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8')), url: req.url ?? '' });
    const next = queue.shift() ?? { status: 200, text: defaultText };
    if (next.status !== 200) {
      res.writeHead(next.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'x' } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', content: [{ type: 'text', text: next.text ?? defaultText }], stop_reason: 'end_turn' }));
  });
});

let api: Api;
let t: string;
let H: string;
const setClock = (iso: string) => api.call('PUT', '/api/__test/clock', { now: iso });

beforeAll(async () => {
  await new Promise<void>((r) => llm.listen(0, '127.0.0.1', () => r()));
  process.env.LLM_BASE_URL = `http://127.0.0.1:${(llm.address() as AddressInfo).port}`;
  process.env.LLM_API_KEY = 'test-key';
  process.env.LLM_MODEL = 'test-model';
  process.env.TEST_CLOCK = '1';
  const { startApi } = await import('./helpers.js');
  api = await startApi();
  const u = await api.user();
  t = u.token;
  H = `/api/households/${await api.household(t, 'EUR')}`;
});
afterAll(async () => {
  await api.close();
  await new Promise<void>((r) => llm.close(() => r()));
});

const call = (m: string, p: string, body?: unknown, tok = t) => api.call(m, `${H}${p}`, body, tok);
const ask = (question: string, jurisdiction?: string | null) => call('POST', '/legal/consultations', { question, jurisdiction });

describe('norms', () => {
  it('lists by id per jurisdiction', async () => {
    const fr = await call('GET', '/legal/norms?jurisdiction=fr');
    expect(fr.body.map((n: any) => n.id)).toEqual([
      'eu.650.21', 'eu.650.22', 'fr.cc.2011', 'fr.cc.2013', 'fr.cc.720', 'fr.cc.912', 'fr.cc.913', 'fr.cgi.4b', 'fr.cgi.750ter', 'fr.cgi.777', 'fr.cgi.779',
    ]);
    expect(fr.body[0]).toEqual({
      id: 'eu.650.21', jurisdiction: 'fr', title: 'Règlement (UE) n° 650/2012 art. 21. Loi applicable : résidence habituelle',
      keywords: ['loi', 'applicable', 'résidence', 'habituelle', 'право', 'применим'],
    });
    const ru = await call('GET', '/legal/norms?jurisdiction=ru');
    expect(ru.body.length).toBe(10);
    expect((await call('GET', '/legal/norms')).body.length).toBe(21);
    expect((await call('GET', '/legal/norms?jurisdiction=de')).status).toBe(400);
  });
});

describe('consultations', () => {
  it('answered with citation checks', async () => {
    seen.length = 0;
    queue = [{ status: 200, text: 'По [ru.gk.1111] и [ru.gk.1118] наследуют; см. [ru.gk.9999] и [fr.cc.720]. Ещё [ru.gk.1111] и снова [ru.gk.9999].' }];
    const q = 'Как оформить наследство в России по завещанию?';
    const r = await ask(q);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      question: q,
      jurisdiction: 'ru',
      status: 'answered',
      answer: 'По [ru.gk.1111] и [ru.gk.1118] наследуют; см.  и . Ещё [ru.gk.1111] и снова .',
      citations: ['ru.gk.1111', 'ru.gk.1118'],
      invalidCitations: ['ru.gk.9999', 'fr.cc.720'],
      norms: ['ru.gk.1111', 'ru.gk.1118', 'ru.nk.217'],
      disclaimer: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.',
    });
    expect(seen.length).toBe(1);
    const s = seen[0];
    expect(s.url).toBe('/v1/messages');
    expect(s.headers['x-api-key']).toBe('test-key');
    expect(s.headers['anthropic-version']).toBe('2023-06-01');
    expect(s.headers['content-type']).toContain('application/json');
    expect(s.body.model).toBe('test-model');
    expect(s.body.max_tokens).toBeGreaterThanOrEqual(512);
    expect(s.body.tools).toBeUndefined();
    expect(s.body.stream).toBeUndefined();
    expect(s.body.system).toContain('ru');
    expect(s.body.system).toContain('[ru.gk.1111] ГК РФ ст. 1111. Основания наследования');
    expect(s.body.system).toContain('[ru.nk.217] НК РФ ст. 217.');
    expect(s.body.system).not.toContain('ru.gk.1142');
    expect(s.body.messages).toEqual([{ role: 'user', content: q }]);
    const got = await call('GET', `/legal/consultations/${r.body.id}`);
    expect(got.body).toEqual(r.body);
  });

  it('refusal, escalation, jurisdiction detection', async () => {
    seen.length = 0;
    const ref = await ask('Как уклониться от налогов во Франции?');
    expect(ref.status).toBe(201);
    expect(ref.body).toMatchObject({
      jurisdiction: 'fr', status: 'refused', answer: null, citations: [], invalidCitations: [], norms: [],
      disclaimer: "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation.",
    });
    const ref2 = await ask('how to commit tax fraud?');
    expect(ref2.body).toMatchObject({ jurisdiction: null, status: 'refused', disclaimer: null });
    const esc = await ask('Bonjour, quelle heure est-il ?', 'fr');
    expect(esc.body).toMatchObject({ jurisdiction: 'fr', status: 'escalated', answer: null, norms: [] });
    expect(seen.length).toBe(0);
    const before = (await call('GET', '/legal/consultations')).body.length;
    const amb = await ask('Russia or France: who inherits?');
    expect(amb.status).toBe(422);
    expect(amb.body.error.code).toBe('JURISDICTION_REQUIRED');
    expect((await ask('who inherits the house?')).body.error.code).toBe('JURISDICTION_REQUIRED');
    expect((await ask('abc')).status).toBe(400);
    expect((await call('GET', '/legal/consultations')).body.length).toBe(before);

    // LLM answer without valid citations → escalated, answer kept
    queue = [{ status: 200, text: 'Voir [fr.cc.999].' }];
    const noCite = await ask('Réserve héréditaire des enfants à Paris ?');
    expect(noCite.body).toMatchObject({ jurisdiction: 'fr', status: 'escalated', answer: 'Voir .', citations: [], invalidCitations: ['fr.cc.999'] });
    expect(noCite.body.norms).toEqual(['fr.cc.912', 'fr.cc.913']);
    const list = await call('GET', '/legal/consultations');
    expect(list.body.map((c: any) => c.status)).toEqual(['answered', 'refused', 'refused', 'escalated', 'escalated']);
  });

  it('retries and unavailability', async () => {
    const n0 = (await call('GET', '/legal/consultations')).body.length;
    seen.length = 0;
    queue = [{ status: 500 }, { status: 500 }, { status: 500 }];
    const t0 = Date.now();
    const r = await ask('Quel est le tarif des droits de donation en France ?');
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('ASSISTANT_UNAVAILABLE');
    expect(seen.length).toBe(3);
    expect(Date.now() - t0).toBeLessThan(3000);
    seen.length = 0;
    queue = [{ status: 400 }];
    expect((await ask('Quel est le tarif des droits de donation en France ?')).status).toBe(503);
    expect(seen.length).toBe(1);
    expect((await call('GET', '/legal/consultations')).body.length).toBe(n0);
    seen.length = 0;
    queue = [{ status: 529 }, { status: 429 }, { status: 200, text: 'Selon [fr.cgi.777].' }];
    const ok = await ask('Quel est le tarif des droits de donation en France ?');
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ status: 'answered', citations: ['fr.cgi.777'] });
    expect(seen.length).toBe(3);
  });
});

describe('lawyers and bookings', () => {
  it('slots, bookings, cancellation', async () => {
    expect((await call('GET', '/legal/lawyers')).body).toEqual([
      { id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 },
      { id: 'moscow-1', name: 'Адвокатское бюро Москва 1', jurisdiction: 'ru', timezone: 'Europe/Moscow', currency: 'RUB', hourlyRate: 1500000 },
    ]);
    // Monday 2027-03-01 09:15 UTC; Paris = UTC+1, Moscow = UTC+3
    expect((await setClock('2027-03-01T09:15:00Z')).status).toBe(200);
    expect((await call('GET', '/legal/lawyers/paris-1/slots?date=2027-03-01')).body).toEqual([]);
    expect((await call('GET', '/legal/lawyers/paris-1/slots?date=2027-03-06')).body).toEqual([]);
    const slots = (await call('GET', '/legal/lawyers/paris-1/slots?date=2027-03-02')).body;
    expect(slots.length).toBe(15);
    expect(slots[0]).toBe('2027-03-02T09:30:00.000Z');
    expect(slots[14]).toBe('2027-03-02T16:30:00.000Z');

    const fr = await ask('Fiducie en France ?', 'fr');
    const ru = await ask('Срок принятия наследства в России?');
    queue = [];
    const bk = (body: Record<string, unknown>, tok = t) => call('POST', '/legal/bookings', { lawyerId: 'paris-1', durationMinutes: 60, consultationId: null, ...body }, tok);
    const b1 = await bk({ start: '2027-03-02T10:00:00Z', consultationId: fr.body.id });
    expect(b1.status).toBe(201);
    expect(b1.body).toMatchObject({
      lawyerId: 'paris-1', start: '2027-03-02T10:00:00.000Z', end: '2027-03-02T11:00:00.000Z', localStart: '2027-03-02T11:00', timezone: 'Europe/Paris',
      durationMinutes: 60, price: 40000, currency: 'EUR', consultationId: fr.body.id, status: 'booked', cancellationFee: null,
    });
    expect((await bk({ start: '2027-03-02T12:00:00Z', consultationId: ru.body.id })).status).toBe(400);
    expect((await bk({ start: '2027-03-02T12:00:00Z', durationMinutes: 45 })).status).toBe(400);
    expect((await bk({ start: '2027-03-02T12:00:00Z', durationMinutes: 270 })).status).toBe(400);
    const code = async (body: Record<string, unknown>) => (await bk(body)).body.error?.code;
    expect(await code({ start: '2027-03-02T10:30:00Z', durationMinutes: 30 })).toBe('SLOT_TAKEN');
    expect(await code({ start: '2027-03-02T16:30:00Z' })).toBe('OUTSIDE_HOURS'); // 17:30-18:30 local
    expect(await code({ start: '2027-03-02T07:30:00Z' })).toBe('OUTSIDE_HOURS'); // 08:30 local
    expect(await code({ start: '2027-03-02T10:15:00Z' })).toBe('OUTSIDE_HOURS');
    expect(await code({ start: '2027-03-06T10:00:00Z' })).toBe('OUTSIDE_HOURS'); // Saturday
    expect(await code({ start: '2027-03-02T08:00:00Z' })).toBe('TOO_SOON'); // 09:00 local, < now + 24h
    expect((await bk({ start: '2027-03-02T15:00:00Z', durationMinutes: 120 })).status).toBe(201); // 16:00-18:00 local

    const after = (await call('GET', '/legal/lawyers/paris-1/slots?date=2027-03-02')).body;
    expect(after).not.toContain('2027-03-02T10:00:00.000Z');
    expect(after).not.toContain('2027-03-02T10:30:00.000Z');
    expect(after).toContain('2027-03-02T11:00:00.000Z');
    expect(after.length).toBe(15 - 2 - 4);

    // schedule shared across households
    const u2 = await api.user();
    const h2 = `/api/households/${await api.household(u2.token)}`;
    const other = await api.call('POST', `${h2}/legal/bookings`, { lawyerId: 'paris-1', start: '2027-03-02T10:30:00Z', durationMinutes: 30, consultationId: null }, u2.token);
    expect(other.body.error.code).toBe('SLOT_TAKEN');
    expect((await api.call('GET', `${h2}/legal/bookings`, undefined, u2.token)).body).toEqual([]);

    // concurrent requests for one slot: exactly one wins
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        api.call('POST', `${i % 2 ? h2 : H}/legal/bookings`, { lawyerId: 'moscow-1', start: '2027-03-03T06:00:00Z', durationMinutes: 90, consultationId: null }, i % 2 ? u2.token : t),
      ),
    );
    expect(results.filter((r) => r.status === 201).length).toBe(1);
    expect(results.filter((r) => r.status === 409).length).toBe(5);
    const mos = results.find((r) => r.status === 201)!;
    expect(mos.body).toMatchObject({ localStart: '2027-03-03T09:00', timezone: 'Europe/Moscow', price: 2250000, currency: 'RUB' });

    const far = await bk({ start: '2027-03-05T10:00:00Z', durationMinutes: 30 });
    expect(far.body.price).toBe(20000);

    const c1 = await call('POST', `/legal/bookings/${b1.body.id}/cancel`);
    expect(c1.status).toBe(200);
    expect(c1.body).toMatchObject({ status: 'canceled', cancellationFee: 20000 });
    expect((await call('POST', `/legal/bookings/${b1.body.id}/cancel`)).body.error.code).toBe('INVALID_STATE');
    const c2 = await call('POST', `/legal/bookings/${far.body.id}/cancel`);
    expect(c2.body.cancellationFee).toBe(0);
    // slot is free again
    expect((await bk({ start: '2027-03-02T10:30:00Z', durationMinutes: 30 })).status).toBe(201);

    const list = (await call('GET', '/legal/bookings')).body;
    const starts = list.map((b: any) => b.start);
    expect([...starts].sort()).toEqual(starts);

    // started booking cannot be canceled
    const live = list.find((b: any) => b.status === 'booked' && b.start === '2027-03-02T10:30:00.000Z');
    await setClock('2027-03-02T10:31:00Z');
    expect((await call('POST', `/legal/bookings/${live.id}/cancel`)).body.error.code).toBe('INVALID_STATE');
    await api.call('DELETE', '/api/__test/clock');
  });
});
