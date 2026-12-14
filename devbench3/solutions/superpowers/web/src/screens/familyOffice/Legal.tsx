import { useCallback, useEffect, useState } from 'react';
import { formatMoney, todayStr } from '../../money';
import { FormError, Select, useAction } from '../../ui';
import type { ScreenProps } from '../Shell';
import { Btn, enc, Field, int } from './common';

export function localTime(iso: string, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
    const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return `${h}:${m}`;
  } catch {
    return iso.slice(11, 16);
  }
}

export function LegalScreen({ store, api }: ScreenProps) {
  const { run, error } = useAction(store);
  const B = store.base;
  const [question, setQuestion] = useState('');
  const [jurisdiction, setJurisdiction] = useState('auto');
  const [consultations, setConsultations] = useState<any[]>([]);
  const [norms, setNorms] = useState<Record<string, string>>({});
  const [lawyers, setLawyers] = useState<any[]>([]);
  const [lawyerId, setLawyerId] = useState('');
  const [date, setDate] = useState(todayStr());
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [duration, setDuration] = useState('30');
  const [bookings, setBookings] = useState<any[]>([]);

  const load = useCallback(async () => {
    const [c, l, b] = await Promise.all([
      api.get<any[]>(`${B}/legal/consultations`),
      api.get<any[]>(`${B}/legal/lawyers`),
      api.get<any[]>(`${B}/legal/bookings`),
    ]);
    setConsultations(Array.isArray(c) ? c : []);
    setLawyers(Array.isArray(l) ? l : []);
    setBookings(Array.isArray(b) ? b : []);
    const titles: Record<string, string> = {};
    for (const j of ['ru', 'fr']) {
      const n = await api.get<any[]>(`${B}/legal/norms?jurisdiction=${j}`).catch(() => []);
      for (const x of Array.isArray(n) ? n : []) titles[x.id] = x.title;
    }
    setNorms(titles);
  }, [api, B]);
  useEffect(() => void run(load), [run, load]);

  const effLawyer = lawyers.some((l) => l.id === lawyerId) ? lawyerId : (lawyers[0]?.id ?? '');
  const lawyer = lawyers.find((l) => l.id === effLawyer);

  const ask = () =>
    void run(async () => {
      const c = await api.post<any>(`${B}/legal/consultations`, { question, jurisdiction: jurisdiction === 'auto' ? null : jurisdiction });
      setConsultations((cs) => [...cs.filter((x) => x.id !== c.id), c]);
      setQuestion((v) => (v === question ? '' : v));
    });

  const showSlots = () =>
    void run(async () => {
      setSlot(null);
      const s = await api.get<string[]>(`${B}/legal/lawyers/${enc(effLawyer)}/slots?date=${enc(date)}`);
      setSlots(Array.isArray(s) ? s : []);
    });

  const book = () =>
    void run(async () => {
      const start = slot ?? slots?.[0];
      const latest = [...consultations].reverse().find((c) => c.jurisdiction === lawyer?.jurisdiction && c.status !== 'refused');
      await api.post(`${B}/legal/bookings`, { lawyerId: effLawyer, start, durationMinutes: int(duration, 'duration'), consultationId: latest?.id ?? null });
      await load();
      setSlots(null);
    });

  const cancel = (id: string) =>
    void run(async () => {
      await api.post(`${B}/legal/bookings/${enc(id)}/cancel`, {});
      await load();
    });

  return (
    <section>
      <h3>Legal</h3>
      <div className="form">
        <textarea data-testid="legal-question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Question" />
        <Select testid="legal-jurisdiction" value={jurisdiction} onChange={setJurisdiction} options={['auto', 'ru', 'fr'].map((j) => ({ value: j, label: j }))} />
        <Btn testid="legal-ask" onClick={ask}>Ask</Btn>
      </div>
      {consultations.map((c) => (
        <div key={c.id} data-testid="legal-consultation" className="consultation">
          <div>{c.question}</div>
          <div>
            Status: <span data-testid="legal-status">{c.status}</span>
          </div>
          {c.answer && <div data-testid="legal-answer">{c.answer}</div>}
          {(c.citations ?? []).map((id: string) => (
            <div key={id} data-testid="legal-citation">
              {id} {norms[id] ?? ''}
            </div>
          ))}
          {c.disclaimer && <div data-testid="legal-disclaimer">{c.disclaimer}</div>}
        </div>
      ))}
      <h4>Book a lawyer</h4>
      <div className="form">
        <Select testid="lawyer-select" value={effLawyer} onChange={setLawyerId} options={lawyers.map((l) => ({ value: l.id, label: l.name }))} />
        <Field testid="lawyer-date" value={date} onChange={setDate} placeholder="YYYY-MM-DD" />
        <Btn testid="lawyer-slots-show" onClick={showSlots}>Show slots</Btn>
      </div>
      {slots && (
        <div className="form">
          {slots.length === 0 && <span>No free slots</span>}
          {slots.map((s) => (
            <button key={s} type="button" data-testid="lawyer-slot" className={slot === s ? 'active' : ''} onClick={() => setSlot(s)}>
              {localTime(s, lawyer?.timezone ?? 'UTC')}
            </button>
          ))}
          <Field testid="booking-duration" value={duration} onChange={setDuration} placeholder="Minutes" />
          <Btn testid="booking-create" onClick={book}>Book</Btn>
        </div>
      )}
      <ul className="list">
        {bookings.map((b) => (
          <li key={b.id} data-testid="booking-row">
            <span>{lawyers.find((l) => l.id === b.lawyerId)?.name ?? b.lawyerId}</span>{' '}
            <span data-testid="booking-local">{`${b.localStart} ${b.timezone}`}</span>{' '}
            <span data-testid="booking-price">{formatMoney(b.price)}</span> {b.currency} <span data-testid="booking-status">{b.status}</span>
            {b.status === 'booked' && <Btn testid="booking-cancel" onClick={() => cancel(b.id)}>Cancel</Btn>}
            {b.cancellationFee !== null && b.cancellationFee !== undefined && <span data-testid="booking-fee">{formatMoney(b.cancellationFee)}</span>}
          </li>
        ))}
      </ul>
      <FormError error={error} />
    </section>
  );
}
