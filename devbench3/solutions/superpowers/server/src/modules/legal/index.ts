/** LEGAL.md — norms corpus, consultations (LLM), lawyers, global slot schedule and bookings. */
import crypto from 'node:crypto';
import { hidTables, q, schemaHooks } from '../../db.js';
import { notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import { created, type Router } from '../../http/router.js';
import type { ReadCtx, WriteCtx } from '../../core/registry.js';
import { requireObj } from '../../core/validate.js';
import {
  cancellationFee, findLawyer, lawyerSlots, listLawyers, listNorms, planConsultation, processAnswer, validateBooking,
  type BookingSpan, type Lawyer,
} from '../../lib/legal.js';
import { parseIsoInstant } from '../../lib/tz.js';
import { callLlm } from '../assistant/llm.js';
import { addFoStatuses, lib } from '../accounting/common.js';
import type { ServerModule } from '../index.js';

function lawyerBookings(c: ReadCtx, lawyerId: string): BookingSpan[] {
  // GLOBAL schedule: bookings of every household
  return q(c.db, `SELECT start, end_at AS "end", status FROM fo_bookings WHERE lawyer_id = ? AND status != 'canceled'`).all(lawyerId) as unknown as BookingSpan[];
}

function getConsultation(c: ReadCtx, id: unknown): any | null {
  if (typeof id !== 'string') return null;
  const r = q(c.db, 'SELECT data FROM fo_consult WHERE hid = ? AND id = ?').get(c.hid, id) as { data: string } | undefined;
  return r ? JSON.parse(r.data) : null;
}

function getBooking(c: ReadCtx, id: string): any {
  const r = q(c.db, 'SELECT data FROM fo_bookings WHERE hid = ? AND id = ?').get(c.hid, id) as { data: string } | undefined;
  if (!r) throw notFound('booking not found');
  return JSON.parse(r.data);
}

function createBooking(c: WriteCtx, b: Record<string, any>): any {
  if (typeof b.lawyerId !== 'string') throw validation('lawyerId required');
  // SPEC §4: format errors first, then a missing reference → NOT_FOUND
  if (!parseIsoInstant(b.start)) throw validation('start must be an ISO instant');
  const dur = b.durationMinutes;
  if (typeof dur !== 'number' || !Number.isInteger(dur) || dur < 30 || dur > 240 || dur % 30 !== 0) {
    throw validation('durationMinutes must be 30..240, multiple of 30');
  }
  const lawyer: Lawyer | null = findLawyer(b.lawyerId);
  if (!lawyer) throw notFound('lawyer not found');
  let consultationId: string | null = null;
  if (b.consultationId !== undefined && b.consultationId !== null) {
    const cons = getConsultation(c, b.consultationId);
    if (!cons || cons.jurisdiction !== lawyer.jurisdiction) throw validation('consultationId must be a consultation of this household with the lawyer jurisdiction');
    consultationId = cons.id;
  }
  // overlap check + insert in the same write transaction ⇒ exactly one concurrent booking wins
  const draft = lib(() => validateBooking({ lawyer, start: b.start, durationMinutes: b.durationMinutes, bookings: lawyerBookings(c, lawyer.id), now: c.now }));
  const booking = {
    id: crypto.randomUUID(),
    lawyerId: draft.lawyerId,
    start: draft.start,
    end: draft.end,
    localStart: draft.localStart,
    timezone: draft.timezone,
    durationMinutes: draft.durationMinutes,
    price: draft.price,
    currency: draft.currency,
    consultationId,
    status: 'booked',
    cancellationFee: null,
    createdBy: c.userId,
  };
  q(c.db, 'INSERT INTO fo_bookings(hid, id, lawyer_id, start, end_at, status, data) VALUES (?,?,?,?,?,?,?)').run(
    c.hid,
    booking.id,
    booking.lawyerId,
    booking.start,
    booking.end,
    booking.status,
    JSON.stringify(booking),
  );
  return booking;
}

function cancelBooking(c: WriteCtx, id: string): any {
  const cur = getBooking(c, id);
  const fee = lib(() => cancellationFee(cur, c.now));
  const next = { ...cur, status: 'canceled', cancellationFee: fee };
  q(c.db, 'UPDATE fo_bookings SET status = ?, data = ? WHERE hid = ? AND id = ?').run('canceled', JSON.stringify(next), c.hid, id);
  return next;
}

export const legalModule: ServerModule = {
  name: 'legal',
  init() {
    addFoStatuses();
    schemaHooks.push(
      'CREATE TABLE IF NOT EXISTS fo_consult(ord INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT NOT NULL, id TEXT NOT NULL UNIQUE, data TEXT NOT NULL)',
      'CREATE INDEX IF NOT EXISTS fo_consult_hid ON fo_consult(hid, ord)',
      `CREATE TABLE IF NOT EXISTS fo_bookings(ord INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT NOT NULL, id TEXT NOT NULL UNIQUE,
        lawyer_id TEXT NOT NULL, start TEXT NOT NULL, end_at TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL)`,
      'CREATE INDEX IF NOT EXISTS fo_bookings_lawyer ON fo_bookings(lawyer_id, start)',
      'CREATE INDEX IF NOT EXISTS fo_bookings_hid ON fo_bookings(hid, start)',
    );
    hidTables.push('fo_consult', 'fo_bookings');
  },
  register(r: Router, app) {
    const H = '/api/households/:hid';
    r.get(`${H}/legal/norms`, (ctx: Ctx) => {
      const j = ctx.query.jurisdiction;
      if (j !== undefined && j !== 'ru' && j !== 'fr') throw validation('jurisdiction must be ru or fr');
      return listNorms(j ?? null);
    });
    r.post(`${H}/legal/consultations`, async (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      const plan = lib(() => planConsultation(b.question, b.jurisdiction));
      let answer: string | null = null;
      let citations: string[] = [];
      let invalidCitations: string[] = [];
      let status: string = plan.status;
      if (plan.status === 'llm') {
        // external call outside any DB transaction
        const res = await callLlm(app, {
          max_tokens: 1024,
          system: plan.system,
          messages: [{ role: 'user', content: b.question }],
        });
        const text = (Array.isArray(res?.content) ? res.content : [])
          .filter((x: any) => x?.type === 'text' && typeof x.text === 'string')
          .map((x: any) => x.text as string)
          .join('');
        const pa = processAnswer(text, plan.norms.map((n) => n.id));
        answer = pa.answer;
        citations = pa.citations;
        invalidCitations = pa.invalidCitations;
        status = pa.status;
      }
      const cons = ctx.write((c) => {
        const obj = {
          id: crypto.randomUUID(),
          question: b.question,
          jurisdiction: plan.jurisdiction,
          status,
          answer,
          citations,
          invalidCitations,
          norms: plan.norms.map((n) => n.id),
          disclaimer: plan.disclaimer,
          createdBy: c.userId,
          createdAt: c.now.toISOString(),
        };
        q(c.db, 'INSERT INTO fo_consult(hid, id, data) VALUES (?,?,?)').run(c.hid, obj.id, JSON.stringify(obj));
        return obj;
      });
      return created(cons);
    });
    r.get(`${H}/legal/consultations`, (ctx: Ctx) => {
      const c = ctx.rc();
      return (q(c.db, 'SELECT data FROM fo_consult WHERE hid = ? ORDER BY ord').all(c.hid) as Array<{ data: string }>).map((x) => JSON.parse(x.data));
    });
    r.get(`${H}/legal/consultations/:id`, (ctx: Ctx) => {
      const cons = getConsultation(ctx.rc(), ctx.params.id);
      if (!cons) throw notFound('consultation not found');
      return cons;
    });
    r.get(`${H}/legal/lawyers`, () => listLawyers());
    r.get(`${H}/legal/lawyers/:id/slots`, (ctx: Ctx) => {
      const c = ctx.rc();
      const lawyer = findLawyer(ctx.params.id);
      if (!lawyer) throw notFound('lawyer not found');
      return lib(() => lawyerSlots(lawyer, ctx.query.date, lawyerBookings(c, lawyer.id), c.now));
    });
    r.post(`${H}/legal/bookings`, (ctx: Ctx) => created(ctx.write((c) => createBooking(c, requireObj(ctx.body)))));
    r.get(`${H}/legal/bookings`, (ctx: Ctx) => {
      const c = ctx.rc();
      return (q(c.db, 'SELECT data FROM fo_bookings WHERE hid = ? ORDER BY start, ord').all(c.hid) as Array<{ data: string }>).map((x) =>
        JSON.parse(x.data),
      );
    });
    r.post(`${H}/legal/bookings/:id/cancel`, (ctx: Ctx) => ctx.write((c) => cancelBooking(c, ctx.params.id)));
  },
};
