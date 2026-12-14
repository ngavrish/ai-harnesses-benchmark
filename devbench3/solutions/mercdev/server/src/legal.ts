import { App, now, nowIso } from './core.js';
import { route, H, hctx, reply, Req } from './http.js';
import { fail, v, isObj, isStr, isInt, uuid, isDate, localToUtc, utcToLocal, isoWeekday, divRound } from './util.js';

export const NORMS: { id: string; jurisdiction: 'ru' | 'fr'; title: string; keywords: string[] }[] = [
  { id: 'ru.gk.1111', jurisdiction: 'ru', title: 'ГК РФ ст. 1111. Основания наследования', keywords: ['наследован', 'наследств', 'завещан'] },
  { id: 'ru.gk.1118', jurisdiction: 'ru', title: 'ГК РФ ст. 1118. Общие положения о завещании', keywords: ['завещан'] },
  { id: 'ru.gk.1140.1', jurisdiction: 'ru', title: 'ГК РФ ст. 1140.1. Наследственный договор', keywords: ['наследственный', 'договор'] },
  { id: 'ru.gk.1142', jurisdiction: 'ru', title: 'ГК РФ ст. 1142. Наследники первой очереди', keywords: ['наследник', 'очеред', 'дети', 'супруг'] },
  { id: 'ru.gk.1149', jurisdiction: 'ru', title: 'ГК РФ ст. 1149. Право на обязательную долю в наследстве', keywords: ['обязательн', 'дол', 'нетрудоспособн'] },
  { id: 'ru.gk.1154', jurisdiction: 'ru', title: 'ГК РФ ст. 1154. Срок принятия наследства', keywords: ['срок', 'принят', 'шесть', 'месяц'] },
  { id: 'ru.gk.123.20-4', jurisdiction: 'ru', title: 'ГК РФ ст. 123.20-4. Личный фонд (п. 2 — наследственный фонд; ред. 287-ФЗ от 01.07.2021)', keywords: ['фонд', 'наследственный', 'личный'] },
  { id: 'ru.nk.207', jurisdiction: 'ru', title: 'НК РФ ст. 207. Налогоплательщики (налоговое резидентство)', keywords: ['резидент', '183', 'дн'] },
  { id: 'ru.nk.217', jurisdiction: 'ru', title: 'НК РФ ст. 217. Доходы, не подлежащие налогообложению (п. 18 — наследство, п. 18.1 — дарение от членов семьи)', keywords: ['наследств', 'дарен', 'освобожд', 'ндфл'] },
  { id: 'ru.nk.224', jurisdiction: 'ru', title: 'НК РФ ст. 224. Налоговые ставки', keywords: ['ставк', 'ндфл', 'прогрессивн'] },
  { id: 'fr.cc.720', jurisdiction: 'fr', title: 'Code civil art. 720. Ouverture des successions', keywords: ['succession', 'ouverture', 'domicile', 'наследств'] },
  { id: 'fr.cc.912', jurisdiction: 'fr', title: 'Code civil art. 912. Réserve héréditaire', keywords: ['réserve', 'réservataire', 'héritier', 'обязательн'] },
  { id: 'fr.cc.913', jurisdiction: 'fr', title: 'Code civil art. 913. Quotité disponible', keywords: ['quotité', 'disponible', 'enfant', 'дол'] },
  { id: 'fr.cc.2011', jurisdiction: 'fr', title: 'Code civil art. 2011. Définition de la fiducie', keywords: ['fiducie', 'trust', 'траст'] },
  { id: 'fr.cc.2013', jurisdiction: 'fr', title: 'Code civil art. 2013. Nullité de la fiducie-libéralité', keywords: ['fiducie', 'libéralité', 'донац'] },
  { id: 'fr.cgi.4b', jurisdiction: 'fr', title: 'CGI art. 4 B. Domicile fiscal', keywords: ['domicile', 'résident', 'resident', 'резидент'] },
  { id: 'fr.cgi.750ter', jurisdiction: 'fr', title: 'CGI art. 750 ter. Territorialité des droits de mutation à titre gratuit', keywords: ['territorial', 'donation', 'succession', 'дарен'] },
  { id: 'fr.cgi.777', jurisdiction: 'fr', title: 'CGI art. 777. Tarif des droits de mutation à titre gratuit', keywords: ['droits', 'tarif', 'barème', 'налог'] },
  { id: 'fr.cgi.779', jurisdiction: 'fr', title: 'CGI art. 779. Abattements', keywords: ['abattement', 'вычет'] },
  { id: 'eu.650.21', jurisdiction: 'fr', title: 'Règlement (UE) n° 650/2012 art. 21. Loi applicable : résidence habituelle', keywords: ['loi', 'applicable', 'résidence', 'habituelle', 'право', 'применим'] },
  { id: 'eu.650.22', jurisdiction: 'fr', title: 'Règlement (UE) n° 650/2012 art. 22. Choix de loi', keywords: ['choix', 'nationalité', 'гражданств'] },
];
const REFUSE = ['уклон', 'обнал', 'фиктивн', 'отмыв', 'fraud', 'dissimul', 'blanchi'];
const MARKERS: Record<string, string[]> = { ru: ['росси', 'рф', 'москв', 'russia', 'russie'], fr: ['франц', 'france', 'franç', 'french', 'париж', 'paris'] };
const DISCLAIMER: Record<string, string> = {
  ru: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.',
  fr: "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation.",
};

