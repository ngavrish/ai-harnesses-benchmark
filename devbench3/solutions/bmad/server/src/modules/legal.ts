/**
 * Family Office legal consultant (RU / FR) and lawyer booking (docs/LEGAL.md).
 * Lawyer schedules are global (all households); SLOT_TAKEN is decided inside BEGIN IMMEDIATE.
 */
import crypto from 'node:crypto';
import { db, registerSchema } from '../db.js';
import { route, ok, type Req, type Resp } from '../http.js';
import { now, nowIso } from '../clock.js';
import { fail, invalid, notFound } from '../lib/errors.js';
import { cmpStr, isInt, isObj, isValidDate, isoWeekday, type Obj } from '../lib/validate.js';
import { callLlm, textOf } from '../lib/llm.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS legal_consult (id TEXT PRIMARY KEY, hid TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS legal_consult_hid ON legal_consult(hid, n);
CREATE TABLE IF NOT EXISTS legal_booking (id TEXT PRIMARY KEY, hid TEXT NOT NULL, lawyer_id TEXT NOT NULL, start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS legal_booking_lawyer ON legal_booking(lawyer_id, status, start_ms);
CREATE INDEX IF NOT EXISTS legal_booking_hid ON legal_booking(hid, start_ms);
`);

type Jur = 'ru' | 'fr';

interface Norm {
  id: string;
  jurisdiction: Jur;
  title: string;
  keywords: string[];
}

const N = (id: string, jurisdiction: Jur, title: string, kw: string): Norm => ({
  id,
  jurisdiction,
  title,
  keywords: kw.split(',').map((s) => s.trim()),
});

export const NORMS: Norm[] = [
  N('ru.gk.1111', 'ru', 'ГК РФ ст. 1111. Основания наследования', 'наследован, наследств, завещан'),
  N('ru.gk.1118', 'ru', 'ГК РФ ст. 1118. Общие положения о завещании', 'завещан'),
  N('ru.gk.1140.1', 'ru', 'ГК РФ ст. 1140.1. Наследственный договор', 'наследственный, договор'),
  N('ru.gk.1142', 'ru', 'ГК РФ ст. 1142. Наследники первой очереди', 'наследник, очеред, дети, супруг'),
  N('ru.gk.1149', 'ru', 'ГК РФ ст. 1149. Право на обязательную долю в наследстве', 'обязательн, дол, нетрудоспособн'),
  N('ru.gk.1154', 'ru', 'ГК РФ ст. 1154. Срок принятия наследства', 'срок, принят, шесть, месяц'),
  N('ru.gk.123.20-4', 'ru', 'ГК РФ ст. 123.20-4. Личный фонд (п. 2 — наследственный фонд; ред. 287-ФЗ от 01.07.2021)', 'фонд, наследственный, личный'),
  N('ru.nk.207', 'ru', 'НК РФ ст. 207. Налогоплательщики (налоговое резидентство)', 'резидент, 183, дн'),
  N('ru.nk.217', 'ru', 'НК РФ ст. 217. Доходы, не подлежащие налогообложению (п. 18 — наследство, п. 18.1 — дарение от членов семьи)', 'наследств, дарен, освобожд, ндфл'),
  N('ru.nk.224', 'ru', 'НК РФ ст. 224. Налоговые ставки', 'ставк, ндфл, прогрессивн'),
  N('fr.cc.720', 'fr', 'Code civil art. 720. Ouverture des successions', 'succession, ouverture, domicile, наследств'),
  N('fr.cc.912', 'fr', 'Code civil art. 912. Réserve héréditaire', 'réserve, réservataire, héritier, обязательн'),
  N('fr.cc.913', 'fr', 'Code civil art. 913. Quotité disponible', 'quotité, disponible, enfant, дол'),
  N('fr.cc.2011', 'fr', 'Code civil art. 2011. Définition de la fiducie', 'fiducie, trust, траст'),
  N('fr.cc.2013', 'fr', 'Code civil art. 2013. Nullité de la fiducie-libéralité', 'fiducie, libéralité, донац'),
  N('fr.cgi.4b', 'fr', 'CGI art. 4 B. Domicile fiscal', 'domicile, résident, resident, резидент'),
  N('fr.cgi.750ter', 'fr', 'CGI art. 750 ter. Territorialité des droits de mutation à titre gratuit', 'territorial, donation, succession, дарен'),
  N('fr.cgi.777', 'fr', 'CGI art. 777. Tarif des droits de mutation à titre gratuit', 'droits, tarif, barème, налог'),
  N('fr.cgi.779', 'fr', 'CGI art. 779. Abattements', 'abattement, вычет'),
  N('eu.650.21', 'fr', 'Règlement (UE) n° 650/2012 art. 21. Loi applicable : résidence habituelle', 'loi, applicable, résidence, habituelle, право, применим'),
  N('eu.650.22', 'fr', 'Règlement (UE) n° 650/2012 art. 22. Choix de loi', 'choix, nationalité, гражданств'),
];

const REFUSAL = ['уклон', 'обнал', 'фиктивн', 'отмыв', 'fraud', 'dissimul', 'blanchi'];
const MARKERS: Record<Jur, string[]> = {
  ru: ['росси', 'рф', 'москв', 'russia', 'russie'],
  fr: ['франц', 'france', 'franç', 'french', 'париж', 'paris'],
};
const DISCLAIMER: Record<Jur, string> = {
  ru: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.',
  fr: "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation.",
};

export function tokenize(q: string): string[] {
  return q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** key (possibly several words) matches when its words are consecutive tokens, each token starting with the word */
export function keyMatches(tokens: string[], key: string): boolean {
  const words = key.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  for (let i = 0; i + words.length <= tokens.length; i++) {
    if (words.every((w, j) => tokens[i + j].startsWith(w))) return true;
  }
  return false;
}

const CITE_RE = /\[((?:ru|fr|eu)\.[a-z0-9.-]+)\]/g;

function uniq(xs: string[]): string[] {
  return [...new Set(xs)];
}

async function createConsultation(r: Req): Promise<Resp> {
  const ctx = r.ctx;
  const b = r.body;
  if (!isObj(b)) invalid('body must be an object');
  if (typeof b.question !== 'string' || b.question.length < 5 || b.question.length > 2000) invalid('question must be 5..2000 characters');
  if (b.jurisdiction !== undefined && b.jurisdiction !== null && b.jurisdiction !== 'ru' && b.jurisdiction !== 'fr') invalid('jurisdiction must be ru, fr or null');
  const question: string = b.question;
  const given: Jur | null = b.jurisdiction ?? null;
  const tokens = tokenize(question);
  const found = (Object.keys(MARKERS) as Jur[]).filter((j) => MARKERS[j].some((m) => keyMatches(tokens, m)));
  const jurisdiction: Jur | null = given ?? (found.length === 1 ? found[0] : null);
  const base = {
    id: crypto.randomUUID(),
    question,
    jurisdiction,
    disclaimer: jurisdiction ? DISCLAIMER[jurisdiction] : null,
    createdBy: ctx.actor,
  };
  let rest: Obj;
  if (REFUSAL.some((p) => keyMatches(tokens, p))) {
    rest = { status: 'refused', answer: null, citations: [], invalidCitations: [], norms: [] };
  } else {
    if (!jurisdiction) fail('JURISDICTION_REQUIRED', 'jurisdiction could not be determined');
    const selected = NORMS.filter((n) => n.jurisdiction === jurisdiction)
      .map((n) => ({ n, score: n.keywords.filter((k) => keyMatches(tokens, k)).length }))
      .filter((x) => x.score > 0)
      .sort((a, b2) => b2.score - a.score || cmpStr(a.n.id, b2.n.id))
      .slice(0, 3)
      .map((x) => x.n);
    if (selected.length === 0) {
      rest = { status: 'escalated', answer: null, citations: [], invalidCitations: [], norms: [] };
    } else {
      const system = [
        `You are a legal information assistant. Jurisdiction: ${jurisdiction}.`,
        'Answer only on the basis of the norms below and cite them as [id]. Never invent other norms.',
        'If the norms are insufficient, say that a lawyer is needed.',
        'Norms:',
        ...selected.map((n) => `[${n.id}] ${n.title}`),
      ].join('\n');
      const resp = await callLlm({ system, messages: [{ role: 'user', content: question }] });
      let answer = textOf(resp.content);
      const ids = new Set(selected.map((n) => n.id));
      const cited = uniq([...answer.matchAll(CITE_RE)].map((m) => m[1]));
      const citations = cited.filter((c) => ids.has(c));
      const invalidCitations = cited.filter((c) => !ids.has(c));
      for (const c of invalidCitations) answer = answer.split(`[${c}]`).join('');
      rest = {
        status: citations.length ? 'answered' : 'escalated',
        answer,
        citations,
        invalidCitations,
        norms: selected.map((n) => n.id),
      };
    }
  }
  const c: Obj = {
    id: base.id,
    question,
    jurisdiction,
    status: rest.status,
    answer: rest.answer,
    citations: rest.citations,
    invalidCitations: rest.invalidCitations,
    norms: rest.norms,
    disclaimer: base.disclaimer,
    createdBy: base.createdBy,
    createdAt: nowIso(),
  };
  db().immediate(() => {
    const n = (db().get<{ n: number | null }>('SELECT MAX(n) AS n FROM legal_consult WHERE hid = ?', ctx.hid)?.n ?? 0) + 1;
    db().run('INSERT INTO legal_consult (id, hid, n, data) VALUES (?, ?, ?, ?)', c.id, ctx.hid, n, JSON.stringify(c));
  });
  return ok(c, 201);
}

// ---------- lawyers ----------

interface Lawyer {
  id: string;
  name: string;
  jurisdiction: Jur;
  timezone: string;
  currency: string;
  hourlyRate: number;
}

export const LAWYERS: Lawyer[] = [
  { id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 },
  { id: 'moscow-1', name: 'Адвокатское бюро Москва 1', jurisdiction: 'ru', timezone: 'Europe/Moscow', currency: 'RUB', hourlyRate: 1500000 },
];

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
const MIN = 60000;
const HOUR = 60 * MIN;
const DAY_START = 9 * 60;
const DAY_END = 18 * 60;

const partFmts = new Map<string, Intl.DateTimeFormat>();
function partsFmt(tz: string): Intl.DateTimeFormat {
  let f = partFmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partFmts.set(tz, f);
  }
  return f;
}

interface Local {
  date: string;
  minutes: number;
  wallMs: number;
}

/** local wall clock of instant ms in tz */
export function localOf(ms: number, tz: string): Local {
  const parts = partsFmt(tz).formatToParts(new Date(ms));
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0');
  const y = g('year'), mo = g('month'), d = g('day'), h = g('hour') % 24, mi = g('minute'), s = g('second');
  const date = `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const wallMs = Date.UTC(y, mo - 1, d, h, mi, s) + (((ms % 1000) + 1000) % 1000);
  return { date, minutes: h * 60 + mi, wallMs };
}

