/** LEGAL.md: norms corpus, consultation pipeline helpers, lawyers, slots and bookings (pure). */
import { LibError } from './errors.js';
import { isValidDate, localToUtc, parseIsoInstant, utcToLocal, weekdayOf } from './tz.js';

export type Jurisdiction = 'ru' | 'fr';

export interface Norm {
  id: string;
  jurisdiction: Jurisdiction;
  title: string;
  keywords: string[];
}

const n = (id: string, jurisdiction: Jurisdiction, title: string, keywords: string): Norm => ({
  id, jurisdiction, title, keywords: keywords.split(', '),
});

/** Embedded corpus, verbatim from LEGAL.md §1 (table order). */
export const NORMS: readonly Norm[] = [
  n('ru.gk.1111', 'ru', 'ГК РФ ст. 1111. Основания наследования', 'наследован, наследств, завещан'),
  n('ru.gk.1118', 'ru', 'ГК РФ ст. 1118. Общие положения о завещании', 'завещан'),
  n('ru.gk.1140.1', 'ru', 'ГК РФ ст. 1140.1. Наследственный договор', 'наследственный, договор'),
  n('ru.gk.1142', 'ru', 'ГК РФ ст. 1142. Наследники первой очереди', 'наследник, очеред, дети, супруг'),
  n('ru.gk.1149', 'ru', 'ГК РФ ст. 1149. Право на обязательную долю в наследстве', 'обязательн, дол, нетрудоспособн'),
  n('ru.gk.1154', 'ru', 'ГК РФ ст. 1154. Срок принятия наследства', 'срок, принят, шесть, месяц'),
  n('ru.gk.123.20-4', 'ru', 'ГК РФ ст. 123.20-4. Личный фонд (п. 2 — наследственный фонд; ред. 287-ФЗ от 01.07.2021)', 'фонд, наследственный, личный'),
  n('ru.nk.207', 'ru', 'НК РФ ст. 207. Налогоплательщики (налоговое резидентство)', 'резидент, 183, дн'),
  n('ru.nk.217', 'ru', 'НК РФ ст. 217. Доходы, не подлежащие налогообложению (п. 18 — наследство, п. 18.1 — дарение от членов семьи)', 'наследств, дарен, освобожд, ндфл'),
  n('ru.nk.224', 'ru', 'НК РФ ст. 224. Налоговые ставки', 'ставк, ндфл, прогрессивн'),
  n('fr.cc.720', 'fr', 'Code civil art. 720. Ouverture des successions', 'succession, ouverture, domicile, наследств'),
  n('fr.cc.912', 'fr', 'Code civil art. 912. Réserve héréditaire', 'réserve, réservataire, héritier, обязательн'),
  n('fr.cc.913', 'fr', 'Code civil art. 913. Quotité disponible', 'quotité, disponible, enfant, дол'),
  n('fr.cc.2011', 'fr', 'Code civil art. 2011. Définition de la fiducie', 'fiducie, trust, траст'),
  n('fr.cc.2013', 'fr', 'Code civil art. 2013. Nullité de la fiducie-libéralité', 'fiducie, libéralité, донац'),
  n('fr.cgi.4b', 'fr', 'CGI art. 4 B. Domicile fiscal', 'domicile, résident, resident, резидент'),
  n('fr.cgi.750ter', 'fr', 'CGI art. 750 ter. Territorialité des droits de mutation à titre gratuit', 'territorial, donation, succession, дарен'),
  n('fr.cgi.777', 'fr', 'CGI art. 777. Tarif des droits de mutation à titre gratuit', 'droits, tarif, barème, налог'),
  n('fr.cgi.779', 'fr', 'CGI art. 779. Abattements', 'abattement, вычет'),
  n('eu.650.21', 'fr', 'Règlement (UE) n° 650/2012 art. 21. Loi applicable : résidence habituelle', 'loi, applicable, résidence, habituelle, право, применим'),
  n('eu.650.22', 'fr', 'Règlement (UE) n° 650/2012 art. 22. Choix de loi', 'choix, nationalité, гражданств'),
];

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** `GET H/legal/norms?jurisdiction=` → norms (copies) of the jurisdiction (all if omitted), sorted by id. */
export function listNorms(jurisdiction?: Jurisdiction | null): Norm[] {
  return NORMS.filter((x) => !jurisdiction || x.jurisdiction === jurisdiction)
    .map((x) => ({ ...x, keywords: [...x.keywords] }))
    .sort(byId);
}

