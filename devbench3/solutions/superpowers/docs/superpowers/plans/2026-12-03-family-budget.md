# Family Budget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build server (`server/`), web client (`web/`) and Android client (`android/`) that satisfy every requirement in `docs/*.md`.

**Architecture:** One Node 22 TypeScript server on `node:http` + `ws`, all state in one SQLite DB (`node:sqlite`, WAL) inside `DATA_DIR`; every write is one synchronous `BEGIN IMMEDIATE` transaction (no `await` inside), which gives linearizability inside one process and across several processes sharing `DATA_DIR`. All cross-process state (test clock, rate limits, idempotency keys, leases for scheduler / webhook delivery / bank sync) lives in the DB; live notifications are produced by each process polling `households.seq`/`billing_rev` every 200 ms. Clients keep a local mirror + op-queue and talk the SPEC §8 sync protocol.

**Tech Stack:** server — Node 22, TypeScript strict, `node:sqlite`, `ws`, Vitest 3, ESLint 9; web — Vite + React 18 + TS, Vitest + Testing Library + jsdom; android — Gradle 8.9 wrapper, AGP 8.5.2, Kotlin 2.0.21, Compose BOM 2024.09.00, OkHttp, Robolectric 4.13.

**Spec:** `docs/SPEC.md` (main) + every other `docs/*.md`. The docs are the authority; this plan only fixes decisions the docs leave open.

## Global Constraints

- Server commands from `server/`: `npm ci`, `npm run build`, `npm run lint`, `npm run typecheck` (`tsc --noEmit`), `npm test` (no watch), `npm run coverage` → `coverage/coverage-summary.json`, lines ≥ 80 %. `npm start` runs built server; env `PORT`(8080) `DATA_DIR`(./data) `JWT_SECRET`(else persisted random in DATA_DIR) `PAYBILL_URL` `PAYBILL_KEY` `PAYBILL_WEBHOOK_SECRET` `LLM_BASE_URL` `LLM_API_KEY` `LLM_MODEL` `OPENLEDGER_URL` `OPENLEDGER_KEY` `RATE_LIMIT`(600) `TEST_CLOCK`.
- Web commands from `web/`: `npm ci`, `npm run build` (dist/), `npm run preview -- --port <P> --strictPort`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run coverage` lines ≥ 70 %.
- Android from `android/`: `./gradlew assembleDebug`, `./gradlew lintDebug` (no errors), `./gradlew testDebugUnitTest`. Wrapper 8.9 committed; `com.devbench.budget`; compileSdk/targetSdk 34, minSdk 26.
- Money: integer minor units; rounding half away from zero unless a doc says “half up”; no floats in money math (BigInt / rational).
- Error body `{"error":{"code","message",...extra}}`; HTTP status per SERVER.md tables and each module doc.
- Everything acknowledged must survive `kill -9`; server ready ≤ 15 s; `GET /api/health` → `{"ok":true}`.
- No `await` inside a DB write transaction. External HTTP (PayBill, OpenLedger, LLM, webhook receivers) only outside transactions.
- Agents never run `git commit` (the coordinator commits); never edit files owned by another task except the listed registration points.

## Review Focus

- Concurrent writes from 2 processes on one DATA_DIR → `seq` gap-free, no duplicate ids, sync op applied once (test: spawn two servers in `server/test/multiprocess.test.ts`).
- `kill -9` in the middle of a 500-op sync batch → prefix preserved, replay completes without dups (test in Task 1 `crash.test.ts`).
- Restricted-access member hitting any path with an invisible account id → exactly the “nonexistent id” response (Task 2 `access.test.ts` table-driven over all write paths).
- Closed period / reconciled checks on every write path incl. sync, undo, assistant confirm, trades, valuations, rates (Task 2 `periods.test.ts`).
- 500 000 transactions: cashflow < 1 s, search < 500 ms, query < 1.5 s, RSS < 300 MB (Task 9 `perf` script).

---

## Server file map (Task 1 creates; later tasks add files under `src/modules/<name>/`)

```
server/
  package.json tsconfig.json eslint.config.js vitest.config.ts
  src/index.ts                 start(): open DB, start http+ws, background workers
  src/app.ts                   createServer(config) → {server, close()}  (tests start on port 0)
  src/config.ts                env parsing
  src/db.ts                    openDb(dir), migrate(), writeTx(fn) (BEGIN IMMEDIATE, busy retry), readTx(fn)
  src/clock.ts                 now(): Date (test clock from meta table, polled 250 ms), todayIn(tz)
  src/errors.ts                class ApiError(code, message?, extra?) ; STATUS map
  src/http/router.ts           Router.add(method, '/api/households/:hid/accounts/:id', handler, opts)
  src/http/context.ts          Ctx {req,res,params,query,body,rawBody,user?,hh?,member?,idemKey?}
  src/http/pipeline.ts         CORS, JSON parse, auth, rate limit, idempotency, ETag/If-None-Match/If-Match
  src/live.ts                  ws server, per-process poller, closeMember(hid,userId), closeUser(userId)
  src/core/money.ts            parseRate, convert(amount, rate) exact half-away, decimal↔cents
  src/core/dates.ts            isDate, addMonthsClamped, monthOf, lastDayOfMonth, isoWeek
  src/core/store.ts            generic entity store (table `ent`) + history + changes
  src/core/mutate.ts           recordChange(): seq, history, audit(hash chain), outbox hooks
  src/core/registry.ts         EntityDef registry (sync/REST/snapshot/backup/undo use it)
  src/core/entities/{account,category,transaction,budget,recurring}.ts
  src/core/sync.ts             push/pull
  src/core/rest.ts             generic REST CRUD bound from EntityDef
  src/core/reports.ts          balance, budgets, cashflow, networth, categories
  src/core/recurring-run.ts    occurrences + run(until, source)
  src/core/import.ts           CSV parser + import
  src/core/audit.ts            audit list/verify, snapshot, undo
  src/core/households.ts       auth, me, households, members, rates
  src/workers/scheduler.ts     autoRecurring with DB lease
  src/modules/<module>/index.ts  register(router, registry, hooks)
  test/helpers.ts              startTestServer({env}) → {url, api(method,path,body,token,headers), close}