export const tokenize = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export function keyMatches(tokens: string[], key: string): boolean {
  const words = tokenize(key);
  if (!words.length) return false;
  for (let i = 0; i + words.length <= tokens.length; i++) if (words.every((w, j) => tokens[i + j].startsWith(w))) return true;
  return false;
}

route('GET', H + '/legal/norms', (r) => {
  hctx(r);
  const j = r.query.jurisdiction;
  if (j !== undefined && j !== 'ru' && j !== 'fr') v('jurisdiction invalid');
  return NORMS.filter((n) => !j || n.jurisdiction === j).sort((a, b) => (a.id < b.id ? -1 : 1)).map((n) => ({ id: n.id, jurisdiction: n.jurisdiction, title: n.title, keywords: n.keywords }));
});

async function llm(app: App, system: string, question: string): Promise<string> {
  const { llmUrl, llmKey, llmModel } = app.cfg;
  if (!llmUrl) fail('ASSISTANT_UNAVAILABLE', 'assistant not configured');
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(llmUrl!.replace(/\/$/, '') + '/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': llmKey ?? '', 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: llmModel ?? 'claude-sonnet-5-5', max_tokens: 1024, system, messages: [{ role: 'user', content: question }] }),
        signal: AbortSignal.timeout(60000),
      });
      if (res.ok) {
        const j: any = await res.json();
        if (Array.isArray(j?.content)) return j.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join('');
      } else await res.arrayBuffer().catch(() => undefined);
    } catch {
      /* retry */
    }
    if (i < 2) await new Promise((r) => setTimeout(r, 400 * (i + 1)));
  }
  return fail('ASSISTANT_UNAVAILABLE', 'assistant unavailable');
}

