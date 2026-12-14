---
type: architecture
title: Family Budget / Family Office — architecture spine
status: final
sources: [docs/*.md]
---

# Architecture spine

Requirements source of truth: `docs/*.md` (SPEC.md is primary). This document fixes the technical
decisions every implementer must follow. Spec wins on any conflict.

## 1. Repository layout
| Folder | Stack | Notes |
|---|---|---|
| `server/` | Node 22, TypeScript strict, `node:http` + `ws`, `node:sqlite` (built-in, WAL), Vitest, ESLint | no native deps |
| `web/` | Vite + React + TypeScript strict, Vitest + Testing Library (jsdom), ESLint | localStorage persistence |
| `android/` | Gradle 8.9 wrapper, AGP 8.5.2, Kotlin 2.0.21, Compose BOM 2024.09.00, Robolectric 4.13 | SharedPreferences/files persistence, HttpURLConnection/OkHttp |

## 2. Server decisions
- **Storage**: single SQLite file `DATA_DIR/db.sqlite`, `journal_mode=WAL`, `synchronous=NORMAL` (durable across process
  crash / `kill -9`), `busy_timeout`. Every mutating request runs inside one `BEGIN IMMEDIATE` transaction
  (cross-process write serialization ⇒ linearizability per household, gap-free `seq`, atomic audit + webhooks events +
  idempotency record + change). Async work (PayBill, LLM, OpenLedger, outgoing webhooks) never holds a transaction across
  `await`: it does network I/O first/after and commits short transactions.
- **Generic entity store**: table `ent(hid,type,id,data JSON,version,seq,deleted,ord)` holds current state of every
  synchronizable entity; `hist(hid,seq,…,changed)` keeps every version (snapshot, sync field merge, undo);
  `audit(hid,n,…)` holds the SHA-256 hash chain. Transactions additionally maintain index tables `txi` (date, accounts,
  amounts, type, payee/note lower-case, tags, pending) and `tsplit` for reports/search at 500k rows.
- **Entity registry** (`src/entities/*.ts`): each entity type declares normalize/validate, reference checks, IN_USE checks,
  visibility (ACCESS.md), presentation (computed fields). Generic REST CRUD, sync push/pull, snapshot, undo, backup/restore,
  audit and live all work off the registry; new modules add an entity definition + their own routes.
- **Single write path**: `store.write(ctx, type, id, next|null)` assigns version/seq, writes ent+hist+audit, maintains
  indexes, emits outgoing-webhook events, budget threshold checks. No other code writes `ent`.
- **Multi-process**: no in-memory authority. Clock offset (TEST_CLOCK), rate-limit windows, idempotency keys, scheduler
  state, webhook delivery leases live in SQLite. Each process polls `households.seq` / billing revision every ~150 ms for
  its live sockets; scheduler and webhook workers take work inside `BEGIN IMMEDIATE` with leases ⇒ exactly-once.
- **Errors**: `ApiError(code, status, extra)`; body `{"error":{"code","message",...extra}}`.
- **Money**: integers (minor units); rates stored as 6-decimal strings, conversions with BigInt, half away from zero.
  Rational arithmetic (loans, entities, tax, performance) via a small BigInt `Frac` class.

## 3. Client decisions (web + Android, identical behaviour)
- Local state = last pulled server state + queue of ops (SPEC §8); UI shows state with queued ops applied optimistically.
- Sync = push queue (`POST H/sync`, stable `clientId` + `opId`), then pull `GET H/changes?since=cursor`; rejected ops are
  dropped and state is reset to server; merged/rejected ⇒ `sync-conflict` banner. `410 RESYNC_REQUIRED` ⇒ full resync.
- Auto sync every ≤10 s while queue non-empty; WebSocket live `?token=` ⇒ pull on `changes`, billing refresh on `billing`,
  reconnect ≥1 s.
- Online-only screens (reports, import, assistant, billing, Family Office 13–22) call REST directly; failure ⇒ `form-error`.
- All test ids from `docs/UI.md`.

## 4. Quality gates
`server`: `npm ci && npm run build && npm run lint && npm run typecheck && npm test && npm run coverage` (lines ≥ 80 %).
`web`: same + `npm run preview -- --port P --strictPort` (lines ≥ 70 %).
`android`: `./gradlew assembleDebug lintDebug testDebugUnitTest`.

## 5. Server extension guide (for feature modules)
Core files (owned by the orchestrator — change only via small, additive edits): `src/db.ts`, `src/http.ts`, `src/store.ts`,
`src/crud.ts`, `src/context.ts`, `src/hooks.ts`, `src/plan.ts`, `src/app.ts`, `src/modules.ts`, `src/entities/*`, `src/routes/{core,households,sync,rest,reports}.ts`, `src/reports.ts`.

- **New module** = new file(s) `src/modules/<name>.ts` exporting `register()` (routes + hooks) and optional `start()/stop()`
  (background workers); add one entry to `src/modules.ts`. Schema: call `registerSchema('CREATE TABLE IF NOT EXISTS ...')`
  at import time (module top level). Never keep authoritative state in memory (several processes share DATA_DIR).
- **Routes**: `route(method, '/api/households/:hid/...', handler, opts)` from `src/http.ts`. Household routes get `r.ctx`
  (member context; 404 for non-members). Synchronous handlers of POST/PUT/PATCH/DELETE run inside one `BEGIN IMMEDIATE`
  transaction together with Idempotency-Key bookkeeping — keep them synchronous. Handlers that call external HTTP
  (PayBill/LLM/OpenLedger) must be registered with `{ async: true }` and open short transactions themselves with
  `db().immediate(() => ...)` (never across `await`). Return `ok(body, status?, headers?)` / `noContent()`; throw `ApiError`
  (`fail(code, msg, extra)`, codes/HTTP statuses in `src/lib/errors.ts` — add new codes there).
- **Synchronizable entity** (changes, sync, live, audit, snapshot): `defineEntity({...})` in `src/store.ts` style
  (see `src/entities/account.ts`). Hooks: `normalize` (format, VALIDATION), `refs` (NOT_FOUND), `guard`
  (PERIOD_CLOSED/RECONCILED), `conflicts` (DUPLICATE_NAME, PLAN_LIMIT), `canDelete` (IN_USE), `present` (computed fields),
  `visible`/`writable` (ACCESS.md), `index` (own index tables), `afterWrite` (cascades), `sort`, `noUpdate`, `immutable`,
  `serverFields`, `remapIds` (backup restore). Generic REST: `restEntity(type, plural)` from `src/routes/rest.ts`.
  Generic CRUD: `createEnt/updateEnt/deleteEnt/getVisible/listVisible` in `src/crud.ts`. ALL entity writes go through
  `writeEnt` (seq, version, hist, audit, webhooks hooks). `ctx.source` selects the audit `source`.
- **Cross-module extension points** (`src/hooks.ts`): `addInUse(type, fn)` (block deletes), `addGuard(type, fn)` (extra
  write guards e.g. paid bills), `addBalanceContribution` (trades change account balance), `addAccountValue`
  (holdings market value in networth/performance), `addNetworthContribution` (assets − loans), `setRulesEngine`,
  `setEventSink`/`emitEvent` (non-entity webhook events), `onWrite(hook)` in `src/store.ts` (every entity write).
- **Plan limits**: `checkLimit(ctx, name, count)`, `requirePlan(ctx, ['family'])`, `effectivePlan(hid)` in `src/plan.ts`.
  Subscription state lives in `kv(hid,'subscription')`; bump `households.billing_rev` to push `{"type":"billing"}` live.
- **Time**: always `now()/nowIso()` from `src/clock.ts` and `today(ctx)` (household timezone). Never `Date.now()`.
- **Tests**: Vitest files `test/<module>.test.ts` using `test/helpers.ts` (`startTestServer()`, `api()` client). Each test
  file starts its own server on a random port with a temp DATA_DIR.
