import { route, res } from '../core/http.js';
import { setMeta } from '../core/db.js';
import { ApiError, validation } from '../core/errors.js';
import { testClockEnabled, setOffsetLocal, nowIso } from '../core/clock.js';
import { isObj } from '../core/util.js';
import { kickScheduler } from './background.js';

function guard(): void {
  if (!testClockEnabled) throw new ApiError('NOT_FOUND', 'no such route');
}

route('PUT', '/api/__test/clock', (req) => {
  guard();
  const b = req.body;
  if (!isObj(b) || typeof b.now !== 'string' || Number.isNaN(Date.parse(b.now))) validation('now must be ISO-8601');
  const off = Date.parse(b.now) - Date.now();
  setMeta('clock_offset', String(off));
  setOffsetLocal(off);
  kickScheduler();
  return { now: nowIso() };
}, { auth: false, rateLimit: false, idempotency: false });

route('DELETE', '/api/__test/clock', () => {
  guard();
  setMeta('clock_offset', null);
  setOffsetLocal(0);
  kickScheduler();
  return res(204);
}, { auth: false, rateLimit: false, idempotency: false });

route('GET', '/api/health', () => ({ ok: true }), { auth: false, rateLimit: false, mode: 'none' });