route('POST', H + '/legal/consultations', async (r: Req) => {
  const ctx = r.app.db.read(() => hctx(r));
  const b = r.body;
  if (!isObj(b) || !isStr(b.question) || b.question.length < 5 || b.question.length > 2000) v('question must be 5..2000 characters');
  const given = b.jurisdiction ?? null;
  if (given !== null && given !== 'ru' && given !== 'fr') v('jurisdiction invalid');
  const tokens = tokenize(b.question);
  const found = (['ru', 'fr'] as const).filter((j) => MARKERS[j].some((m) => tokens.some((t) => t.startsWith(m))));
  const auto = found.length === 1 ? found[0] : null;
  const c: any = { id: uuid(), question: b.question, jurisdiction: given, status: '', answer: null, citations: [], invalidCitations: [], norms: [], disclaimer: null, createdBy: r.uid, createdAt: nowIso(r.app) };
  if (tokens.some((t) => REFUSE.some((m) => t.startsWith(m)))) {
    c.status = 'refused';
    c.jurisdiction = given ?? auto;
  } else {
    if (!given && !auto) fail('JURISDICTION_REQUIRED', 'jurisdiction could not be determined');
    c.jurisdiction = given ?? auto;
    const scored = NORMS.filter((n) => n.jurisdiction === c.jurisdiction)
      .map((n) => ({ n, s: n.keywords.filter((k) => keyMatches(tokens, k)).length }))
      .filter((x) => x.s > 0)
      .sort((a, b2) => b2.s - a.s || (a.n.id < b2.n.id ? -1 : 1))
      .slice(0, 3);
    c.norms = scored.map((x) => x.n.id);
    if (!scored.length) c.status = 'escalated';
    else {
      const system = [`Jurisdiction: ${c.jurisdiction}`, 'Answer only on the basis of these norms and cite them as [id]:', ...scored.map((x) => `[${x.n.id}] ${x.n.title}`)].join('\n');
      let text = await llm(r.app, system, b.question);
      const cites: string[] = [], invalid: string[] = [];
      for (const m of text.matchAll(/\[((?:ru|fr|eu)\.[a-z0-9.-]+)\]/g)) {
        const id = m[1];
        if (c.norms.includes(id)) {
          if (!cites.includes(id)) cites.push(id);
        } else if (!invalid.includes(id)) invalid.push(id);
      }
      for (const id of invalid) text = text.split(`[${id}]`).join('');
      c.answer = text;
      c.citations = cites;
      c.invalidCitations = invalid;
      c.status = cites.length ? 'answered' : 'escalated';
    }
  }
  c.disclaimer = c.jurisdiction ? DISCLAIMER[c.jurisdiction] : null;
  r.app.db.write(() => r.app.db.run('INSERT INTO consults(id,hid,ord,data) VALUES(?,?,?,?)', c.id, ctx.hh.id, r.app.db.counter('consult'), JSON.stringify(c)));
  return reply(201, c);
}, { async: true });
route('GET', H + '/legal/consultations', (r) => {
  const ctx = hctx(r);
  return ctx.db.all<{ data: string }>('SELECT data FROM consults WHERE hid=? ORDER BY ord', ctx.hh.id).map((x) => JSON.parse(x.data));
});
route('GET', H + '/legal/consultations/:id', (r) => {
  const ctx = hctx(r);
  const c = ctx.db.get<{ data: string }>('SELECT data FROM consults WHERE hid=? AND id=?', ctx.hh.id, r.params.id);
  if (!c) fail('NOT_FOUND', 'consultation not found');
  return JSON.parse(c.data);
});

// ---------------- lawyers & bookings ----------------
export const LAWYERS = [
  { id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 },
  { id: 'moscow-1', name: 'Адвокатское бюро Москва 1', jurisdiction: 'ru', timezone: 'Europe/Moscow', currency: 'RUB', hourlyRate: 1500000 },
];
route('GET', H + '/legal/lawyers', (r) => {
  hctx(r);
  return LAWYERS;
});
const lawyer = (id: string) => LAWYERS.find((l) => l.id === id) ?? fail('NOT_FOUND', 'lawyer not found');
const active = (app: App, lid: string) => app.db.all<{ start: number; end_: number }>(`SELECT start, end_ FROM bookings WHERE lawyer=? AND status='booked'`, lid);

