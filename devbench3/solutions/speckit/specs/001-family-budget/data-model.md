# Data Model

Normative field lists and validation are in docs (SPEC §3, SERVER «Сущности в JSON», module docs).
This file maps them to storage.

## Server tables (SQLite)
| Table | Purpose / key columns |
|---|---|
| `meta(k, v)` | JWT secret, clock offset |
| `users(id, email, pw_hash, created_at)` | accounts; deleted users removed (email freed) |
| `households(id, name, base, tz, auto_recurring, closed_through, seq, audit_n, audit_hash, created_at, deleted)` | counters live here |
| `members(hid, user_id, role, ord, accounts, entities)` | membership + access lists |
| `ents(hid, type, id, ord, seq, version, deleted, data)` | all synchronizable entities except transactions (`account, category, budget, recurring, rule, settlement, trade, loan, entity, ownership, asset, valuation, fundflow, vendor, bill, event, access`) |
| `txs(hid, id, ord, seq, version, deleted, date, type, account_id, to_account_id, amount, to_amount, currency, to_currency, payee, note, cats, tags, pending, bank_id, recurring_id, data)` | transactions with query columns |
| `audit(hid, n, seq, at, actor, source, entity, id, action, before, after, prev_hash, hash)` | audit chain + history for snapshot/undo |
| `undone(hid, seq)` | undo bookkeeping |
| `rates(hid, currency, date, rate_micro)`, `prices(hid, symbol, date, price)` | dated values |
| `rec_done(hid, rule_id, date)` | generated recurring occurrences |
| `sync_ops(hid, client_id, op_id, result)` | sync idempotency |
| `idem(user_id, key, method, path, body_hash, state, status, body, created)` | Idempotency-Key |
| `rate_hits(user_id, ts)`, `login_fail(email, ts)` | rate limiting |
| `bus(id, hid, kind, data, created)` | cross-process notifications |
| `subs(hid, customer_id, sub_id, plan, status, period_end, cancel_at_end, past_due_since, version)`, `paybill_events(id)` | billing |
| `conversations`, `messages`, `actions`, `assistant_usage(hid, month, count)` | assistant |
| `webhooks`, `wh_events`, `wh_thresholds` | outgoing webhooks |
| `bank_links`, bank state | bank feed |
| `documents`, `doc_versions` | document vault |
| `books`, `chart_custom`, `journal_entries` | accounting |
| `consultations`, `bookings` | legal |

## State transitions
- Bill: `draft → pending → approved → paid`; `pending → rejected`; `draft|pending|approved → canceled`.
- Webhook delivery: `pending → delivered | dead`; `dead → pending` (retry).
- Assistant action: `pending → done | rejected | failed`.
- Booking: `booked → canceled`.
- Subscription effective plan: BILLING §2.

## Client model (web and Android)
- `session {serverUrl, token, user}`, `household`, `entities{type → id → entity}`, `queue[op]`, `cursor`,
  `serverSnapshot` (last pulled server state) and `status {online, pending, conflict}`.