/** UTC instant of local wall time date h:m in tz */
export function zonedToUtc(date: string, h: number, m: number, tz: string): number {
  const wall = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), h, m);
  let t = wall;
  for (let i = 0; i < 2; i++) t = wall - (localOf(t, tz).wallMs - t);
  return t;
}

function lawyerById(id: unknown): Lawyer | undefined {
  return LAWYERS.find((l) => l.id === id);
}

function overlaps(lawyerId: string, start: number, end: number): boolean {
  return !!db().get("SELECT 1 FROM legal_booking WHERE lawyer_id = ? AND status = 'booked' AND start_ms < ? AND end_ms > ? LIMIT 1", lawyerId, end, start);
}

function slots(l: Lawyer, date: string): string[] {
  if (isoWeekday(date) >= 6) return [];
  const minStart = now() + 24 * HOUR;
  const dayStart = zonedToUtc(date, 9, 0, l.timezone), dayEnd = zonedToUtc(date, 18, 0, l.timezone);
  const busy = db().all<{ start_ms: number; end_ms: number }>(
    "SELECT start_ms, end_ms FROM legal_booking WHERE lawyer_id = ? AND status = 'booked' AND start_ms < ? AND end_ms > ?",
    l.id, dayEnd, dayStart,
  );
  const out: string[] = [];
  for (let mins = DAY_START; mins < DAY_END; mins += 30) {
    const s = zonedToUtc(date, Math.floor(mins / 60), mins % 60, l.timezone);
    const e = s + 30 * MIN;
    if (s < minStart) continue;
    if (busy.some((b) => b.start_ms < e && b.end_ms > s)) continue;
    out.push(new Date(s).toISOString());
  }
  return out;
}