/** Lowercase, split into runs of Unicode letters/digits. */
export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** True if `key` (possibly multi-word) matches: its words appear as consecutive tokens, each token starting with the word. */
export function keyMatches(tokens: string[], key: string): boolean {
  const words = tokenize(key);
  if (words.length === 0) return false;
  for (let i = 0; i + words.length <= tokens.length; i++) {
    if (words.every((w, j) => tokens[i + j].startsWith(w))) return true;
  }
  return false;
}

export const REFUSAL_MARKERS = ['уклон', 'обнал', 'фиктивн', 'отмыв', 'fraud', 'dissimul', 'blanchi'] as const;
export const JURISDICTION_MARKERS: Record<Jurisdiction, readonly string[]> = {
  ru: ['росси', 'рф', 'москв', 'russia', 'russie'],
  fr: ['франц', 'france', 'franç', 'french', 'париж', 'paris'],
};

export const DISCLAIMERS: Record<Jurisdiction, string> = {
  ru: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.',
  fr: "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation.",
};

export function disclaimerFor(j: Jurisdiction | null): string | null {
  return j ? DISCLAIMERS[j] : null;
}

export function isRefused(tokens: string[]): boolean {
  return REFUSAL_MARKERS.some((m) => keyMatches(tokens, m));
}

/** Jurisdiction from markers: exactly one found → it, else null. */
export function detectJurisdiction(tokens: string[]): Jurisdiction | null {
  const ru = JURISDICTION_MARKERS.ru.some((m) => keyMatches(tokens, m));
  const fr = JURISDICTION_MARKERS.fr.some((m) => keyMatches(tokens, m));
  return ru === fr ? null : ru ? 'ru' : 'fr';
}

