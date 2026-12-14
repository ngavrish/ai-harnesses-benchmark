// Legal assistant (norm corpus, consultations via LLM) and lawyer bookings (docs/LEGAL.md).
import { route, res } from '../core/http.js';
import { all, get, readTx, registerSchema, run, writeTx } from '../core/db.js';
import { ApiError, fail, notFound, validation } from '../core/errors.js';
import type { Ctx } from '../core/ctx.js';
import { now, nowIso } from '../core/clock.js';
import { dateInTz, isDate, isoWeekday, localToUtc, wallParts } from '../core/dates.js';
import { isObj, uuid } from '../core/util.js';
import { hctx } from './households.js';
import { householdDeleters } from './hooks.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS legal_consultations (hid TEXT, id TEXT, ord INTEGER, data TEXT, PRIMARY KEY (hid, id));
CREATE TABLE IF NOT EXISTS legal_bookings (
  id TEXT PRIMARY KEY, hid TEXT, ord INTEGER, lawyer_id TEXT, start_ms INTEGER, end_ms INTEGER, status TEXT, data TEXT
);
CREATE INDEX IF NOT EXISTS legal_bookings_lawyer ON legal_bookings(lawyer_id, status, start_ms);
CREATE INDEX IF NOT EXISTS legal_bookings_hid ON legal_bookings(hid, start_ms);
`);

type Jur = 'ru' | 'fr';
interface Norm { id: string; jurisdiction: Jur; title: string; keywords: string[] }

const N = (id: string, jurisdiction: Jur, title: string, kw: string): Norm => ({ id, jurisdiction, title, keywords: kw.split(', ') });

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
].sort((a, b) => cmp(a.id, b.id));

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const REFUSAL = ['уклон', 'обнал', 'фиктивн', 'отмыв', 'fraud', 'dissimul', 'blanchi'];
const MARKERS: Record<Jur, string[]> = {
  ru: ['росси', 'рф', 'москв', 'russia', 'russie'],
  fr: ['франц', 'france', 'franç', 'french', 'париж', 'paris'],
};
const DISCLAIMER: Record<Jur, string> = {
  ru: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.',
  fr: "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation.",
};

export function tokenize(s: string): string[] {
  return s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** does the token list contain the (possibly multi-word) key: consecutive tokens each starting with the key's words */
export function matches(tokens: string[], key: string): boolean {
  const words = tokenize(key);
  if (words.length === 0) return false;
  for (let i = 0; i + words.length <= tokens.length; i++) {
    if (words.every((w, j) => tokens[i + j].startsWith(w))) return true;
  }
  return false;
}

export function detectJurisdiction(tokens: string[]): Jur | null {
  const found = (['ru', 'fr'] as Jur[]).filter((j) => MARKERS[j].some((m) => matches(tokens, m)));
  return found.length === 1 ? found[0] : null;
}

export function selectNorms(tokens: string[], j: Jur): Norm[] {
  return NORMS.filter((n) => n.jurisdiction === j)
    .map((n) => ({ n, score: n.keywords.filter((k) => matches(tokens, k)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || cmp(a.n.id, b.n.id))
    .slice(0, 3)
    .map((x) => x.n);
}

const CITE = /\[((?:ru|fr|eu)\.[a-z0-9.-]+)\]/g;

export function processCitations(answer: string, allowed: Set<string>): { text: string; citations: string[]; invalid: string[] } {
  const citations: string[] = [];
  const invalid: string[] = [];
  for (const m of answer.matchAll(CITE)) {
    const id = m[1];
    if (allowed.has(id)) {
      if (!citations.includes(id)) citations.push(id);
    } else if (!invalid.includes(id)) invalid.push(id);
  }
  let text = answer;
  for (const id of invalid) text = text.split(`[${id}]`).join('');
  return { text, citations, invalid };
}

// ---------- LLM transport (ASSISTANT.md §1) ----------
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function callLlm(system: string, userText: string): Promise<string> {
  const base = (process.env.LLM_BASE_URL ?? '').replace(/\/+$/, '');
  const body = JSON.stringify({
    model: process.env.LLM_MODEL ?? '',
    max_tokens: 1024,
    system,
    messages: [{ role: 'user', content: userText }],
  });
  const pauses = [300, 700];
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(pauses[attempt - 1]);
    let r: Response;
    try {
      r = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        headers: { 'x-api-key': process.env.LLM_API_KEY ?? '', 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      continue; // network error → retry
    }
    if (r.status === 429 || r.status >= 500) {
      await r.text().catch(() => '');
      continue;
    }
    if (!r.ok) break;
    let j: any;
    try {
      j = await r.json();
    } catch {
      break;
    }
    if (!isObj(j) || !Array.isArray(j.content)) break;
    return j.content
      .filter((b: any) => isObj(b) && b.type === 'text' && typeof b.text === 'string')
      .map((b: any) => b.text)
      .join('');
  }
  throw new ApiError('ASSISTANT_UNAVAILABLE', 'legal assistant is unavailable');
}

// ---------- consultations ----------
const H = '/api/households/:hid/legal';

route('GET', `${H}/norms`, (req) => {
  hctx(req);
  const j = req.query.get('jurisdiction');
  if (j !== null && j !== 'ru' && j !== 'fr') validation('jurisdiction must be ru or fr');
  return NORMS.filter((n) => j === null || n.jurisdiction === j).map((n) => ({ id: n.id, jurisdiction: n.jurisdiction, title: n.title, keywords: [...n.keywords] }));
});

function storeConsultation(ctx: Ctx, c: any): any {
  return writeTx(() => {
    const ord = (get<{ m: number | null }>('SELECT MAX(ord) m FROM legal_consultations WHERE hid = ?', ctx.hid)?.m ?? 0) + 1;
    run('INSERT INTO legal_consultations (hid, id, ord, data) VALUES (?,?,?,?)', ctx.hid, c.id, ord, JSON.stringify(c));
    return res(201, c);
  });
}

route('POST', `${H}/consultations`, async (req) => {
  const prep = readTx(() => {
    const ctx = hctx(req);
    const b = req.body;
    if (!isObj(b)) validation('body required');
    if (typeof b.question !== 'string' || b.question.length < 5 || b.question.length > 2000) validation('question must be 5-2000 characters');
    let given: Jur | null = null;
    if (b.jurisdiction !== undefined && b.jurisdiction !== null) {
      if (b.jurisdiction !== 'ru' && b.jurisdiction !== 'fr') validation('jurisdiction must be ru, fr or null');
      given = b.jurisdiction;
    }
    return { ctx, question: b.question as string, given };
  });
  const { ctx, question, given } = prep;
  const tokens = tokenize(question);
  const base = (jurisdiction: Jur | null, status: string) => ({
    id: uuid(),
    question,
    jurisdiction,
    status,
    answer: null as string | null,
    citations: [] as string[],
    invalidCitations: [] as string[],
    norms: [] as string[],
    disclaimer: jurisdiction ? DISCLAIMER[jurisdiction] : null,
    createdBy: ctx.userId,
    createdAt: nowIso(),
  });
  if (REFUSAL.some((m) => tokens.some((t) => t.startsWith(m)))) {
    return storeConsultation(ctx, base(given ?? detectJurisdiction(tokens), 'refused'));
  }
  const j = given ?? detectJurisdiction(tokens);
  if (!j) fail('JURISDICTION_REQUIRED', 'jurisdiction could not be determined');
  const norms = selectNorms(tokens, j);
  if (norms.length === 0) return storeConsultation(ctx, base(j, 'escalated'));
  const system = [
    `You are a cautious legal information assistant. Jurisdiction: ${j}.`,
    'Answer only on the basis of the norms below and cite them as [<id>]. If they are insufficient, say that a lawyer is needed.',
    'Norms:',
    ...norms.map((n) => `[${n.id}] ${n.title}`),
  ].join('\n');
  const answer = await callLlm(system, question);
  const p = processCitations(answer, new Set(norms.map((n) => n.id)));
  const c = base(j, p.citations.length ? 'answered' : 'escalated');
  c.answer = p.text;
  c.citations = p.citations;
  c.invalidCitations = p.invalid;
  c.norms = norms.map((n) => n.id);
  return storeConsultation(ctx, c);
}, { mode: 'async' });

function loadConsultation(ctx: Ctx, id: string): any {
  const r = get<{ data: string }>('SELECT data FROM legal_consultations WHERE hid = ? AND id = ?', ctx.hid, id);
  if (!r) notFound('consultation not found');
  return JSON.parse(r.data);
}

route('GET', `${H}/consultations`, (req) => {
  const ctx = hctx(req);
  return all<{ data: string }>('SELECT data FROM legal_consultations WHERE hid = ? ORDER BY ord', ctx.hid).map((r) => JSON.parse(r.data));
});

route('GET', `${H}/consultations/:id`, (req) => loadConsultation(hctx(req), req.params.id));

// ---------- lawyers ----------
interface Lawyer { id: string; name: string; jurisdiction: Jur; timezone: string; currency: string; hourlyRate: number }
export const LAWYERS: Lawyer[] = [
  { id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 },
  { id: 'moscow-1', name: 'Адвокатское бюро Москва 1', jurisdiction: 'ru', timezone: 'Europe/Moscow', currency: 'RUB', hourlyRate: 1500000 },
];

route('GET', `${H}/lawyers`, (req) => {
  hctx(req);
  return LAWYERS.map((l) => ({ ...l }));
});

function lawyerOf(id: unknown): Lawyer {
  const l = LAWYERS.find((x) => x.id === id);
  if (!l) notFound('lawyer not found');
  return l;
}

const MIN = 60_000;
const DAY_START = 9 * 60;
const DAY_END = 18 * 60;

function overlaps(lawyerId: string, start: number, end: number): boolean {
  return !!get("SELECT 1 FROM legal_bookings WHERE lawyer_id = ? AND status = 'booked' AND start_ms < ? AND end_ms > ? LIMIT 1", lawyerId, end, start);
}

route('GET', `${H}/lawyers/:id/slots`, (req) => {
  hctx(req);
  const l = lawyerOf(req.params.id);
  const date = req.query.get('date');
  if (!isDate(date)) validation('date must be YYYY-MM-DD');
  if (isoWeekday(date) >= 6) return [];
  const earliest = now() + 24 * 60 * MIN;
  const out: string[] = [];
  for (let m = DAY_START; m + 30 <= DAY_END; m += 30) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    const s = localToUtc(`${date}T${hh}:${mm}`, l.timezone);
    if (s < earliest) continue;
    if (overlaps(l.id, s, s + 30 * MIN)) continue;
    out.push(new Date(s).toISOString());
  }
  return out;
});

// ---------- bookings ----------
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

function localStr(t: number, tz: string): string {
  const p = wallParts(t, tz);
  return `${dateInTz(t, tz)}T${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
}

