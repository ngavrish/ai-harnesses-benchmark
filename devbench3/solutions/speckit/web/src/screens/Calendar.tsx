import { useEffect, useState } from 'react';
import { request } from '../api';
import { todayIso } from '../calc';
import { UserError } from '../controller';
import { useController } from '../context';
import { parseIntStrict } from '../money';
import { useCanEdit } from '../ui';
import { Btn, Input, Select, enc, useHouseholdInfo } from './common';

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

function intOr(v: string, what: string, def: number | null): number | null {
  if (v.trim() === '') return def;
  const n = parseIntStrict(v);
  if (n === null) throw new UserError(`VALIDATION: ${what} must be a whole number`);
  return n;
}

export function parseReminders(v: string): number[] {
  if (!v.trim()) return [];
  return v.split(',').map((x) => {
    const n = parseIntStrict(x);
    if (n === null) throw new UserError('VALIDATION: reminders must be comma-separated minutes');
    return n;
  });
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function CalendarScreen() {
  const c = useController();
  const info = useHouseholdInfo();
  const canEdit = useCanEdit();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('meeting');
  const [start, setStart] = useState(`${todayIso()}T09:00`);
  const [tz, setTz] = useState(info?.timezone || 'UTC');
  const [duration, setDuration] = useState('60');
  const [freq, setFreq] = useState('none');
  const [interval, setInterval_] = useState('1');
  const [count, setCount] = useState('');
  const [reminders, setReminders] = useState('');
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(addDays(todayIso(), 30));
  const [items, setItems] = useState<CalItem[] | null>(null);
  const [tzTouched, setTzTouched] = useState(false);
  useEffect(() => {
    if (!tzTouched && info?.timezone) setTz(info.timezone);
  }, [info?.timezone]);

  const show = async () => {
    const r = await c.online((cfg) =>
      request<CalItem[]>(cfg, 'GET', c.H(`/calendar?from=${enc(`${from.trim()}T00:00:00.000Z`)}&to=${enc(`${to.trim()}T00:00:00.000Z`)}`)),
    );
    if (r) setItems(r);
  };

  const add = async () => {
    const r = await c.online((cfg) => {
      const body: Record<string, unknown> = {
        title: title.trim(),
        kind,
        start: start.trim(),
        timezone: tz.trim() || info?.timezone || 'UTC',
        durationMinutes: kind === 'deadline' ? 0 : intOr(duration, 'duration', 0),
        entityId: null,
        recurrence:
          freq === 'none'
            ? null
            : { freq, interval: intOr(interval, 'interval', 1), until: null, count: intOr(count, 'count', null) },
        reminders: parseReminders(reminders),
      };
      return request(cfg, 'POST', c.H('/events'), body);
    });
    if (r) {
      setTitle('');
      if (items) await show();
    }
  };

  const toggle = async (it: CalItem) => {
    const r = await c.online((cfg) =>
      request(cfg, 'POST', c.H(`/events/${it.id}/${it.done ? 'reopen' : 'complete'}`), { occurrence: it.occurrence }),
    );
    if (r) await show();
  };

  return (
    <div>
      <h2>Calendar</h2>
      {canEdit && (
        <div className="form">
          <Input testId="event-title" value={title} onChange={setTitle} placeholder="Title" />
          <Select testId="event-kind" value={kind} onChange={setKind} options={['deadline', 'meeting', 'task'].map((k) => ({ value: k, label: k }))} />
          <Input testId="event-start" value={start} onChange={setStart} placeholder="YYYY-MM-DDTHH:MM" />
          <Input testId="event-timezone" value={tz} onChange={(v) => {
              setTz(v);
              setTzTouched(true);
            }} placeholder="Time zone" />
          <Input testId="event-duration" value={duration} onChange={setDuration} placeholder="Duration, min" />
          <Select
            testId="event-freq"
            value={freq}
            onChange={setFreq}
            options={['none', 'weekly', 'monthly', 'yearly'].map((k) => ({ value: k, label: k }))}
          />
          <Input testId="event-interval" value={interval} onChange={setInterval_} placeholder="Interval" />
          <Input testId="event-count" value={count} onChange={setCount} placeholder="Count" />
          <Input testId="event-reminders" value={reminders} onChange={setReminders} placeholder="Reminders (min, comma-separated)" />
          <Btn testId="event-add" onClick={() => void add()}>
            Add event
          </Btn>
        </div>
      )}
      <div className="form">
        <Input testId="cal-from" value={from} onChange={setFrom} placeholder="From YYYY-MM-DD" />
        <Input testId="cal-to" value={to} onChange={setTo} placeholder="To YYYY-MM-DD" />
        <Btn testId="cal-show" onClick={() => void show()}>
          Show
        </Btn>
      </div>
      {items && (
        <ul className="list">
          {items.map((it) => (
            <li key={`${it.source}:${it.id}:${it.occurrence}`} data-testid="cal-item">
              <span className="title">{it.title}</span> <span className="kind">{it.kind}</span>{' '}
              <span data-testid="cal-local">
                {it.localStart} {it.timezone}
              </span>{' '}
              <span data-testid="cal-utc">{it.startUtc}</span> {it.done && <span className="done">done</span>}{' '}
              {it.source === 'event' &&
                canEdit &&
                (it.done ? (
                  <Btn testId="cal-reopen" onClick={() => void toggle(it)}>
                    Reopen
                  </Btn>
                ) : (
                  <Btn testId="cal-complete" onClick={() => void toggle(it)}>
                    Complete
                  </Btn>
                ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
