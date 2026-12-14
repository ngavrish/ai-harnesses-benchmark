import { type Db, metaGet, metaSet } from './db.js';

/**
 * Server clock. With TEST_CLOCK=1 the offset is stored in the `meta` table (key `clock_offset`, ms) so that
 * every process sharing DATA_DIR sees it; it is re-read at most every 200 ms.
 */
export class Clock {
  private offset = 0;
  private readAt = 0;
  constructor(
    private db: Db,
    private enabled: boolean,
  ) {
    this.refresh();
  }
  refresh(): void {
    if (!this.enabled) return;
    const v = metaGet(this.db, 'clock_offset');
    this.offset = v ? Number(v) : 0;
    this.readAt = Date.now();
  }
  now(): Date {
    if (this.enabled && Date.now() - this.readAt > 200) this.refresh();
    return new Date(Date.now() + this.offset);
  }
  set(iso: Date | null): void {
    if (iso === null) {
      metaSet(this.db, 'clock_offset', null);
      this.offset = 0;
    } else {
      this.offset = iso.getTime() - Date.now();
      metaSet(this.db, 'clock_offset', String(this.offset));
    }
    this.readAt = Date.now();
  }
}

/** YYYY-MM-DD in the given IANA zone for the instant d. */
export function todayIn(tz: string, d: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

export function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 100) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