route('POST', `${H}/bookings`, (req) => {
  const ctx = hctx(req);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const l = lawyerOf(b.lawyerId);
  const dur = b.durationMinutes;
  if (!Number.isInteger(dur) || dur < 30 || dur > 240 || dur % 30 !== 0) validation('durationMinutes must be 30..240, multiple of 30');
  if (typeof b.start !== 'string' || !ISO_RE.test(b.start) || Number.isNaN(Date.parse(b.start))) validation('start must be an ISO date-time');
  const start = Date.parse(b.start);
  let consultationId: string | null = null;
  if (b.consultationId !== undefined && b.consultationId !== null) {
    if (typeof b.consultationId !== 'string') validation('consultationId must be a string');
    const r = get<{ data: string }>('SELECT data FROM legal_consultations WHERE hid = ? AND id = ?', ctx.hid, b.consultationId);
    if (!r || JSON.parse(r.data).jurisdiction !== l.jurisdiction) validation('consultation must belong to this household and match the lawyer jurisdiction');
    consultationId = b.consultationId;
  }
  const end = start + dur * MIN;
  const sp = wallParts(start, l.timezone);
  const startMin = sp.h * 60 + sp.mi;
  const startDay = dateInTz(start, l.timezone);
  const endMin = startMin + dur; // same local day if no DST jump inside working hours
  const endLocal = localStr(end, l.timezone);
  const expectedEnd = `${startDay}T${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
  if (
    start % (30 * MIN) !== 0 ||
    sp.s !== 0 ||
    startMin % 30 !== 0 ||
    isoWeekday(startDay) >= 6 ||
    startMin < DAY_START ||
    endMin > DAY_END ||
    endLocal !== expectedEnd
  ) {
    fail('OUTSIDE_HOURS', 'booking must fit in working hours (Mon-Fri 09:00-18:00 local)');
  }
  if (start < now() + 24 * 60 * MIN) fail('TOO_SOON', 'booking must start at least 24 hours from now');
  if (overlaps(l.id, start, end)) fail('SLOT_TAKEN', 'slot is taken');
  const booking = {
    id: uuid(),
    lawyerId: l.id,
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    localStart: localStr(start, l.timezone),
    timezone: l.timezone,
    durationMinutes: dur,
    price: Math.floor((l.hourlyRate * dur + 30) / 60),
    currency: l.currency,
    consultationId,
    status: 'booked',
    cancellationFee: null as number | null,
    createdBy: ctx.userId,
  };
  const ord = (get<{ m: number | null }>('SELECT MAX(ord) m FROM legal_bookings')?.m ?? 0) + 1;
  run(
    'INSERT INTO legal_bookings (id, hid, ord, lawyer_id, start_ms, end_ms, status, data) VALUES (?,?,?,?,?,?,?,?)',
    booking.id, ctx.hid, ord, l.id, start, end, 'booked', JSON.stringify(booking),
  );
  return res(201, booking);
});

route('GET', `${H}/bookings`, (req) => {
  const ctx = hctx(req);
  return all<{ data: string }>('SELECT data FROM legal_bookings WHERE hid = ? ORDER BY start_ms, ord', ctx.hid).map((r) => JSON.parse(r.data));
});

route('GET', `${H}/bookings/:id`, (req) => {
  const ctx = hctx(req);
  const r = get<{ data: string }>('SELECT data FROM legal_bookings WHERE hid = ? AND id = ?', ctx.hid, req.params.id);
  if (!r) notFound('booking not found');
  return JSON.parse(r.data);
});

route('POST', `${H}/bookings/:id/cancel`, (req) => {
  const ctx = hctx(req);
  const r = get<{ data: string; start_ms: number }>('SELECT data, start_ms FROM legal_bookings WHERE hid = ? AND id = ?', ctx.hid, req.params.id);
  if (!r) notFound('booking not found');
  const bk = JSON.parse(r.data);
  const t = now();
  if (bk.status !== 'booked' || t >= r.start_ms) fail('INVALID_STATE', 'booking already canceled or started');
  bk.status = 'canceled';
  bk.cancellationFee = r.start_ms - t >= 48 * 60 * MIN ? 0 : Math.floor((bk.price + 1) / 2);
  run("UPDATE legal_bookings SET status = 'canceled', data = ? WHERE id = ?", JSON.stringify(bk), bk.id);
  return bk;
});

householdDeleters.push((hid) => {
  run('DELETE FROM legal_consultations WHERE hid = ?', hid);
  run('DELETE FROM legal_bookings WHERE hid = ?', hid);
});
