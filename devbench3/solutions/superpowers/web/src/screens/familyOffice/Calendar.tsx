import { useState } from 'react';
import { todayStr } from '../../money';
import { FormError, Select, useAction, ValidationError } from '../../ui';
import type { ScreenProps } from '../Shell';
import { Btn, enc, Field, int, useOnlineProbe } from './common';

function addDays(d: string, n: number): string {
  const t = new Date(`${d}T00:00:00.000Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export function CalendarScreen({ store, api }: ScreenProps) {
  const { run, error } = useAction(store);
  useOnlineProbe(run, api, store.base);
  const B = store.base;
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('meeting');
  const [start, setStart] = useState(`${todayStr()}T09:00`);
  const [tzInput, setTz] = useState<string | null>(null);
  const tz = tzInput ?? store.state.info.timezone ?? 'UTC';
  const [duration, setDuration] = useState('0');
  const [freq, setFreq] = useState('none');
  const [interval, setIntervalValue] = useState('1');
  const [count, setCount] = useState('');
  const [reminders, setReminders] = useState('');
  const [from, setFrom] = useState(todayStr());
  const [to, setTo] = useState(addDays(todayStr(), 30));
  const [items, setItems] = useState<any[] | null>(null);

  const load = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new ValidationError('dates must be YYYY-MM-DD');
    const list = await api.get<any[]>(`${B}/calendar?from=${enc(`${from}T00:00:00.000Z`)}&to=${enc(`${to}T00:00:00.000Z`)}`);
    setItems(Array.isArray(list) ? list : []);
  };

  const add = () =>
    void run(async () => {
      const rem = reminders
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => int(s, 'reminder'));
      await api.post(`${B}/events`, {
        title: title.trim(),
        kind,
        start: start.trim(),
        timezone: tz.trim(),
        durationMinutes: int(duration || '0', 'duration'),
        entityId: null,
        recurrence: freq === 'none' ? null : { freq, interval: int(interval || '1', 'interval'), until: null, count: count.trim() ? int(count, 'count') : null },
        reminders: rem,
      });
      setTitle((v) => (v === title ? '' : v));
      if (items) await load();
    });

  const toggle = (it: any, action: 'complete' | 'reopen') =>
    void run(async () => {
      await api.post(`${B}/events/${enc(it.id)}/${action}`, { occurrence: it.occurrence });
      await load();
    });

  return (
    <section>
      <h3>Calendar</h3>
      {store.canWrite && (
        <div className="form">
          <Field testid="event-title" value={title} onChange={setTitle} placeholder="Title" />
          <Select testid="event-kind" value={kind} onChange={setKind} options={['deadline', 'meeting', 'task'].map((k) => ({ value: k, label: k }))} />
          <Field testid="event-start" value={start} onChange={setStart} placeholder="YYYY-MM-DDTHH:MM" />
          <Field testid="event-timezone" value={tz} onChange={setTz} placeholder="Timezone" />
          <Field testid="event-duration" value={duration} onChange={setDuration} placeholder="Minutes" />
          <Select testid="event-freq" value={freq} onChange={setFreq} options={['none', 'weekly', 'monthly', 'yearly'].map((k) => ({ value: k, label: k }))} />
          <Field testid="event-interval" value={interval} onChange={setIntervalValue} placeholder="Interval" />
          <Field testid="event-count" value={count} onChange={setCount} placeholder="Count" />
          <Field testid="event-reminders" value={reminders} onChange={setReminders} placeholder="Reminders (min, comma separated)" />
          <Btn testid="event-add" onClick={add}>Add event</Btn>
        </div>
      )}
      <div className="form">
        <Field testid="cal-from" value={from} onChange={setFrom} placeholder="From" />
        <Field testid="cal-to" value={to} onChange={setTo} placeholder="To" />
        <Btn testid="cal-show" onClick={() => void run(load)}>Show</Btn>
      </div>
      <ul className="list">
        {(items ?? []).map((it, i) => (
          <li key={`${it.source}:${it.id}:${it.occurrence}:${i}`} data-testid="cal-item">
            <span>{it.title}</span> <small>{it.kind}</small> <span data-testid="cal-local">{`${it.localStart} ${it.timezone}`}</span>{' '}
            <span data-testid="cal-utc">{it.startUtc}</span> {it.done ? '✓ done' : ''}
            {it.source === 'event' &&
              store.canWrite &&
              (it.done ? <Btn testid="cal-reopen" onClick={() => toggle(it, 'reopen')}>Reopen</Btn> : <Btn testid="cal-complete" onClick={() => toggle(it, 'complete')}>Complete</Btn>)}
          </li>
        ))}
      </ul>
      <FormError error={error} />
    </section>
  );
}