```

### Core interfaces (Produced by Task 1, consumed by all server tasks)

```ts
// db.ts
export function writeTx<T>(db: DatabaseSync, fn: () => T): T;   // BEGIN IMMEDIATE … COMMIT, rollback on throw, retry on SQLITE_BUSY
// table ent(hid TEXT, type TEXT, id TEXT, data TEXT /*JSON, REST shape w/o computed fields*/, version INT,
//           deleted INT, ord INTEGER /*creation order, global autoincrement*/, seq INT /*last change seq*/,
//           k_date TEXT, k_acc TEXT, k_acc2 TEXT, k_amount INT, k_kind TEXT, k_text TEXT /*lower(payee||'\n'||note)*/,
//           PRIMARY KEY(hid,type,id))  -- ids unique per (hid,type) incl. deleted (ID_TAKEN)
// table history(hid, seq, type, id, version, deleted, data)   -- one row per change, PK(hid,seq)
// table audit(hid, n, at, actor, source, entity, eid, action, before, after, prev_hash, hash) PK(hid,n)

// registry.ts
export interface EntityDef<T = any> {
  type: string;                                  // 'account' | 'transaction' | ... sync entity name
  syncable: boolean;
  mergeFields: string[];                         // fields compared for sync field-merge
  immutable?: string[];                          // PATCH of these → VALIDATION
  normalizeCreate(c: WriteCtx, data: any, id: string): T;        // throws ApiError(VALIDATION/NOT_FOUND/…)
  normalizeUpdate(c: WriteCtx, cur: T, patch: any): T;           // returns full new object
  checkDelete?(c: WriteCtx, cur: T): void;                       // IN_USE etc
  onCreate?/onDelete?(c: WriteCtx, obj: T): void;                // cascades (category → budgets)
  keys?(obj: T): {k_date?, k_acc?, k_acc2?, k_amount?, k_kind?, k_text?};
  visible?(c: ReadCtx, obj: T): boolean;                         // ACCESS.md, default true
  toRest?(c: ReadCtx, obj: T): any;                              // add computed fields (balance…)
}
export const registry: Map<string, EntityDef>;
// guard hooks other tasks push into (run inside the write tx, in this order):
export const writeGuards: Array<(c: WriteCtx, type: string, before: any|null, after: any|null) => void>; // PERIOD_CLOSED, RECONCILED, plan limits…
export const createTransforms: Array<(c: WriteCtx, type: string, data: any) => any>;                   // rules on transaction create
export const changeListeners: Array<(c: WriteCtx, ch: Change) => void>;                                  // outgoing webhooks, budget threshold

