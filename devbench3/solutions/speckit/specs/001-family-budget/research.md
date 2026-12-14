# Research: Family Budget

## Storage engine
- **Decision**: `node:sqlite` (built into Node 22), WAL, `synchronous=NORMAL`, `busy_timeout=15000`.
- **Rationale**: no native build step for `npm ci`; WAL survives process `kill -9` (data is in OS page cache
  after commit); file locks give cross-process serialization; synchronous API lets a whole request run
  atomically without interleaving.
- **Alternatives**: better-sqlite3 (native build risk), JSON files (no multi-process safety).

## Linearizability across processes
- **Decision**: every mutating handler = one `BEGIN IMMEDIATE` transaction; household counters (`seq`,
  audit `n`, audit hash) stored in the `households` row and read/updated inside the transaction.
- **Alternatives**: per-household in-memory mutex (breaks with 2 processes).

## Live notifications with several processes
- **Decision**: insert `bus(hid, kind, data)` rows in the mutating transaction; each process polls
  `SELECT … WHERE id > last` every 100 ms and pushes `{"type":"changes","cursor":N}` / `{"type":"billing"}`
  to its sockets; kicks (member removed, user deleted) close sockets. Old bus rows are pruned.

## Idempotency-Key
- **Decision**: synchronous handlers store the response in the same transaction as the change; a parallel
  duplicate waits for the lock then replays. Async handlers write an `in_progress` row first (with
  heartbeat timestamp; stale rows older than 120 s are treated as absent) → `IDEMPOTENCY_IN_PROGRESS`.
  Body equality = canonical JSON (sorted keys) hash. 5xx results are not stored.

## Rate limiting
- **Decision**: table `rate_hits(user, ts)`; sliding 10 s window counted in SQL; failed logins table per
  email for 60 s window. Works across processes.

## Test clock
- **Decision**: `meta.clock_offset_ms` (+ set flag); every process re-reads on each request and every
  250 ms in background. `now() = Date.now() + offset`.

## Outgoing webhooks
- **Decision**: outbox table `wh_events` created in the mutating transaction (one row per subscription);
  delivery loop claims the head event of each subscription with a lease (`lease_until`) in a short
  transaction, sends, records the outcome. Lease > request timeout guarantees a single sender; ordering per
  subscription by event id; retries 1, 2, 4, 8 s.

## Regex engine (RULES §3)
- **Decision**: own parser → Thompson NFA, simulated with state sets (linear time), case-insensitive.

## Exact arithmetic
- **Decision**: `Rat` with BigInt; decimal strings parsed to Rat; loan schedules, ownership, taxes,
  shares and conversions use it. IRR uses double bisection as documented.

## Time zones
- **Decision**: `Intl.DateTimeFormat` with `timeZone` for "today" and for local→UTC conversion (iterative
  offset resolution handling DST gaps forward and overlaps → earlier instant).

## Clients
- **Web**: React + Vite, state in a single store persisted to localStorage, `fetch` with network-error
  detection → `offline`. WebSocket live with 1 s reconnect.
- **Android**: Compose single-activity, `AppState` persisted as JSON in `filesDir`, OkHttp for HTTP and
  WebSocket on IO dispatcher, dropdowns implemented with clickable nodes tagged `X` / `X-option`.
