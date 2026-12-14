import { useState, type ReactNode } from 'react';
import { addDays, todayLocal } from '../../core/dates';
import { useHH } from '../../context';
import { FormError, RowBtn, useApi, useHHRunner } from '../../ui';
import { q } from './common';

interface CalItem {
  source: 'event' | 'bill';
  id: string;
  title: string;
  kind: string;
  occurrence: number;
  localStart: string;
  timezone: string;
  startUtc: string;
  endUtc: string;
  done: boolean;
}

export interface EventForm {
  title: string;
  kind: string;
  start: string;
  timezone: string;
  duration: string;
  freq: string;
  interval: string;
  count: string;
  until: string;
  reminders: string;
}

export function buildEvent(f: EventForm): { ok: true; body: Record<string, unknown> } | { ok: false; error: string } {
  const duration = f.duration.trim() === '' ? 0 : Number(f.duration.trim());
  if (!Number.isInteger(duration)) return { ok: false, error: 'VALIDATION: duration must be whole minutes' };
  const reminders: number[] = [];
  for (const part of f.reminders.split(',')) {
    const p = part.trim();
    if (!p) continue;
    const n = Number(p);
    if (!Number.isInteger(n)) return { ok: false, error: 'VALIDATION: reminders must be whole minutes' };
    reminders.push(n);
  }
  let recurrence: Record<string, unknown> | null = null;
  if (f.freq !== 'none') {
    const interval = f.interval.trim() === '' ? 1 : Number(f.interval.trim());
    const count = f.count.trim() === '' ? null : Number(f.count.trim());
    if (!Number.isInteger(interval) || (count !== null && !Number.isInteger(count)))
      return { ok: false, error: 'VALIDATION: interval/count must be whole numbers' };
    recurrence = { freq: f.freq, interval, until: f.until.trim() === '' ? null : f.until.trim(), count };
  }
  return {
    ok: true,
    body: {
      title: f.title.trim(),
      kind: f.kind,
      start: f.start.trim(),
      timezone: f.timezone.trim(),
      durationMinutes: duration,
      entityId: null,
      recurrence,
      reminders,
    },
  };
}

export function Calendar(): ReactNode {
  const { store, snap } = useHH();
  const api = useApi();
  const { error, setError, run } = useHHRunner();
  const today = todayLocal();
  const [form, setForm] = useState<EventForm>({
    title: '',
    kind: 'deadline',
    start: `${today}T09:00`,
    timezone: snap.state.household.timezone ?? 'UTC',
    duration: '0',
    freq: 'none',
    interval: '1',
    count: '',
    until: '',
    reminders: '',
  });
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, 30));
  const [items, setItems] = useState<CalItem[] | null>(null);
  const canWrite = store.canWrite;
  const set = (patch: Partial<EventForm>) => setForm((f) => ({ ...f, ...patch }));
  const iso = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d.trim()) ? `${d.trim()}T00:00:00.000Z` : d.trim());

  const load = async () => {
    setItems((await api<CalItem[]>('GET', `/calendar?from=${q(iso(from))}&to=${q(iso(to))}`)) ?? []);
  };

  const add = () => {
    const built = buildEvent(form);
    if (!built.ok) return setError(built.error);
    void run(async () => {
      await api('POST', '/events', built.body);
      set({ title: '' });
      if (items) await load();
    });
  };

  const toggle = (it: CalItem) =>
    void run(async () => {
      await api('POST', `/events/${q(it.id)}/${it.done ? 'reopen' : 'complete'}`, { occurrence: it.occurrence });
      await load();
    });

  return (
    <section>
      <h3>Calendar</h3>
      {canWrite && (
        <div className="form">
          <input data-testid="event-title" placeholder="title" value={form.title} onChange={(e) => set({ title: e.target.value })} />
          <select data-testid="event-kind" value={form.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="deadline">deadline</option>
            <option value="meeting">meeting</option>
            <option value="task">task</option>
          </select>
          <input data-testid="event-start" value={form.start} onChange={(e) => set({ start: e.target.value })} />
          <input data-testid="event-timezone" value={form.timezone} onChange={(e) => set({ timezone: e.target.value })} />
          <input
            data-testid="event-duration"
            placeholder="minutes"
            value={form.duration}
            onChange={(e) => set({ duration: e.target.value })}
          />
          <select data-testid="event-freq" value={form.freq} onChange={(e) => set({ freq: e.target.value })}>
            <option value="none">none</option>
            <option value="weekly">weekly</option>
            <option value="monthly">monthly</option>
            <option value="yearly">yearly</option>
          </select>
          <input data-testid="event-interval" placeholder="interval" value={form.interval} onChange={(e) => set({ interval: e.target.value })} />
          <input data-testid="event-count" placeholder="count" value={form.count} onChange={(e) => set({ count: e.target.value })} />
          <input data-testid="event-until" placeholder="until" value={form.until} onChange={(e) => set({ until: e.target.value })} />
          <input
            data-testid="event-reminders"
            placeholder="reminders, minutes"
            value={form.reminders}
            onChange={(e) => set({ reminders: e.target.value })}
          />
          <button data-testid="event-add" onClick={add}>
            Add event
          </button>
        </div>
      )}
      <div className="form">
        <input data-testid="cal-from" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input data-testid="cal-to" value={to} onChange={(e) => setTo(e.target.value)} />
        <button data-testid="cal-show" onClick={() => void run(load)}>
          Show
        </button>
      </div>
      <FormError error={error} />
      {(items ?? []).map((it) => (
        <div key={`${it.source}-${it.id}-${it.occurrence}`} className="row" data-testid="cal-item">
          <span>{it.title}</span>
          <span className="meta" data-meta={` ${it.kind} #${it.occurrence} `} />
          <span data-testid="cal-local">
            {it.localStart} {it.timezone}
          </span>
          <span className="meta" data-meta=" UTC " />
          <span data-testid="cal-utc">{it.startUtc}</span>
          {it.done && <span className="meta" data-meta=" ✓ done" />}
          {it.source === 'event' &&
            canWrite &&
            (it.done ? (
              <RowBtn testid="cal-reopen" label="Reopen" onClick={() => toggle(it)} />
            ) : (
              <RowBtn testid="cal-complete" label="Complete" onClick={() => toggle(it)} />
            ))}
        </div>
      ))}
    </section>
  );
}
