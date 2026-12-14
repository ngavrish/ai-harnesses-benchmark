import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { addDays, localTime, todayLocal } from '../../core/dates';
import { formatAmount } from '../../core/money';
import { FormError, RowBtn, useApi, useHHRunner } from '../../ui';
import { pick, q } from './common';

interface Norm {
  id: string;
  jurisdiction: string;
  title: string;
}

interface Consultation {
  id: string;
  question: string;
  jurisdiction: string | null;
  status: string;
  answer: string | null;
  citations: string[];
  invalidCitations: string[];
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

export function Legal(): ReactNode {
  const api = useApi();
  const { error, run } = useHHRunner();
  const [question, setQuestion] = useState('');
  const [jurisdiction, setJurisdiction] = useState('auto');
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [norms, setNorms] = useState<Record<string, string>>({});
  const [lawyers, setLawyers] = useState<Lawyer[]>([]);
  const [lawyerId, setLawyerId] = useState('');
  const [date, setDate] = useState(addDays(todayLocal(), 2));
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [duration, setDuration] = useState('60');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const lawyer = lawyers.find((l) => l.id === pick(lawyerId, lawyers.map((x) => x.id))) ?? null;

  const loadBookings = useCallback(async () => {
    setBookings((await api<Booking[]>('GET', '/legal/bookings')) ?? []);
  }, [api]);

  useEffect(() => {
    void run(async () => {
      const [cs, ru, fr, ls] = await Promise.all([
        api<Consultation[]>('GET', '/legal/consultations'),
        api<Norm[]>('GET', '/legal/norms?jurisdiction=ru'),
        api<Norm[]>('GET', '/legal/norms?jurisdiction=fr'),
        api<Lawyer[]>('GET', '/legal/lawyers'),
      ]);
      const loaded = cs ?? [];
      setConsultations((cur) => [...loaded, ...cur.filter((c) => !loaded.some((x) => x.id === c.id))]);
      const map: Record<string, string> = {};
      for (const n of [...(ru ?? []), ...(fr ?? [])]) map[n.id] = n.title;
      setNorms(map);
      setLawyers(ls ?? []);
      await loadBookings();
    });
  }, [api, run, loadBookings]);

  const ask = () =>
    void run(async () => {
      const c = await api<Consultation>('POST', '/legal/consultations', {
        question,
        jurisdiction: jurisdiction === 'auto' ? null : jurisdiction,
      });
      setConsultations((cs) => [...cs, c]);
      setQuestion('');
    });

  const showSlots = () =>
    void run(async () => {
      if (!lawyer) throw new Error('VALIDATION: choose a lawyer');
      setSlot(null);
      setSlots((await api<string[]>('GET', `/legal/lawyers/${q(lawyer.id)}/slots?date=${q(date.trim())}`)) ?? []);
    });

  const book = () =>
    void run(async () => {
      if (!lawyer) throw new Error('VALIDATION: choose a lawyer');
      if (!slot) throw new Error('VALIDATION: choose a slot');
      await api('POST', '/legal/bookings', {
        lawyerId: lawyer.id,
        start: slot,
        durationMinutes: Number(duration.trim()),
        consultationId: null,
      });
      setSlot(null);
      setSlots(null);
      await loadBookings();
    });

  const cancel = (b: Booking) =>
    void run(async () => {
      await api('POST', `/legal/bookings/${q(b.id)}/cancel`, {});
      await loadBookings();
    });

  return (
    <section>
      <h3>Legal</h3>
      <div className="form">
        <textarea
          data-testid="legal-question"
          rows={2}
          cols={60}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <select data-testid="legal-jurisdiction" value={jurisdiction} onChange={(e) => setJurisdiction(e.target.value)}>
          <option value="auto">auto</option>
          <option value="ru">ru</option>
          <option value="fr">fr</option>
        </select>
        <button data-testid="legal-ask" onClick={ask}>
          Ask
        </button>
      </div>
      <FormError error={error} />
      {consultations.map((c) => (
        <div key={c.id} className="row" data-testid="legal-consultation" style={{ display: 'block' }}>
          <div className="muted">{c.question}</div>
          <div>
            Status: <span data-testid="legal-status">{c.status}</span>
          </div>
          {c.answer !== null && (
            <div data-testid="legal-answer" style={{ whiteSpace: 'pre-wrap' }}>
              {c.answer}
            </div>
          )}
          {c.citations.map((id) => (
            <div key={id} data-testid="legal-citation">
              {id} {norms[id] ?? ''}
            </div>
          ))}
          {c.disclaimer && <div data-testid="legal-disclaimer">{c.disclaimer}</div>}
        </div>
      ))}
      <h4>Book a lawyer</h4>
      <div className="form">
        <select data-testid="lawyer-select" value={lawyer?.id ?? ''} onChange={(e) => setLawyerId(e.target.value)}>
          {lawyers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <input data-testid="lawyer-date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button data-testid="lawyer-slots-show" onClick={showSlots}>
          Show slots
        </button>
      </div>
      {slots && lawyer && (
        <div className="form">
          {slots.length === 0 && <span className="muted">No free slots</span>}
          {slots.map((s) => (
            <button
              key={s}
              data-testid="lawyer-slot"
              className={slot === s ? 'active' : ''}
              aria-pressed={slot === s}
              onClick={() => setSlot(s)}
            >
              {localTime(s, lawyer.timezone)}
            </button>
          ))}
        </div>
      )}
      <div className="form">
        <input data-testid="booking-duration" value={duration} onChange={(e) => setDuration(e.target.value)} />
        <button data-testid="booking-create" onClick={book}>
          Book
        </button>
      </div>
      {bookings.map((b) => (
        <div key={b.id} className="row" data-testid="booking-row">
          <span className="meta" data-meta={`${lawyers.find((l) => l.id === b.lawyerId)?.name ?? b.lawyerId} `} />
          <span data-testid="booking-local">
            {b.localStart} {b.timezone}
          </span>
          <span className="meta" data-meta=" price " />
          <span data-testid="booking-price">{formatAmount(b.price)}</span>
          <span className="meta" data-meta={` ${b.currency} `} />
          <span data-testid="booking-status">{b.status}</span>
          {b.status === 'booked' && <RowBtn testid="booking-cancel" label="Cancel" onClick={() => cancel(b)} />}
          {b.cancellationFee !== null && b.cancellationFee !== undefined && (
            <>
              <span className="meta" data-meta=" fee " />
              <span data-testid="booking-fee">{formatAmount(b.cancellationFee)}</span>
            </>
          )}
        </div>
      ))}
    </section>
  );
}
