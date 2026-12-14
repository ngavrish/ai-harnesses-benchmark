import { useEffect, useState } from 'react';
import { request } from '../api';
import { todayIso } from '../calc';
import { UserError } from '../controller';
import { useController } from '../context';
import { formatMoney, parseIntStrict } from '../money';
import { Btn, Input, Select, enc } from './common';

interface Consultation {
  id: string;
  question: string;
  jurisdiction: string | null;
  status: string;
  answer: string | null;
  citations: string[];
  invalidCitations: string[];
  norms: string[];
  disclaimer: string | null;
}

interface Lawyer {
  id: string;
  name: string;
  jurisdiction: string;
  timezone: string;
  currency: string;
  hourlyRate: number;
}

interface Booking {
  id: string;
  lawyerId: string;
  start: string;
  localStart: string;
  timezone: string;
  durationMinutes: number;
  price: number;
  currency: string;
  status: string;
  cancellationFee: number | null;
}

/** Local wall-clock time HH:MM of an ISO instant in a time zone. */
export function localHHMM(iso: string, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
    const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return `${h}:${m}`;
  } catch {
    return iso.slice(11, 16);
  }
}

export function LegalScreen() {
  const c = useController();
  const [question, setQuestion] = useState('');
  const [jurisdiction, setJurisdiction] = useState('auto');
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [norms, setNorms] = useState<Record<string, string>>({});
  const [lawyers, setLawyers] = useState<Lawyer[]>([]);
  const [lawyerId, setLawyerId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [duration, setDuration] = useState('30');
  const [bookings, setBookings] = useState<Booking[]>([]);

  const loadBookings = async () => {
    try {
      setBookings(await request<Booking[]>(c.api(), 'GET', c.H('/legal/bookings')));
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    void c
      .online(async (cfg) => {
        const [cons, ru, fr, ls] = await Promise.all([
          request<Consultation[]>(cfg, 'GET', c.H('/legal/consultations')),
          request<{ id: string; title: string }[]>(cfg, 'GET', c.H('/legal/norms?jurisdiction=ru')),
          request<{ id: string; title: string }[]>(cfg, 'GET', c.H('/legal/norms?jurisdiction=fr')),
          request<Lawyer[]>(cfg, 'GET', c.H('/legal/lawyers')),
        ]);
        return { cons, norms: [...ru, ...fr], ls };
      })
      .then((r) => {
        if (!r) return;
        setConsultations((prev) => [...r.cons, ...prev.filter((p) => !r.cons.some((x) => x.id === p.id))]);
        setNorms(Object.fromEntries(r.norms.map((n) => [n.id, n.title])));
        setLawyers(r.ls);
      });
    void loadBookings();
  }, []);

  const lid = lawyerId && lawyers.some((l) => l.id === lawyerId) ? lawyerId : (lawyers[0]?.id ?? '');
  const lawyer = lawyers.find((l) => l.id === lid);

  const ask = async () => {
    const r = await c.online((cfg) =>
      request<Consultation>(cfg, 'POST', c.H('/legal/consultations'), {
        question,
        jurisdiction: jurisdiction === 'auto' ? null : jurisdiction,
      }),
    );
    if (r) {
      setConsultations((l) => [...l.filter((x) => x.id !== r.id), r]);
      setQuestion('');
    }
  };

  const showSlots = async () => {
    setSlot(null);
    const r = await c.online((cfg) => request<string[]>(cfg, 'GET', c.H(`/legal/lawyers/${lid}/slots?date=${enc(date.trim())}`)));
    setSlots(r ?? null);
  };

  const book = async () => {
    const r = await c.online((cfg) => {
      if (!slot) throw new UserError('VALIDATION: choose a slot');
      const d = parseIntStrict(duration);
      if (d === null) throw new UserError('VALIDATION: duration must be minutes');
      return request<Booking>(cfg, 'POST', c.H('/legal/bookings'), { lawyerId: lid, start: slot, durationMinutes: d, consultationId: null });
    });
    if (r) {
      await loadBookings();
      setSlot(null);
      if (slots) await showSlots();
    }
  };

  const cancel = async (b: Booking) => {
    const r = await c.online((cfg) => request<Booking>(cfg, 'POST', c.H(`/legal/bookings/${b.id}/cancel`), {}));
    if (r) await loadBookings();
  };

  return (
    <div>
      <h2>Legal</h2>
      <div className="form">
        <textarea data-testid="legal-question" value={question} onChange={(e) => setQuestion(e.target.value)} />
        <Select
          testId="legal-jurisdiction"
          value={jurisdiction}
          onChange={setJurisdiction}
          options={['auto', 'ru', 'fr'].map((k) => ({ value: k, label: k }))}
        />
        <Btn testId="legal-ask" onClick={() => void ask()}>
          Ask
        </Btn>
      </div>
      {consultations.map((x) => (
        <div key={x.id} data-testid="legal-consultation" className="consultation">
          <div className="question">{x.question}</div>
          <div>
            Status: <span data-testid="legal-status">{x.status}</span>
          </div>
          <div data-testid="legal-answer">{x.answer ?? ''}</div>
          {x.citations.map((id) => (
            <div key={id} data-testid="legal-citation">
              {id} {norms[id] ?? ''}
            </div>
          ))}
          {x.disclaimer && <div data-testid="legal-disclaimer">{x.disclaimer}</div>}
        </div>
      ))}
      <div className="form">
        <h4>Book a lawyer</h4>
        <Select testId="lawyer-select" value={lid} onChange={setLawyerId} options={lawyers.map((l) => ({ value: l.id, label: l.name }))} />
        <Input testId="lawyer-date" value={date} onChange={setDate} placeholder="YYYY-MM-DD" />
        <Btn testId="lawyer-slots-show" onClick={() => void showSlots()}>
          Show slots
        </Btn>
        {slots && (
          <div className="slots">
            {slots.length === 0 && <span>No free slots</span>}
            {slots.map((s) => (
              <button key={s} data-testid="lawyer-slot" className={slot === s ? 'active' : ''} onClick={() => setSlot(s)}>
                {localHHMM(s, lawyer?.timezone ?? 'UTC')}
              </button>
            ))}
          </div>
        )}
        <Input testId="booking-duration" value={duration} onChange={setDuration} placeholder="Minutes" />
        <Btn testId="booking-create" onClick={() => void book()}>
          Book
        </Btn>
      </div>
      <ul className="list">
        {bookings.map((b) => (
          <li key={b.id} data-testid="booking-row">
            {lawyers.find((l) => l.id === b.lawyerId)?.name ?? b.lawyerId}{' '}
            <span data-testid="booking-local">
              {b.localStart} {b.timezone}
            </span>{' '}
            <span data-testid="booking-price">{formatMoney(b.price)}</span> {b.currency} <span data-testid="booking-status">{b.status}</span>{' '}
            {b.status !== 'canceled' && (
              <Btn testId="booking-cancel" onClick={() => void cancel(b)}>
                Cancel
              </Btn>
            )}
            {b.cancellationFee !== null && b.cancellationFee !== undefined && (
              <span>
                {' '}
                fee <span data-testid="booking-fee">{formatMoney(b.cancellationFee)}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