route('GET', H + '/legal/lawyers/:id/slots', (r) => {
  hctx(r);
  const l = lawyer(r.params.id);
  const date = r.query.date;
  if (!isDate(date)) v('date invalid');
  if (isoWeekday(date) > 5) return [];
  const busy = active(r.app, l.id);
  const min = now(r.app) + 86400000;
  const res: string[] = [];
  for (let m = 9 * 60; m <= 17 * 60 + 30; m += 30) {
    const t = localToUtc(`${date}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, l.timezone);
    if (t < min) continue;
    if (busy.some((b) => b.start < t + 1800000 && t < b.end_)) continue;
    res.push(new Date(t).toISOString());
  }
  return res;
});

function bookingOut(b: any): any {
  return JSON.parse(b.data);
}
route('POST', H + '/legal/bookings', (r) => {
  const ctx = hctx(r);
  const b = r.body;
  if (!isObj(b) || !isStr(b.lawyerId) || !isStr(b.start) || !isInt(b.durationMinutes)) v('lawyerId, start, durationMinutes required');
  const l = lawyer(b.lawyerId);
  const start = Date.parse(b.start);
  if (Number.isNaN(start)) v('start invalid');
  const dur = b.durationMinutes;
  if (dur < 30 || dur > 240 || dur % 30 !== 0) v('durationMinutes invalid');
  if (start % 1800000 !== 0) v('start must be on a 30-minute boundary');
  const cid = b.consultationId ?? null;
  if (cid !== null) {
    const c = ctx.db.get<{ data: string }>('SELECT data FROM consults WHERE hid=? AND id=?', ctx.hh.id, cid);
    if (!c || JSON.parse(c.data).jurisdiction !== l.jurisdiction) v('consultationId invalid');
  }
  const end = start + dur * 60000;
  const ls = utcToLocal(start, l.timezone), le = utcToLocal(end, l.timezone);
  const sameDay = ls.slice(0, 10) === le.slice(0, 10);
  if (!sameDay || isoWeekday(ls.slice(0, 10)) > 5 || ls.slice(11) < '09:00' || le.slice(11) > '18:00') fail('OUTSIDE_HOURS', 'outside working hours');
  if (start < now(r.app) + 86400000) fail('TOO_SOON', 'booking must be at least 24 hours ahead');
  if (active(r.app, l.id).some((x) => x.start < end && start < x.end_)) fail('SLOT_TAKEN', 'slot taken');
  const bk = {
    id: uuid(), lawyerId: l.id, start: new Date(start).toISOString(), end: new Date(end).toISOString(), localStart: ls, timezone: l.timezone, durationMinutes: dur,
    price: Number(divRound(BigInt(l.hourlyRate) * BigInt(dur), 60n)), currency: l.currency, consultationId: cid, status: 'booked', cancellationFee: null, createdBy: r.uid,
  };
  ctx.db.run('INSERT INTO bookings(id,hid,lawyer,start,end_,status,data) VALUES(?,?,?,?,?,?,?)', bk.id, ctx.hh.id, l.id, start, end, 'booked', JSON.stringify(bk));
  return reply(201, bk);
});
route('POST', H + '/legal/bookings/:id/cancel', (r) => {
  const ctx = hctx(r);
  const row = ctx.db.get<any>('SELECT * FROM bookings WHERE id=? AND hid=?', r.params.id, ctx.hh.id);
  if (!row) fail('NOT_FOUND', 'booking not found');
  const bk = bookingOut(row);
  if (bk.status !== 'booked' || now(r.app) >= row.start) fail('INVALID_STATE', 'booking cannot be canceled');
  bk.status = 'canceled';
  bk.cancellationFee = row.start - now(r.app) >= 48 * 3600000 ? 0 : Number(divRound(BigInt(bk.price), 2n));
  ctx.db.run('UPDATE bookings SET status=?, data=? WHERE id=?', 'canceled', JSON.stringify(bk), bk.id);
  return bk;
});
route('GET', H + '/legal/bookings', (r) => {
  const ctx = hctx(r);
  return ctx.db.all<any>('SELECT data FROM bookings WHERE hid=? ORDER BY start', ctx.hh.id).map(bookingOut);
});