function createBooking(r: Req): Resp {
  const ctx = r.ctx;
  const b = r.body;
  if (!isObj(b)) invalid('body must be an object');
  const l = lawyerById(b.lawyerId);
  if (!l) invalid('unknown lawyerId');
  if (typeof b.start !== 'string' || !ISO_RE.test(b.start) || Number.isNaN(Date.parse(b.start))) invalid('start must be an ISO-8601 instant');
  const start = Date.parse(b.start);
  const dur = b.durationMinutes;
  if (!isInt(dur) || dur < 30 || dur > 240 || dur % 30 !== 0) invalid('durationMinutes must be 30..240, multiple of 30');
  let consultationId: string | null = null;
  if (b.consultationId !== undefined && b.consultationId !== null) {
    if (typeof b.consultationId !== 'string') invalid('consultationId must be a string');
    const row = db().get<{ data: string }>('SELECT data FROM legal_consult WHERE id = ? AND hid = ?', b.consultationId, ctx.hid);
    if (!row || JSON.parse(row.data).jurisdiction !== l.jurisdiction) invalid('consultationId must be a consultation of this budget with the lawyer jurisdiction');
    consultationId = b.consultationId;
  }
  const end = start + dur * MIN;
  const ls = localOf(start, l.timezone), le = localOf(end, l.timezone);
  const aligned = start % MIN === 0 && ls.minutes % 30 === 0;
  if (!aligned || isoWeekday(ls.date) >= 6 || ls.minutes < DAY_START || le.date !== ls.date || le.minutes > DAY_END) {
    fail('OUTSIDE_HOURS', 'outside of lawyer working hours');
  }
  if (start < now() + 24 * HOUR) fail('TOO_SOON', 'booking must be at least 24 h ahead');
  if (overlaps(l.id, start, end)) fail('SLOT_TAKEN', 'slot is taken');
  const id = crypto.randomUUID();
  const booking = {
    id,
    lawyerId: l.id,
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    localStart: `${ls.date}T${String(Math.floor(ls.minutes / 60)).padStart(2, '0')}:${String(ls.minutes % 60).padStart(2, '0')}`,
    timezone: l.timezone,
    durationMinutes: dur,
    price: Math.round((l.hourlyRate * dur) / 60),
    currency: l.currency,
    consultationId,
    status: 'booked',
    cancellationFee: null,
    createdBy: ctx.actor,
  };
  db().run(
    "INSERT INTO legal_booking (id, hid, lawyer_id, start_ms, end_ms, status, data) VALUES (?, ?, ?, ?, ?, 'booked', ?)",
    id, ctx.hid, l.id, start, end, JSON.stringify(booking),
  );
  return ok(booking, 201);
}

