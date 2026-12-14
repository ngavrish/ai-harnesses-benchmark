# Server architecture (for module authors)

- `src/core/db.ts` — `node:sqlite`. `writeTx(fn)` = `BEGIN IMMEDIATE` (nested calls join), `readTx`, `savepoint(fn)`
  (partial rollback inside a tx), `get/all/run/iterate(sql, ...params)` with cached statements,
  `registerSchema(sql)` (call at module top level for own tables; `CREATE TABLE IF NOT EXISTS`).
- Every mutating route handler (POST/PUT/PATCH/DELETE, default `mode: 'tx'`) runs **synchronously inside one
  write transaction**; GET handlers in a read transaction. Handlers that do network I/O use `{ mode: 'async' }`
  and call `writeTx`/`readTx` themselves around DB work (never await inside a transaction).
- `src/core/http.ts` — `route(method, pattern, handler, opts)`; handler returns a plain object (→ 200 JSON),
  `undefined` (→ 204 for DELETE, 200 otherwise), or `res(status, body, headers)` / `rawRes(status, buf, headers)`.
  Errors: `throw new ApiError(code, message, extra)` / `fail(code, msg, extra)` / `validation(msg)`
  (`src/core/errors.ts`, HTTP status table there — add new codes to `STATUS` if missing).
- `src/core/ctx.ts` — `Ctx` (household row `ctx.h` with `base`, `tz`, `closed_through`; `role`; `accounts`/`entities`
  access sets or null = all). `hctx(req)` in `modules/households.ts` loads it (404 for non-members).
  `requireWriter(ctx)` (viewer → 403), `requireOwner(ctx)`. `todayOf(ctx)` = household "today".
- `src/core/clock.ts` — `now()` (ms, honours TEST_CLOCK), `nowIso()`. Never use `Date.now()` for domain time.
- `src/core/money.ts` — `Rat` (BigInt rational: add/sub/mul/div/cmp/roundHalfAway/roundHalfUp/floor/toFixed),
  `convert(amount, rateMicro)`, `parseMoney`. `src/core/dates.ts` — date helpers, `localToUtc`, `dateInTz`, ISO week.
- **Synchronizable entities**: `defineEntity({...})` (`src/domain/registry.ts`) with `normalize` (format checks →
  VALIDATION, returns the stored object without id/version), `validate` (references → NOT_FOUND, uniqueness,
  PERIOD_CLOSED …), `checkDelete`, `visible`, `immutable`, `noUpdate`, `serverFields`. Then `crud(base, type, opts)`
  (`src/modules/crud.ts`) gives POST/GET list/GET one/PATCH/DELETE with baseVersion, If-Match, outputs.
  Generic ops in `src/domain/ops.ts`: `createEntity`, `updateEntity`, `deleteEntity`, `getVisible`, `outputOf`.
  These automatically handle `version`, change journal `seq` (`GET H/changes`, `POST H/sync`), audit, live
  notifications and webhooks. Server-managed field changes (e.g. bill status) → `commit(ctx, type, id, before, after)`
  from `src/store/store.ts` (after = full new object without version; returns stored object).
  Reads: `listLive(hid, type)` (creation order), `getLive(hid, type, id)`.
- Hooks for cross-module contributions: `modules/hooks.ts` (`networthExtras`, `backupParts`, `householdDeleters`,
  `events.emit`), `domain/registry.ts` `hooks.txGuard` (extra checks on transaction update/delete),
  `hooks.checkLimit(ctx, limitName, currentCount)`.
- Balances: `accountBalance(hid, account, asOf?)`, `balancesAsOf(hid, date)` in `domain/core.ts` (include trades
  through `tradeEffect`). Rates: `RateTable.load(hid, base).get(currency, date)` → micro-units or null; `Missing`.
- Tests: `test/helpers.ts` `startApi()` → in-process server on a temp DATA_DIR with `call/user/household` helpers.
  Each test file runs in its own process (vitest forks).
- **Data migrations** (live DATA_DIRs from previous versions): `registerMigration(name, fn)` in `src/core/db.ts`
  (call at module top level). Pending migrations run once in `openDb`, inside the schema write transaction, and are
  recorded in `meta` as `migration:<name>`; each must also be idempotent by itself and must not bump `version`,
  `seq`, the change journal or the audit chain (write rows in place). Example: `entity-residence` in
  `modules/entities.ts` (CHANGE.md §6).
- `modules/fo-dividends.ts` — dividends with withholding (CHANGE.md §3), fixed assets and depreciation (§4), backup
  parts `fixedAssets`/`dividends` (§5). Reuses books/entries helpers exported from `modules/accounting.ts`; the
  `entries` restore part leaves the old→new entry id map in `ctx.entryIdMap` for later parts.
- Multi-currency books (CHANGE2.md): `acc_chart.currency` marks foreign-currency sub-accounts; every stored entry
  line has `currency`/`currencyAmount` (`insertEntry` fills book currency / amount for system entries, so closing,
  dividends and depreciation need nothing special). `ratio(rates, X, Y, D)` / `tryRatio` in `modules/accounting.ts`
  give `k(X→Y, D)` as an exact `Rat` of budget rates. Consolidation translates by the current-rate method and
  reports translation differences and associates. Migration `acc-line-currency` adds the column and backfills lines.
- `modules/fo-fx.ts` — FX revaluation (CHANGE2.md §4): ru → 91.01/91.02; fr → 766/666 for 512, 476/477 with the
  6865/1515 provision and an extourne entry on 1 January.
- `modules/fo-leases.ts` — lessee leases (CHANGE3.md, ФСБУ 25/2018; `ru` books only, `fr` → `UNSUPPORTED`): contracts
  in `fo_leases` (JSON incl. modifications with internal `j`/`assetChange`), posted recognition (`n = 0`) and
  schedule rows in `fo_lease_posted`. PV in closed form over BigInt; the effective schedule is rebuilt from the
  contract and its modifications on every read; `rouCost` uses the current rate at `startDate`. Backup part `leases`
  (entry ids remapped through `ctx.entryIdMap`). No data migration: the new tables are simply created on start.
- CHANGE4.md (leases in sync and cluster): the contract JSON carries `version`; `postedThrough` is derived from
  `fo_lease_posted`. Every lease change (REST create, sync create, `modify`, a `leases/post` call that posted
  something for the contract, restore) goes through `recordLeaseChange`: `nextSeq` (live bus), a mirror row in
  `ents` (`type = 'lease'`, data = API JSON) read by `GET H/changes`, and an audit record. Entity def `lease` is
  registered with `syncable: false` (visibility, snapshot) so generic CRUD/backup ignore it; `POST H/sync` reaches
  it through `hooks.customSync` (`domain/registry.ts`). Not in `UNDOABLE`, no `onChange` listeners → no webhooks.
  Migration `lease-version` writes `version: 1` into old contract JSON in place (no seq/journal/audit).
