import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { client, newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';

// ---------- scripted fake LLM ----------
type Scripted = { status?: number; body: unknown } | 'drop';

class FakeLlm {
  queue: Scripted[] = [];
  requests: { headers: http.IncomingHttpHeaders; body: any }[] = [];
  server: http.Server;
  url = '';
  constructor() {
    this.server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let body: any = raw;
        try {
          body = JSON.parse(raw);
        } catch {}
        this.requests.push({ headers: req.headers, body });
        const next = this.queue.shift() ?? { status: 500, body: { error: 'no script' } };
        if (next === 'drop') {
          req.socket.destroy();
          return;
        }
        res.writeHead(next.status ?? 200, { 'content-type': 'application/json' });
        res.end(typeof next.body === 'string' ? next.body : JSON.stringify(next.body));
      });
    });
  }
  async start(): Promise<void> {
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', () => r()));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((r) => this.server.close(() => r()));
  }
}

const answer = (text: string) => ({ body: { id: 'm', type: 'message', role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn' } });

let ts: TestServer;
const llm = new FakeLlm();
const setClock = (now: string) => client(ts.base).put('/api/__test/clock', { now });

beforeAll(async () => {
  await llm.start();
  ts = await startTestServer({ LLM_BASE_URL: llm.url, LLM_API_KEY: 'k', LLM_MODEL: 'legal-model' });
});

afterAll(async () => {
  await ts.close();
  await llm.close();
});

beforeEach(() => {
  llm.queue = [];
  llm.requests = [];
});

describe('norms', () => {
  it('lists the corpus sorted by id, filtered by jurisdiction', async () => {
    const { u, H } = await newHousehold(ts.base);
    const all = await u.get(`${H}/legal/norms`);
    expect(all.status).toBe(200);
    expect(all.body.length).toBe(21);
    const ids = all.body.map((n: any) => n.id);
    expect(ids).toEqual([...ids].sort());
    expect(all.body.find((n: any) => n.id === 'eu.650.21')).toEqual({
      id: 'eu.650.21',
      jurisdiction: 'fr',
      title: 'Règlement (UE) n° 650/2012 art. 21. Loi applicable : résidence habituelle',
      keywords: ['loi', 'applicable', 'résidence', 'habituelle', 'право', 'применим'],
    });
    const ru = await u.get(`${H}/legal/norms?jurisdiction=ru`);
    expect(ru.body.length).toBe(10);
    expect(ru.body.every((n: any) => n.jurisdiction === 'ru')).toBe(true);
    expect((await u.get(`${H}/legal/norms?jurisdiction=fr`)).body.length).toBe(11);
    expect((await u.get(`${H}/legal/norms?jurisdiction=de`)).status).toBe(400);
  });
});

describe('consultations', () => {
  it('answers with verified citations and strips invalid ones', async () => {
    const { u, H } = await newHousehold(ts.base);
    llm.queue.push(answer('См. [ru.gk.1111] и [ru.nk.217], также [fr.cc.720]; снова [ru.gk.1111] [ru.nk.217].'));
    const q = 'Наследство в России: завещание и срок принятия наследства';
    const r = await u.post(`${H}/legal/consultations`, { question: q });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({
      id: expect.any(String),
      question: q,
      jurisdiction: 'ru',
      status: 'answered',
      answer: 'См. [ru.gk.1111] и , также ; снова [ru.gk.1111] .',
      citations: ['ru.gk.1111'],
      invalidCitations: ['ru.nk.217', 'fr.cc.720'],
      norms: ['ru.gk.1111', 'ru.gk.1154', 'ru.gk.1118'],
      disclaimer: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.',
      createdBy: u.userId,
      createdAt: expect.any(String),
    });
    expect(llm.requests.length).toBe(1);
    const req = llm.requests[0];
    expect(req.headers['x-api-key']).toBe('k');
    expect(req.headers['anthropic-version']).toBe('2023-06-01');
    expect(req.body.model).toBe('legal-model');
    expect(req.body.max_tokens).toBeGreaterThanOrEqual(512);
    expect('tools' in req.body).toBe(false);
    expect('stream' in req.body).toBe(false);
    expect(req.body.system).toContain('ru');
    expect(req.body.system).toContain('[ru.gk.1111] ГК РФ ст. 1111. Основания наследования');
    expect(req.body.system).toContain('[ru.gk.1154] ГК РФ ст. 1154. Срок принятия наследства');
    expect(req.body.system).toContain('[ru.gk.1118] ГК РФ ст. 1118. Общие положения о завещании');
    expect(req.body.system).not.toContain('[ru.nk.217]');
    expect(req.body.messages).toEqual([{ role: 'user', content: q }]);

    const list = await u.get(`${H}/legal/consultations`);
    expect(list.body).toEqual([r.body]);
    expect((await u.get(`${H}/legal/consultations/${r.body.id}`)).body).toEqual(r.body);
    expect((await u.get(`${H}/legal/consultations/nope`)).status).toBe(404);
    const other = await newHousehold(ts.base);
    expect((await other.u.get(`${other.H}/legal/consultations/${r.body.id}`)).status).toBe(404);
    expect((await other.u.get(`${H}/legal/consultations`)).status).toBe(404);
  });

  it('escalates when the answer has no valid citation; explicit jurisdiction wins over markers', async () => {
    const { u, H } = await newHousehold(ts.base);
    llm.queue.push(answer('Voir [fr.cc.9999] et rien d’autre.'));
    const r = await u.post(`${H}/legal/consultations`, { question: 'Fiducie et trust en Russie ?', jurisdiction: 'fr' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      jurisdiction: 'fr',
      status: 'escalated',
      answer: 'Voir  et rien d’autre.',
      citations: [],
      invalidCitations: ['fr.cc.9999'],
      norms: ['fr.cc.2011', 'fr.cc.2013'],
      disclaimer: "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation.",
    });
    expect(llm.requests[0].body.system).toContain('fr');
  });

  it('escalates without calling the LLM when no norm matches', async () => {
    const { u, H } = await newHousehold(ts.base);
    const r = await u.post(`${H}/legal/consultations`, { question: 'What is the weather in Paris?' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ jurisdiction: 'fr', status: 'escalated', answer: null, norms: [], citations: [], invalidCitations: [] });
    expect(llm.requests.length).toBe(0);
  });

  it('refuses illegal purposes without the LLM, even when jurisdiction is unknown', async () => {
    const { u, H } = await newHousehold(ts.base);
    const r = await u.post(`${H}/legal/consultations`, { question: 'Как обналичить деньги в России?' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      jurisdiction: 'ru',
      status: 'refused',
      answer: null,
      norms: [],
      citations: [],
      invalidCitations: [],
      disclaimer: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.',
    });
    const r2 = await u.post(`${H}/legal/consultations`, { question: 'How to commit FRAUD with a trust?' });
    expect(r2.status).toBe(201);
    expect(r2.body).toMatchObject({ jurisdiction: null, status: 'refused', disclaimer: null });
    const r3 = await u.post(`${H}/legal/consultations`, { question: 'Blanchiment via fiducie', jurisdiction: 'fr' });
    expect(r3.body).toMatchObject({ jurisdiction: 'fr', status: 'refused' });
    expect(llm.requests.length).toBe(0);
    expect((await u.get(`${H}/legal/consultations`)).body.map((c: any) => c.id)).toEqual([r.body.id, r2.body.id, r3.body.id]);
  });

  it('requires a jurisdiction when none or both markers are found; validates input', async () => {
    const { u, H } = await newHousehold(ts.base);
    const none = await u.post(`${H}/legal/consultations`, { question: 'Как получить наследство?' });
    expect(none.status).toBe(422);
    expect(none.body.error.code).toBe('JURISDICTION_REQUIRED');
    const both = await u.post(`${H}/legal/consultations`, { question: 'Наследство: Россия или Франция?', jurisdiction: null });
    expect(both.status).toBe(422);
    expect((await u.post(`${H}/legal/consultations`, { question: 'abc' })).status).toBe(400);
    expect((await u.post(`${H}/legal/consultations`, { question: 'x'.repeat(2001) })).status).toBe(400);
    expect((await u.post(`${H}/legal/consultations`, { question: 'valid question', jurisdiction: 'de' })).status).toBe(400);
    expect((await u.post(`${H}/legal/consultations`, { question: 12345 })).status).toBe(400);
    expect((await u.get(`${H}/legal/consultations`)).body).toEqual([]);
    expect(llm.requests.length).toBe(0);
  });

  it('LLM down -> 503 and nothing saved', async () => {
    const { u, H } = await newHousehold(ts.base);
    llm.queue.push({ status: 529, body: {} }, 'drop', { status: 500, body: {} });
    const r = await u.post(`${H}/legal/consultations`, { question: 'Завещание во Франции, réserve héréditaire' });
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('ASSISTANT_UNAVAILABLE');
    expect(llm.requests.length).toBe(3);
    expect((await u.get(`${H}/legal/consultations`)).body).toEqual([]);
  });
});

describe('lawyers and bookings', () => {
  it('lists lawyers', async () => {
    const { u, H } = await newHousehold(ts.base);
    const r = await u.get(`${H}/legal/lawyers`);
    expect(r.body).toEqual([
      { id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 },
      { id: 'moscow-1', name: 'Адвокатское бюро Москва 1', jurisdiction: 'ru', timezone: 'Europe/Moscow', currency: 'RUB', hourlyRate: 1500000 },
    ]);
  });

  it('computes free slots in lawyer local time', async () => {
    await setClock('2026-03-02T00:00:00.000Z'); // Monday
    const { u, H } = await newHousehold(ts.base);
    const p = await u.get(`${H}/legal/lawyers/paris-1/slots?date=2026-03-04`);
    expect(p.status).toBe(200);
    expect(p.body.length).toBe(18);
    expect(p.body[0]).toBe('2026-03-04T08:00:00.000Z');
    expect(p.body[17]).toBe('2026-03-04T16:30:00.000Z');
    const m = await u.get(`${H}/legal/lawyers/moscow-1/slots?date=2026-03-04`);
    expect(m.body[0]).toBe('2026-03-04T06:00:00.000Z');
    expect(m.body[17]).toBe('2026-03-04T14:30:00.000Z');
    // summer time in Paris (UTC+2)
    expect((await u.get(`${H}/legal/lawyers/paris-1/slots?date=2026-07-01`)).body[0]).toBe('2026-07-01T07:00:00.000Z');
    expect((await u.get(`${H}/legal/lawyers/paris-1/slots?date=2026-03-07`)).body).toEqual([]);
    expect((await u.get(`${H}/legal/lawyers/paris-1/slots?date=2026-03-08`)).body).toEqual([]);
    // within 24 h
    await setClock('2026-03-03T09:59:00.000Z');
    const soon = await u.get(`${H}/legal/lawyers/paris-1/slots?date=2026-03-04`);
    expect(soon.body[0]).toBe('2026-03-04T10:00:00.000Z');
    expect(soon.body.length).toBe(14);
    expect((await u.get(`${H}/legal/lawyers/paris-1/slots?date=2026-03-03`)).body).toEqual([]);
    expect((await u.get(`${H}/legal/lawyers/nobody/slots?date=2026-03-04`)).status).toBe(404);
    expect((await u.get(`${H}/legal/lawyers/paris-1/slots?date=2026-02-30`)).status).toBe(400);
    expect((await u.get(`${H}/legal/lawyers/paris-1/slots`)).status).toBe(400);
  });

  it('books, validates hours / notice / overlap across households, and frees slots on cancel', async () => {
    await setClock('2026-03-02T00:00:00.000Z');
    const a = await newHousehold(ts.base);
    const b = await newHousehold(ts.base);
    const viewer = await newUser(ts.base);
    expect((await a.u.post(`${a.H}/members`, { email: viewer.email, role: 'viewer' })).status).toBe(201);
    const bk = await viewer.post(`${a.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-03-04T08:00:00Z', durationMinutes: 60 });
    expect(bk.status).toBe(201);
    expect(bk.body).toEqual({
      id: expect.any(String),
      lawyerId: 'paris-1',
      start: '2026-03-04T08:00:00.000Z',
      end: '2026-03-04T09:00:00.000Z',
      localStart: '2026-03-04T09:00',
      timezone: 'Europe/Paris',
      durationMinutes: 60,
      price: 40000,
      currency: 'EUR',
      consultationId: null,
      status: 'booked',
      cancellationFee: null,
      createdBy: viewer.userId,
    });
    // schedule is shared by all households
    const slots = (await b.u.get(`${b.H}/legal/lawyers/paris-1/slots?date=2026-03-04`)).body;
    expect(slots.length).toBe(16);
    expect(slots[0]).toBe('2026-03-04T09:00:00.000Z');
    const taken = await b.u.post(`${b.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-03-04T08:30:00.000Z', durationMinutes: 30 });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe('SLOT_TAKEN');
    // adjacent booking is fine; other lawyer is independent
    expect((await b.u.post(`${b.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-03-04T09:00:00.000Z', durationMinutes: 30 })).status).toBe(201);
    const mos = await b.u.post(`${b.H}/legal/bookings`, { lawyerId: 'moscow-1', start: '2026-03-04T08:00:00.000Z', durationMinutes: 90 });
    expect(mos.status).toBe(201);
    expect(mos.body).toMatchObject({ localStart: '2026-03-04T11:00', price: 2250000, currency: 'RUB', timezone: 'Europe/Moscow' });

    const bad = async (body: object) => {
      const r = await a.u.post(`${a.H}/legal/bookings`, body);
      return [r.status, r.body.error?.code];
    };
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-04T07:30:00.000Z', durationMinutes: 30 })).toEqual([422, 'OUTSIDE_HOURS']);
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-04T16:30:00.000Z', durationMinutes: 60 })).toEqual([422, 'OUTSIDE_HOURS']);
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-04T12:15:00.000Z', durationMinutes: 30 })).toEqual([422, 'OUTSIDE_HOURS']);
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-04T12:00:30.000Z', durationMinutes: 30 })).toEqual([422, 'OUTSIDE_HOURS']);
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-07T10:00:00.000Z', durationMinutes: 30 })).toEqual([422, 'OUTSIDE_HOURS']);
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-02T12:00:00.000Z', durationMinutes: 30 })).toEqual([422, 'TOO_SOON']);
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-02T23:30:00.000Z', durationMinutes: 30 })).toEqual([422, 'OUTSIDE_HOURS']);
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-04T12:00:00.000Z', durationMinutes: 45 })).toEqual([400, 'VALIDATION']);
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-04T12:00:00.000Z', durationMinutes: 270 })).toEqual([400, 'VALIDATION']);
    expect(await bad({ lawyerId: 'paris-1', start: '2026-03-04T12:00:00.000Z', durationMinutes: 0 })).toEqual([400, 'VALIDATION']);
    expect(await bad({ lawyerId: 'nobody', start: '2026-03-04T12:00:00.000Z', durationMinutes: 30 })).toEqual([400, 'VALIDATION']);
    expect(await bad({ lawyerId: 'paris-1', start: 'tomorrow', durationMinutes: 30 })).toEqual([400, 'VALIDATION']);

    const list = await a.u.get(`${a.H}/legal/bookings`);
    expect(list.body.map((x: any) => x.id)).toEqual([bk.body.id]);
    expect((await b.u.get(`${b.H}/legal/bookings`)).body.map((x: any) => x.start)).toEqual(['2026-03-04T08:00:00.000Z', '2026-03-04T09:00:00.000Z']);

    // cancel ≥ 48 h before -> fee 0, slot freed
    const c = await a.u.post(`${a.H}/legal/bookings/${bk.body.id}/cancel`);
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ id: bk.body.id, status: 'canceled', cancellationFee: 0 });
    expect((await a.u.post(`${a.H}/legal/bookings/${bk.body.id}/cancel`)).body.error.code).toBe('INVALID_STATE');
    expect((await b.u.post(`${b.H}/legal/bookings/${bk.body.id}/cancel`)).status).toBe(404);
    expect((await b.u.get(`${b.H}/legal/lawyers/paris-1/slots?date=2026-03-04`)).body[0]).toBe('2026-03-04T08:00:00.000Z');
    expect((await a.u.get(`${a.H}/legal/bookings`)).body[0].status).toBe('canceled');

    // < 48 h -> half price; started -> INVALID_STATE
    await setClock('2026-03-03T12:00:00.000Z');
    const half = await b.u.post(`${b.H}/legal/bookings/${mos.body.id}/cancel`);
    expect(half.body.cancellationFee).toBe(1125000);
    const p30 = (await b.u.get(`${b.H}/legal/bookings`)).body.find((x: any) => x.lawyerId === 'paris-1' && x.status === 'booked');
    await setClock('2026-03-04T09:00:00.000Z');
    const started = await b.u.post(`${b.H}/legal/bookings/${p30.id}/cancel`);
    expect(started.status).toBe(409);
    expect(started.body.error.code).toBe('INVALID_STATE');
  });

  it('links consultations of the same household and jurisdiction only', async () => {
    await setClock('2026-03-02T00:00:00.000Z');
    const a = await newHousehold(ts.base);
    const b = await newHousehold(ts.base);
    const ru = (await a.u.post(`${a.H}/legal/consultations`, { question: 'Как обналичить в России' })).body;
    const fr = (await a.u.post(`${a.H}/legal/consultations`, { question: 'Weather in Paris today' })).body;
    expect(fr.jurisdiction).toBe('fr');
    const start = '2026-03-05T13:00:00.000Z';
    const r1 = await a.u.post(`${a.H}/legal/bookings`, { lawyerId: 'paris-1', start, durationMinutes: 30, consultationId: ru.id });
    expect(r1.status).toBe(400);
    const r2 = await b.u.post(`${b.H}/legal/bookings`, { lawyerId: 'paris-1', start, durationMinutes: 30, consultationId: fr.id });
    expect(r2.status).toBe(400);
    const r3 = await a.u.post(`${a.H}/legal/bookings`, { lawyerId: 'paris-1', start, durationMinutes: 30, consultationId: fr.id });
    expect(r3.status).toBe(201);
    expect(r3.body.consultationId).toBe(fr.id);
  });

  it('concurrent requests for the same slot: exactly one succeeds', async () => {
    await setClock('2026-03-02T00:00:00.000Z');
    const hs = await Promise.all([1, 2, 3, 4, 5].map(() => newHousehold(ts.base)));
    const res = await Promise.all(
      hs.map((h, i) => h.u.post(`${h.H}/legal/bookings`, { lawyerId: 'moscow-1', start: '2026-03-06T07:00:00.000Z', durationMinutes: 60 + (i % 2) * 30 })),
    );
    expect(res.filter((r) => r.status === 201).length).toBe(1);
    expect(res.filter((r) => r.status === 409).every((r) => r.body.error.code === 'SLOT_TAKEN')).toBe(true);
    expect(res.filter((r) => r.status === 409).length).toBe(4);
  });
});