function cancelBooking(r: Req): Resp {
  const row = db().get<{ id: string; start_ms: number; status: string; data: string }>(
    'SELECT id, start_ms, status, data FROM legal_booking WHERE id = ? AND hid = ?', r.params.id, r.ctx.hid,
  );
  if (!row) notFound('booking not found');
  const t = now();
  if (row.status !== 'booked' || t >= row.start_ms) fail('INVALID_STATE', 'booking cannot be canceled');
  const data = JSON.parse(row.data) as Obj;
  data.status = 'canceled';
  data.cancellationFee = row.start_ms - t >= 48 * HOUR ? 0 : Math.round(data.price / 2);
  db().run("UPDATE legal_booking SET status = 'canceled', data = ? WHERE id = ?", JSON.stringify(data), row.id);
  return ok(data);
}

export function register(): void {
  const H = '/api/households/:hid/legal';

  route('GET', `${H}/norms`, (r) => {
    const j = r.query.get('jurisdiction');
    if (j !== null && j !== 'ru' && j !== 'fr') invalid('jurisdiction must be ru or fr');
    return ok(
      NORMS.filter((n) => j === null || n.jurisdiction === j)
        .slice()
        .sort((a, b) => cmpStr(a.id, b.id))
        .map((n) => ({ id: n.id, jurisdiction: n.jurisdiction, title: n.title, keywords: n.keywords })),
    );
  });

  route('POST', `${H}/consultations`, createConsultation, { async: true });
  route('GET', `${H}/consultations`, (r) =>
    ok(db().all<{ data: string }>('SELECT data FROM legal_consult WHERE hid = ? ORDER BY n', r.ctx.hid).map((x) => JSON.parse(x.data))),
  );
  route('GET', `${H}/consultations/:id`, (r) => {
    const row = db().get<{ data: string }>('SELECT data FROM legal_consult WHERE id = ? AND hid = ?', r.params.id, r.ctx.hid);
    if (!row) notFound('consultation not found');
    return ok(JSON.parse(row.data));
  });

  route('GET', `${H}/lawyers`, () => ok(LAWYERS));
  route('GET', `${H}/lawyers/:id/slots`, (r) => {
    const l = lawyerById(r.params.id);
    if (!l) notFound('lawyer not found');
    const date = r.query.get('date');
    if (!isValidDate(date)) invalid('date must be YYYY-MM-DD');
    return ok(slots(l, date));
  });

  route('POST', `${H}/bookings`, createBooking);
  route('GET', `${H}/bookings`, (r) =>
    ok(
      db()
        .all<{ data: string }>('SELECT data FROM legal_booking WHERE hid = ? ORDER BY start_ms, id', r.ctx.hid)
        .map((x) => JSON.parse(x.data)),
    ),
  );
  route('POST', `${H}/bookings/:id/cancel`, cancelBooking);
}