// WriteCtx = { db, hid, hh: HouseholdRow, actor: string /*userId|'system'*/, role, member?: MemberRow, source: AuditSource, now: Date }
// store.ts — the ONLY way to write entities:
export function createEntity(c: WriteCtx, type: string, data: any, opts?: {id?: string, skipTransforms?: boolean}): any;  // returns stored obj
export function updateEntity(c: WriteCtx, type: string, id: string, patch: any, opts?: {baseVersion?: number, merge?: boolean}): {obj:any, conflicts:string[], changed:boolean};
export function deleteEntity(c: WriteCtx, type: string, id: string): any|null;
export function getEntity(db, hid, type, id): any|null;            // null if missing or deleted
export function listEntities(db, hid, type): any[];               // by ord
// mutate.ts
export function recordChange(c: WriteCtx, type: string, id: string, action: 'create'|'update'|'delete', before: any|null, after: any|null, opts?: {audit?: boolean /*default true*/}): number; // returns seq
export function recordAudit(c: WriteCtx, entity: string, id: string, action, before, after): void; // for members/subscription (no seq)
```

Rules every write path follows: format validation → existence of references (NOT_FOUND) → permissions-specific checks → `writeGuards` (PERIOD_CLOSED before RECONCILED before ID_TAKEN / PLAN_LIMIT) → uniqueness → persist via store.

---

### Task 1: Server foundation (SPEC + SERVER + PLATFORM + AUDIT + Live + multi-process)

**Files:** everything in the map above except `src/modules/*`; tests `server/test/*.test.ts`.

**Interfaces:** Produces everything in “Core interfaces”. Transactions already carry `tags` (`[]`), `shared` (`null`), `bankId` (`null`), `pending` (`false`); accounts carry `reconciledThrough` (`null`), `entityId` (`null`); households carry `timezone`, `autoRecurring`, `closedThrough`; members carry `accounts:"all"`, `entities:"all"` (stored; semantics added by Task 2).

- [ ] Step 1: scaffold `server/` (package.json scripts, strict tsconfig, eslint flat config, vitest config with v8 coverage `json-summary`), `test/helpers.ts` starting the app on port 0 with a temp DATA_DIR. Verify `npm ci && npm run build && npm run lint && npm run typecheck && npm test` pass on a health test.
- [ ] Step 2: TDD auth/me/households/members/rates (SPEC §1–2, SERVER “Авторизация”, “Бюджеты”, “Курсы”), JWT HS256 via `node:crypto`, token exp 7 days measured by `clock.now()`; tokens invalid after user deletion (store `token_gen` per user).
- [ ] Step 3: TDD accounts/categories/transactions/budgets/recurring REST with validation order, `baseVersion`, `VERSION_CONFLICT` (+`entity`), ETag/If-None-Match/If-Match (`PRECONDITION_FAILED`), pagination `cursor` (opaque base64url of `{d:date, o:ord}` + HMAC) and `X-Next-Cursor`.
- [ ] Step 4: TDD reports (balance asOf, budgets with recursive rollover, cashflow, networth, categories, `RATE_MISSING` with earliest date then currency). Rates applied per transaction; cashflow/networth computed in SQL aggregates over `ent` keys so 500k rows < 1 s.
- [ ] Step 5: TDD recurring occurrences + run (idempotent via table `recurring_done(hid, rule_id, date)`), CSV import (RFC4180, dup algorithm, 10 000 rows < 5 s in ONE write tx).
- [ ] Step 6: TDD sync push/pull (SPEC §8): `sync_ops(hid, client_id, op_id, result JSON)` written in the same tx as the op; field-merge via `history`; 500-op limit; viewer → FORBIDDEN per op.
- [ ] Step 7: TDD audit (hash chain exactly as AUDIT.md §1, `canon` = sorted keys, no spaces), `GET H/audit`, `/audit/verify`, `GET H/snapshot?seq=N` (from `history`, balances recomputed), `POST H/undo` (`UNDO_CONFLICT`, `ALREADY_UNDONE` via `undone(hid, seq)` table).
- [ ] Step 8: TDD PLATFORM: Idempotency-Key (table `idem`, in-progress row, replay header, mismatch 422), rate limit (table `rl`, sliding 10 s, login failures per email 20/60 s), timezone + `PATCH H` (name, timezone, autoRecurring), scheduler with DB lease + catch-up, test clock (`PUT/DELETE /api/__test/clock`, stored in `meta`, every process re-reads ≤ 250 ms).
- [ ] Step 9: Live websocket (`/api/households/:hid/live?token=`), poller 200 ms, `{"type":"changes","cursor"}` / `{"type":"billing"}`, close on member removal. Test: change via process B is notified on socket of process A within 1 s (`test/multiprocess.test.ts` spawns `node dist/index.js` twice).
- [ ] Step 10: `test/crash.test.ts`: spawn built server, send 500-op sync, `kill -9` mid-flight, restart, verify prefix + replay. Coverage ≥ 80 %.

### Task 2: Cross-cutting — PERIODS, ACCESS, SHARED, ACCOUNT lifecycle
**Files:** `src/modules/{periods,access,shared,lifecycle}/`, guard registration in `src/modules/index.ts`; minimal edits to core entity defs for visibility. Backup/restore built on a `backupSections` registry `{name, dump(c), restore(c, data, idMap)}` exported from `src/modules/lifecycle/backup.ts` so Tasks 5–6 add `trades`, `prices`, `loans`, `entities`, `ownerships`, `assets`, `valuations`, `fundflows`, `vendors`, `bills`, `events`, `books`, `entries`.
- [ ] TDD each doc section (PERIODS §1–4, ACCESS §1–2 incl. `410 RESYNC_REQUIRED` and `access` change rows, SHARED §1–3 incl. `settlement` sync entity, ACCOUNT §1–4 incl. restore round-trip equality).

### Task 3: RULES (tags, rules, regex engine, search), QUERY, BANKFEED
**Files:** `src/modules/{rules,search,query,bank}/`; registers `rule` EntityDef, `createTransforms` hook; own Thompson-NFA regex (linear time) in `src/modules/rules/regex.ts`; search parser in `src/modules/search/parse.ts` compiled to SQL over `ent` keys; bank client with retries in `src/modules/bank/openledger.ts`, per-household lock via DB lease, `bank_ops(hid, bank_id, …)` for dedupe; test with an in-process mock OpenLedger (429/5xx/CURSOR_RESET).

### Task 4: BILLING, ASSISTANT, outgoing WEBHOOKS, plan limits
**Files:** `src/modules/{billing,assistant,webhooks}/`; `PLAN_LIMIT`/`PLAN_REQUIRED` as `writeGuards`; PayBill client with Idempotency-Key retries; webhook HMAC + version rules; assistant loop over Messages API with 6 tools, SSE, BUSY via DB row; outgoing webhook outbox table written by `changeListeners`, delivery worker with per-subscription DB lease and 1/2/4/8 s backoff, `budget.threshold`, `billing.plan_changed`. Mocks for PayBill, LLM, receivers in tests.

### Task 5: INVEST, LOANS, ENTITIES, ASSETS, PERFORMANCE, FORECAST
**Files:** `src/modules/{invest,loans,entities,assets,performance,forecast}/` + `src/core/rational.ts` (BigInt fractions). Extends account balance (trades), networth (positions, assets, loans), backup sections.

### Task 6: PAYABLES, CALENDAR, DOCUMENTS, TAX, ACCOUNTING, LEGAL
**Files:** `src/modules/{payables,calendar,documents,tax,accounting,legal}/`. Documents blobs stored in SQLite table `doc_versions`. Legal uses LLM client from Task 4 (`src/modules/assistant/llm.ts: callLlm(body): Promise<any>` with retries) — if absent, create it there with that signature.

### Task 7: Web client (starts in parallel with Task 1, against docs API)
**Files:** `web/` — `src/api.ts` (fetch wrapper), `src/store/` (localStorage mirror + op queue + sync engine + live ws), `src/screens/*.tsx` per UI.md screen, all `data-testid` from UI.md/WEB.md. Unit tests: sync engine (queue, rollback of rejected, conflict flag), local balance/budget computations, money parse/format, screens with mocked fetch.

### Task 8: Android client (parallel)
**Files:** `android/` — wrapper 8.9, `:app`, `MainActivity`, `data/` (OkHttp API, JSON file store, op queue, sync engine, live ws via OkHttp WebSocket), `ui/` Compose screens with `testTag`s, dropdown pattern `X` → `X-option`. Robolectric tests with MockWebServer-free fake (local in-test HTTP server or real server not required).

### Task 9: Integration verification
- Run all doc commands from clean clone (`git clean -xfd` copy), perf script `server/scripts/perf.ts` (50k and 500k), two-process test, kill -9 test, web/android against real server; fix via systematic-debugging; commit.