/** Up to 3 norms of the jurisdiction with score > 0, by score desc then id. */
export function selectNorms(tokens: string[], jurisdiction: Jurisdiction): Norm[] {
  return listNorms(jurisdiction)
    .map((x) => ({ x, score: x.keywords.filter((k) => keyMatches(tokens, k)).length }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || byId(a.x, b.x))
    .slice(0, 3)
    .map((s) => s.x);
}

/** LLM `system` text: contains the jurisdiction code and one `[<id>] <title>` line per selected norm. */
export function buildSystemPrompt(jurisdiction: Jurisdiction, norms: Norm[]): string {
  return [
    `You are a legal information assistant for a family office. Jurisdiction: ${jurisdiction}.`,
    'Answer only on the basis of the norms listed below. Cite every norm you rely on as [<id>] exactly as written.',
    'If the question cannot be answered from these norms, say so and recommend consulting a lawyer. Do not help with illegal purposes.',
    'Norms:',
    ...norms.map((x) => `[${x.id}] ${x.title}`),
  ].join('\n');
}

export type ConsultationPlan =
  | { status: 'refused'; jurisdiction: Jurisdiction | null; norms: []; disclaimer: string | null }
  | { status: 'escalated'; jurisdiction: Jurisdiction; norms: []; disclaimer: string }
  | { status: 'llm'; jurisdiction: Jurisdiction; norms: Norm[]; system: string; disclaimer: string };

/**
 * Steps 1–4 of LEGAL.md §2 (+ prompt for step 5). Validates `question` (5–2000 chars, string) and
 * `jurisdiction` ('ru' | 'fr' | null | undefined) → VALIDATION; no jurisdiction determinable (non-refused)
 * → LibError('JURISDICTION_REQUIRED'). For status 'llm' call the LLM with `system` and one user message = question.
 */
export function planConsultation(question: unknown, jurisdiction?: unknown): ConsultationPlan {
  if (typeof question !== 'string' || [...question].length < 5 || [...question].length > 2000) {
    throw new LibError('VALIDATION', 'question must be 5..2000 characters', { field: 'question' });
  }
  if (jurisdiction !== undefined && jurisdiction !== null && jurisdiction !== 'ru' && jurisdiction !== 'fr') {
    throw new LibError('VALIDATION', 'jurisdiction must be ru, fr or null', { field: 'jurisdiction' });
  }
  const tokens = tokenize(question);
  const given = (jurisdiction ?? null) as Jurisdiction | null;
  if (isRefused(tokens)) {
    const j = given ?? detectJurisdiction(tokens);
    return { status: 'refused', jurisdiction: j, norms: [], disclaimer: disclaimerFor(j) };
  }
  const j = given ?? detectJurisdiction(tokens);
  if (!j) throw new LibError('JURISDICTION_REQUIRED', 'jurisdiction could not be determined');
  const norms = selectNorms(tokens, j);
  if (norms.length === 0) return { status: 'escalated', jurisdiction: j, norms: [], disclaimer: DISCLAIMERS[j] };
  return { status: 'llm', jurisdiction: j, norms, system: buildSystemPrompt(j, norms), disclaimer: DISCLAIMERS[j] };
}

export const CITATION_ID_RE = /^(ru|fr|eu)\.[a-z0-9.-]+$/;

/**
 * Step 6: citations `[<id>]` in the LLM answer. Ids not among `selectedIds` are cut out (every exact
 * `[<id>]` substring) and listed in invalidCitations (unique, first appearance). citations = unique selected ids
 * by first appearance. status 'answered' iff ≥ 1 valid citation, else 'escalated'.
 */
export function processAnswer(text: string, selectedIds: string[]): {
  answer: string; citations: string[]; invalidCitations: string[]; status: 'answered' | 'escalated';
} {
  const selected = new Set(selectedIds);
  const citations: string[] = [];
  const invalid: string[] = [];
  for (const m of text.matchAll(/\[([^[\]]*)\]/g)) {
    const id = m[1];
    if (!CITATION_ID_RE.test(id)) continue;
    const list = selected.has(id) ? citations : invalid;
    if (!list.includes(id)) list.push(id);
  }
  let answer = text;
  for (const id of invalid) answer = answer.split(`[${id}]`).join('');
  return { answer, citations, invalidCitations: invalid, status: citations.length > 0 ? 'answered' : 'escalated' };
}

// ---------------------------------------------------------------- lawyers

export interface Lawyer {
  id: string;
  name: string;
  jurisdiction: Jurisdiction;
  timezone: string;
  currency: string;
  hourlyRate: number;
}

/** Built-in lawyers, verbatim (LEGAL.md §3). */
export const LAWYERS: readonly Lawyer[] = [
  { id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 },
  { id: 'moscow-1', name: 'Адвокатское бюро Москва 1', jurisdiction: 'ru', timezone: 'Europe/Moscow', currency: 'RUB', hourlyRate: 1500000 },
];

export function listLawyers(): Lawyer[] {
  return LAWYERS.map((l) => ({ ...l }));
}

export function findLawyer(id: string): Lawyer | null {
  const l = LAWYERS.find((x) => x.id === id);
  return l ? { ...l } : null;
}

/** Existing booking as needed for overlap checks (same lawyer; any status — canceled ones are ignored). */
export interface BookingSpan {
  start: string; // ISO UTC
  end: string; // ISO UTC
  status: string; // 'booked' | 'canceled'
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const OPEN = 9 * 60;
const CLOSE = 18 * 60;

function overlapsActive(startMs: number, endMs: number, bookings: BookingSpan[]): boolean {
  return bookings.some((b) => b.status !== 'canceled' && Date.parse(b.start) < endMs && startMs < Date.parse(b.end));
}

/**
 * `GET …/lawyers/{id}/slots?date=` → ISO UTC starts of free 30-min slots 09:00…17:30 lawyer-local on `date`,
 * not overlapping active bookings and ≥ now + 24h; weekend → []. Bad date → VALIDATION.
 */
export function lawyerSlots(lawyer: Lawyer, date: unknown, bookings: BookingSpan[], now: Date): string[] {
  if (!isValidDate(date)) throw new LibError('VALIDATION', 'date must be YYYY-MM-DD', { field: 'date' });
  const wd = weekdayOf(date);
  if (wd === 0 || wd === 6) return [];
  const earliest = now.getTime() + 24 * HOUR;
  const out: string[] = [];
  for (let m = OPEN; m + 30 <= CLOSE; m += 30) {
    const local = `${date}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const s = localToUtc(lawyer.timezone, local).getTime();
    if (s < earliest || overlapsActive(s, s + 30 * MIN, bookings)) continue;
    out.push(new Date(s).toISOString());
  }
  return out;
}

/** round(hourlyRate × minutes / 60), half away from zero (integer math). */
export function bookingPrice(hourlyRate: number, durationMinutes: number): number {
  const num = BigInt(hourlyRate) * BigInt(durationMinutes);
  const neg = num < 0n;
  const a = neg ? -num : num;
  const q = (2n * a + 60n) / 120n;
  return Number(neg ? -q : q);
}

export interface BookingDraft {
  lawyerId: string;
  start: string;
  end: string;
  localStart: string;
  timezone: string;
  durationMinutes: number;
  price: number;
  currency: string;
}

/**
 * Validate a booking request for `lawyer` against this lawyer's existing bookings. Check order:
 * VALIDATION (start not ISO instant; duration not integer 30–240 multiple of 30) →
 * OUTSIDE_HOURS (start not on a 30-minute boundary, or not wholly inside Mon–Fri 09:00–18:00 of one local day) →
 * TOO_SOON (start < now + 24h) → SLOT_TAKEN (overlaps an active booking).
 * consultationId checks are the caller's job.
 */
export function validateBooking(args: {
  lawyer: Lawyer; start: unknown; durationMinutes: unknown; bookings: BookingSpan[]; now: Date;
}): BookingDraft {
  const { lawyer, durationMinutes: dur } = args;
  const start = parseIsoInstant(args.start);
  if (!start) throw new LibError('VALIDATION', 'start must be an ISO instant', { field: 'start' });
  if (typeof dur !== 'number' || !Number.isInteger(dur) || dur < 30 || dur > 240 || dur % 30 !== 0) {
    throw new LibError('VALIDATION', 'durationMinutes must be 30..240, multiple of 30', { field: 'durationMinutes' });
  }
  const s = start.getTime();
  const e = s + dur * MIN;
  const ls = utcToLocal(lawyer.timezone, start);
  const le = utcToLocal(lawyer.timezone, new Date(e));
  const lsMin = +ls.slice(11, 13) * 60 + +ls.slice(14, 16);
  const leMin = +le.slice(11, 13) * 60 + +le.slice(14, 16);
  const wd = weekdayOf(ls.slice(0, 10));
  if (
    s % (30 * MIN) !== 0 || lsMin % 30 !== 0 || wd === 0 || wd === 6 ||
    lsMin < OPEN || le.slice(0, 10) !== ls.slice(0, 10) || leMin > CLOSE || leMin <= lsMin
  ) {
    throw new LibError('OUTSIDE_HOURS', 'booking must be within working hours');
  }
  if (s < args.now.getTime() + 24 * HOUR) throw new LibError('TOO_SOON', 'booking must start at least 24h from now');
  if (overlapsActive(s, e, args.bookings)) throw new LibError('SLOT_TAKEN', 'slot is taken');
  return {
    lawyerId: lawyer.id, start: start.toISOString(), end: new Date(e).toISOString(), localStart: ls,
    timezone: lawyer.timezone, durationMinutes: dur, price: bookingPrice(lawyer.hourlyRate, dur), currency: lawyer.currency,
  };
}

/**
 * Cancellation fee: already canceled or now ≥ start → LibError('INVALID_STATE');
 * 0 if start − now ≥ 48h, else round(price / 2) half away from zero.
 */
export function cancellationFee(booking: { start: string; price: number; status: string }, now: Date): number {
  const s = Date.parse(booking.start);
  if (booking.status === 'canceled' || now.getTime() >= s) throw new LibError('INVALID_STATE', 'booking cannot be canceled');
  if (s - now.getTime() >= 48 * HOUR) return 0;
  const p = booking.price;
  return p >= 0 ? Math.floor((p + 1) / 2) : -Math.floor((-p + 1) / 2);
}
