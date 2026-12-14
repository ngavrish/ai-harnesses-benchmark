---
title: 'Epic A (A1+A2): complete Android client in android/'
type: feature
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: '690a9204190bc382857bf4860a7d8e258741ba6b'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: true
context:
  - '{project-root}/docs/ANDROID.md'
  - '{project-root}/docs/UI.md'
  - '{project-root}/docs/SPEC.md'
  - '{project-root}/docs/SERVER.md'
  - '{project-root}/_bmad-output/architecture-family-budget/architecture-family-budget.md'
warnings: [multiple-goals, oversized]
deferred:
  - summary: >-
      Each local mutation rebuilds the whole local view twice on the main thread and lists render all rows in a non-lazy Column.
    evidence: |-
      AppState.mutate calls LocalView.build twice on Main (deep JSON copies + sort); TransactionsScreen uses a verticalScroll Column. Fine for acceptance-size data; would stall with tens of thousands of transactions.
    location: >-
      android/app/src/main/java/com/devbench/budget/AppState.kt:315
    severity: medium
---

<intent-contract>

## Intent

**Problem:** `android/` does not exist. Epic A requires a Jetpack Compose Android client implementing UI.md screens 1–12 (offline op queue, sync, live, billing, assistant, paywall) (A1) and Family Office screens 13–22 (A2), with every UI.md id as `Modifier.testTag`, passing `./gradlew assembleDebug lintDebug testDebugUnitTest` from a clean clone.

**Approach:** One Gradle module `:app` (exact stack of ANDROID.md), a small pure-Kotlin core (money format/parse, op queue + local view computation, sync engine, JSON API client over OkHttp, WebSocket live) persisted in SharedPreferences/filesDir, and Compose screens driven by a single app-state holder. Online-only screens call REST directly. Robolectric unit + Compose UI tests against an in-process fake HTTP server (OkHttp MockWebServer).

## Boundaries & Constraints

**Always:**
- Stack exactly per docs/ANDROID.md: Gradle wrapper 8.9 (commit `gradlew`, `gradlew.bat`, `gradle/wrapper/gradle-wrapper.jar` + `.properties`), AGP 8.5.2, Kotlin 2.0.21 + `org.jetbrains.kotlin.plugin.compose`, Compose BOM 2024.09.00 + Material3, namespace/applicationId `com.devbench.budget`, compile/targetSdk 34, minSdk 26, single `com.devbench.budget.MainActivity : ComponentActivity`, `INTERNET` permission, `android:usesCleartextTraffic="true"`; test deps exactly as ANDROID.md (+ `unitTests.isIncludeAndroidResources = true`); extra test deps allowed (MockWebServer, kotlinx-coroutines-test).
- Every id in docs/UI.md is a `Modifier.testTag` on the right node: text-field tags on the `TextField` itself; selections are dropdowns (`X` click → option nodes tagged `X-option` with the option text; click selects); `budget-rollover` is a Switch/Checkbox.
- Network and timers off the main thread (Dispatchers.IO / Default; never `delay` on Main); UI state updates must be observable by compose `waitUntil` under Robolectric; no infinite animations (no indeterminate progress indicators).
- Persist session, server URL, selected household, local data, cursor, clientId and op queue in standard app storage (SharedPreferences / filesDir) so they survive restarts and are wiped by clearing app data.
- Amounts displayed per SPEC §2 (`-1234.50`); amount input decimal with ≤2 fraction digits.
- Only files under `android/` (plus this plan file) are created/changed.

**Never:**
- No changes to `server/`, `web/`, `docs/`, root files. No `local.properties`, `build/`, `.gradle/` committed. No git commit/push.
- No Room/kapt/KSP, no Hilt, no navigation library (keep build fast and simple); no Robolectric tests that need an emulator.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Money format | 123450, -5, 0 | `1234.50`, `-0.05`, `0.00` | — |
| Money parse | `12`, `12.5`, `12.50`, `-3` (opening only), `1.234`, `abc` | 1200, 1250, 1250, -300; last two invalid | invalid → `form-error` VALIDATION, nothing queued |
| Offline create | server unreachable, add account | row visible with balance, `sync-pending` +1, `sync-status` offline after attempt | — |
| Sync applied | queue of N ops, server OK | POST H/sync with stable clientId + unique opIds, then GET changes?since=cursor; pending `0`, status `online` | — |
| Sync rejected/merged | server returns rejected/merged | op dropped, local effect rolled back to server state, `sync-conflict` non-empty; dismiss hides it | rejected PLAN_LIMIT → `paywall` mentioning limit (e.g. `accounts`) |
| Resync | GET changes → 410 RESYNC_REQUIRED | local server-state cleared, pull from since=0 | — |
| Repeated edits offline | update same entity twice before sync | coalesced into one pending op (no spurious merge conflict) | — |
| Live | WS message `{"type":"changes"}` | pull without user action | WS failure → reconnect ≥1 s apart |
| Viewer | role viewer | mutation forms hidden/disabled; nothing enters queue | — |
| Online-only screen offline | reports/FO screen, server down | `form-error` non-empty | server error → `form-error` containing error code |

</intent-contract>

## Code Map

Greenfield: no existing Android code. Relevant read-only inputs:
- `docs/UI.md` -- the complete tag list and per-screen behaviour (screens 1–22, live, general rules). Source of truth for tags.
- `docs/ANDROID.md` -- stack, commands, test-harness conventions (dropdown `X-option`, scrollTo, data clearing).
- `docs/SPEC.md` §2 money, §3 entities, §5 computations (balance, tx order, budgets with rollover), §8 sync protocol.
- `docs/SERVER.md` -- endpoints/JSON shapes (auth, me, households, accounts, categories, transactions, budgets, rates, import, reports, changes, sync, live WS).
- `docs/BILLING.md` §5, `docs/ASSISTANT.md` §2, `docs/ACCESS.md` (410 RESYNC_REQUIRED), `docs/PLATFORM.md` §5 (household `timezone`).
- `docs/ENTITIES.md`, `ASSETS.md`, `PERFORMANCE.md`, `PAYABLES.md`, `FORECAST.md`, `TAX.md`, `ACCOUNTING.md`, `DOCUMENTS.md`, `CALENDAR.md`, `LEGAL.md` -- REST APIs for screens 13–22.
- Root `.gitignore` already ignores `build/`, `.gradle/`, `.kotlin/`, `local.properties`.
- Environment: JDK 17, `ANDROID_HOME=~/android-sdk` (platform 34, build-tools 34.0.0); installed `gradle` can generate the wrapper (`gradle wrapper --gradle-version 8.9`); `~/.gradle` cache partly warm (okhttp 4.12.0 present). `server/` is being written concurrently — do not depend on it for tests.

## Tasks & Acceptance

**Execution:**
- [x] `android/settings.gradle.kts`, `android/build.gradle.kts`, `android/gradle.properties`, `android/gradle/wrapper/*`, `android/gradlew`, `android/gradlew.bat` -- Gradle 8.9 wrapper project with plugin versions pinned (AGP 8.5.2, Kotlin 2.0.21, compose plugin), `android.useAndroidX=true` -- mandated stack.
- [x] `android/app/build.gradle.kts`, `android/app/src/main/AndroidManifest.xml`, `android/app/proguard-rules.pro` (if referenced), `android/app/lint.xml` (only if needed to silence non-error noise) -- module config, deps (Compose BOM, material3, activity-compose, lifecycle, coroutines, okhttp 4.12.0), test deps per ANDROID.md + mockwebserver -- buildable/lintable app.
- [x] `android/app/src/main/java/com/devbench/budget/core/Money.kt` -- format/parse minor units per SPEC §2 and UI.md input rules -- shared by all screens.
- [x] `android/app/src/main/java/com/devbench/budget/core/Api.kt` -- OkHttp JSON client (base URL, bearer token, `ApiException(code, status, body)` from `{"error":{...}}`, network failure → code `NETWORK`), SSE line reader for assistant -- single network path.
- [x] `android/app/src/main/java/com/devbench/budget/core/Store.kt` (+ helpers as needed) -- persisted session, per-household server state (entity maps, cursor, rates, creation order), op queue with coalescing, clientId -- offline core.
- [x] `android/app/src/main/java/com/devbench/budget/core/LocalView.kt` -- apply queue to server state; balances, transaction ordering and filtering, budget spent/carryIn/remaining with rates -- offline computations (SPEC §5).
- [x] `android/app/src/main/java/com/devbench/budget/core/SyncEngine.kt` -- push/pull/resync, conflict + paywall reporting, auto-sync loop, live WebSocket with reconnect -- SPEC §8 + live.
- [x] `android/app/src/main/java/com/devbench/budget/AppState.kt` -- observable app state (screen, session, household, view, sync panel, form-error, paywall) and actions -- glue for UI.
- [x] `android/app/src/main/java/com/devbench/budget/MainActivity.kt` + `ui/*.kt` -- Compose screens 1–12 (login, households, household shell with nav + sync panel, accounts, categories, transactions, budgets, reports, import, assistant, billing, paywall) and reusable `Dropdown`, `Field`, `CheckRow` components -- story A1.
- [x] `android/app/src/main/java/com/devbench/budget/ui/fo/*.kt` -- screens 13–22 (entities, assets, performance, payables, forecast, tax, accounting, documents, calendar, legal) -- story A2.
- [x] `android/app/src/test/java/com/devbench/budget/*Test.kt` -- JVM/Robolectric tests: Money, LocalView (balances, ordering, budgets+rollover), queue coalescing, SyncEngine against MockWebServer (applied, rejected→rollback+conflict, PLAN_LIMIT→paywall, 410→resync), Compose UI tests with `createAndroidComposeRule<MainActivity>()` (login→household→add account offline/online, dropdown option selection, a FO screen error → form-error) -- every matrix row covered.

**Acceptance Criteria:**
- Given a clean clone with `ANDROID_HOME` set, when running `./gradlew assembleDebug`, `./gradlew lintDebug`, `./gradlew testDebugUnitTest` in `android/`, then all three succeed (lint with zero errors) and all tests pass.
- Given the app launched with no session, when the user fills `server-url`, `auth-email`, `auth-password` and clicks `auth-register` or `auth-login`, then the households list shows `household-row`s and `auth-logout`; `server-url` is prefilled on the next launch.
- Given an opened household, when the user navigates with every `nav-*` tag of UI.md, then each screen renders its UI.md tags, and the sync panel (`sync-status`, `sync-pending`, `sync-now`) stays visible.
- Given the server is down, when the user creates/edits/deletes accounts, categories, transactions and budgets, then lists, `account-balance`, `budget-spent`/`budget-remaining`/`budget-status` update immediately, `sync-pending` counts the ops, and after app restart they are still there; when the server comes back the queue drains within 10 s without pressing `sync-now`.
- Given another member changes data, when the live socket delivers `changes`, then the screen shows it within 5 s without `sync-now`.
- Given billing screen as owner, when `billing-upgrade-plus` is clicked, then an `Intent.ACTION_VIEW` with the server-returned `url` is started; `billing-plan`, `billing-status`, `billing-usage` (`accounts N/M`, `assistant N/M`, `∞` for null) display server values.
- Given assistant on a paid plan, when a message is sent, then `assistant-pending` shows until the reply, replies appear as `assistant-message` with `assistant-tool` and `assistant-action` (`assistant-confirm`/`assistant-reject` → `done`/`rejected`/`failed`); on free plan `form-error` + `paywall` mentioning `assistant`.
- Given any Family Office screen 13–22, when a server call fails, then `form-error` shows text containing the server error code (or a network error message offline); successful operations clear it.

## Implementation Notes

- Verified from a clean build dir: `./gradlew assembleDebug`, `lintDebug` (0 errors, 4 warnings: DataExtractionRules, MissingApplicationIcon, 2× ModifierParameter), `testDebugUnitTest` (21 tests: Money, Core/LocalView/queue/persistence, SyncEngine vs MockWebServer fake server, Compose UI incl. live WS, viewer, assistant SSE, billing intent, FO form-error).
- Bills: `bill-add` falls back to the first expense category when the vendor has no default category (the screen has no category field).
- Extra tags beyond UI.md: `category-delete`, `tx-cancel-edit`, `tax-year`, `doc-folder-open`, `doc-browse`.

## Plan Change Log

## Review Triage Log

### 2026-12-03 — Review pass
- verdicts: 6 findings — high 0, medium 3, low 2, false 0, maybe-false 0 (+1 rejected low)
- findings:
  - `[medium]` `[patch]` Update queued behind an in-flight op (or two updates left after a failed push) carried a stale baseVersion → server field-merge, lost edit + spurious conflict — fixed: unresolved baseVersion resolved at push (`Queue.resolveBaseVersions`), `Queue.compact` after failed sync; tests `updateBehindInFlightOpResolvesBaseAtPush`, `compactAfterFailedPushMergesUpdates`.
  - `[medium]` `[patch]` Live WS listener lacked `onClosing`, so server-initiated close reconnected only after ping failure (20–40 s) — fixed: `onClosing` answers close and reconnects once (AtomicBoolean guard, 1 s delay); test `liveReconnectsAfterServerCloseAndStillPulls`.
  - `[low]` `[reject]` Non-network sync errors (401/404) show `online` with no prompt to re-login — sync-status is defined as result of contacting the server (it was reachable); tokens last ≥24 h, rare in practice, fix would add a new logout/error flow.
  - `[low]` `[patch]` SAF-picked documents uploaded with URI segment name and octet-stream mime — fixed: DISPLAY_NAME query + contentResolver.getType.
  - `[medium]` `[defer]` Whole local view rebuilt twice on Main per mutation; non-lazy lists — acceptable at acceptance data sizes; recorded in `deferred`.
  - `[medium]` `[patch]` Misleading "edit twice" test comment and missing tests for matrix rows "Repeated edits offline" and "WS reconnect" — fixed by the tests above and corrected comment.

## Design Notes

**State & threading.** One `AppState` (created in `MainActivity`, or an app-level singleton keyed by `Context.applicationContext`) exposes Compose `mutableStateOf`/`StateFlow` values. All network work runs in a `CoroutineScope(SupervisorJob() + Dispatchers.IO)`; results are applied to UI state via `withContext(Dispatchers.Main)` (posts to the main looper, which compose `waitUntil` idles under Robolectric). Periodic work (auto-sync tick every ~3 s while queue non-empty, WS reconnect backoff ≥1 s) uses `delay` on Dispatchers.Default/IO only. Avoid singletons surviving across Robolectric tests with stale state: re-create state on activity creation from storage.

**Persistence.** SharedPreferences `budget` (serverUrl, token, email, householdId) and one JSON file per household in `filesDir` (or prefs key) holding: `clientId` (UUID, generated once per install+household or per install), `cursor`, `server` maps `{account,category,transaction,budget: {id: json}}`, `order` (id→creation counter), `rates`, `queue` (ops), `nextOpSeq`, `household` meta (`baseCurrency`, `role`, `timezone`). Use `org.json` (Robolectric provides real implementation; run tests needing it with `@RunWith(AndroidJUnit4::class)`). Write after every mutation (small data; synchronous write acceptable).

**Op queue.** Op = `{opId, entity, action, id, baseVersion, data}`. Mutations: create → new UUID id, op create with full data (budget id `"<month>:<categoryId>"`, data `{month,categoryId,limit,rollover}`; budget "save" is create when the id is absent from the view, else update). Coalesce when the entity's latest pending op is not in flight: pending create + update → merge fields into create data; pending update + update → merge patch (keep baseVersion); pending create + delete → drop all its pending ops; update + delete → replace with delete. `baseVersion` = current server-state version (1 for an entity only created locally). Local validation before enqueueing (required fields, amount parse, account delete referenced by a transaction → `IN_USE`, viewer → `FORBIDDEN`); failures show `form-error` and enqueue nothing.

**Sync.** Mutex-serialized. Mark ops in flight; `POST H/sync {clientId, ops (≤500)}`; per result: applied/merged → store `entity` into server state (or delete if null for delete); rejected → drop op (local effect disappears since view = server + remaining queue); merged/rejected → conflict text e.g. `Conflict: transaction <id> rejected VALIDATION` / `merged fields name`; rejected `PLAN_LIMIT`/`PLAN_REQUIRED` → paywall text naming the limit (from entity type: account→`accounts`; else `code`). Remove all sent ops from queue. Then `GET H/changes?since=cursor` → upsert/delete into server maps (only synchronizable types the client knows; ignore others), assign creation order for unseen ids, set cursor; 410 → clear server maps, cursor 0, pull again. Also refresh `GET H/rates` (best effort) for budget computation. Network failure → `sync-status` `offline`, queue kept, in-flight flags cleared. Any successful HTTP → `online`. Trigger sync: on household open, after each local mutation, on `sync-now`, on live `changes`, on auto-sync tick while queue non-empty.

**Local view.** View maps = server maps with queued ops applied in order (create→put data+id+version 1, update→merge, delete→remove). Balance = openingBalance + income − expense − outgoing transfer amount + incoming toAmount over all transactions (all dates). Transactions: date desc, then later creation first (creation order map). Budgets of month M: spent = Σ expense splits of category in M converted to base currency by rate with greatest date ≤ tx date (`round half away from zero`, exact via BigDecimal); carryIn recursion over previous month when its budget has rollover; missing rate → use last server-reported value for that budget if available (from `GET H/budgets?month=` fetched on budgets screen when online) else treat as 0. Sorted by category name case-insensitive then id.

**Live.** OkHttp WebSocket `ws(s)://<host>/api/households/<hid>/live?token=<token>` (scheme from server-url) while a household is open. `changes` → sync (pull); `billing` → refresh billing if loaded. onFailure/onClosed → reconnect after ≥1 s (background). Close socket on leaving household/logout.

**UI layout.** `Scaffold`-less Column: household screens = fixed header (sync panel row + `FlowRow` of compact nav buttons, form-error, paywall, sync-conflict) + `Modifier.weight(1f).verticalScroll(...)` content Column (no LazyColumn, so `performScrollTo` works for every row). Dropdown component: a clickable `OutlinedButton`/Box tagged `X` showing selection; when expanded, render options **inline** below it (Column of `Text` with `Modifier.testTag("X-option").clickable{}`) — avoids popup windows; one open at a time per instance. For `tx-split-category` each row has its own dropdown with tag `tx-split-category` and options `tx-split-category-option`. Text fields: `OutlinedTextField(modifier = Modifier.testTag(id))`, singleLine except `import-csv`. Option texts: account/category/entity/vendor/lawyer names; enums raw values (`income`, `expense`, `llc`, `call`, `weekly`, `auto`, `ru`, `fr`, `AC`…). `assistant-pending` is a static `Text("…")`. `form-error` and `paywall` exist only when non-empty. Roles: viewer → hide add/edit/delete controls.

**Screens 1–12 specifics.** `account-currency` defaults to household base currency; `tx-date` defaults to today (`LocalDate.now()`), `budget-month` to current month; `tx-row` contains formatted amount, payee, note, `tx-edit`, `tx-delete`; `tx-edit` loads the row into the form and `tx-save` updates; single split with empty amount = `tx-amount`. Reports: `GET H/reports/cashflow` → `cashflow-row` (month, `cashflow-income`, `cashflow-expense`, `cashflow-net`). Import: `POST H/accounts/:id/import` → `import-result` `imported N, duplicates M, errors K`, then sync. Assistant: conversations list (`assistant-conversation`, `assistant-new`), messages via SSE (`Accept: text/event-stream`; handle `tool`, `delta`, `done`, `error`; if response is JSON, use `message`), then reload conversation; `assistant-action` block shows buttons while `pending`, else status text. Billing: `GET H/billing` (with `refresh=true` on screen open/resume); upgrade → `POST H/billing/checkout {plan, successUrl, cancelUrl}` (use `<serverUrl>/?billing=success` / `?billing=cancel`) → `startActivity(Intent(ACTION_VIEW, Uri.parse(url)))` from the activity context (catch ActivityNotFoundException); `billing-cancel` → `POST H/billing/cancel {atPeriodEnd:true}`. Upgrade/cancel only for owner.

**Screens 13–22 specifics.** Online only; every call failure → `form-error` = `"<CODE>: <message>"`. Dropdowns: `entity-type`, `own-owner`, `own-owned`, `asset-kind`, `fundflow-type`, `perf-account`, `fc-account`, `bill-vendor`, `bill-account`, `tax-ir-situation`, `acc-entity`, `acc-framework`, `je-journal`, `cons-parent`, `doc-entity` (with `none`), `event-kind`, `event-freq`, `legal-jurisdiction`, `lawyer-select`. Checkboxes: `tax-ndfl-resident` (default checked), `tax-ifi-asset-main`, `bill-filter-overdue`. Text fields for everything else (dates as `YYYY-MM-DD`, money via Money.parse, percents/strings raw). Selecting an `entity-row` / `asset-row` makes it "selected" (shows `entity-networth` = formatted `total`; valuation/fundflow forms + `fund-metrics` text `DPI <dpi> TVPI <tvpi> IRR <irr>` using server strings, `null` → `—`). `structure-percent` = effective percent string from networth holdings of the selected entity or owners; prefer: structure rows from `GET H/structure`, `structure-percent` = effectivePercent from `GET H/entities/{selected or first}/networth` holdings (fallback owners' percent sum). Payables: buttons per status (`draft`: submit, cancel; `pending`: approve, reject + `bill-reject-reason`, cancel; `approved`: pay + `bill-pay-date`, cancel); policy rows added with `policy-add-rule`. Tax: NDFL inputs in rubles decimal → kopecks; IR/IFI inputs integer euros; `tax-result` = NDFL `total` formatted via Money, IR `net`, IFI `tax` as raw integers; `tax-basis` one `Text` per basis line. Accounting: `je-line-account` text code; `tb-row` text `code name openingDebit … closingCredit` (Money format); `is-result` `revenue X expenses Y result Z`; `fec-download` saves the text into `filesDir`/shows success; consolidation rows `cons-account-row` (`code balance`), `cons-minority` (`totalMinority`). Documents: `doc-file` is a text field taking a file path (plus an untagged SAF "Browse" button whose result fills it via content URI); upload `content` base64 (NO_WRAP), mime from extension (default `application/octet-stream`); `doc-new-version` reuses `doc-file`; `doc-download` fetches content and writes to filesDir. Calendar: `event-timezone` default household timezone (from `/api/me` / `GET H`, default `UTC`); `cal-from`/`cal-to` dates → `<date>T00:00:00.000Z`; `cal-item` contains `cal-local` (`<localStart> <timezone>`), `cal-utc` (`startUtc`), and `cal-complete`/`cal-reopen` (by `done`) only for `source == "event"`; bill items show title `Bill <n>`. Legal: `lawyer-slot` text = lawyer-local `HH:MM` (convert ISO UTC with lawyer timezone via `java.time`), clicking a slot selects it for `booking-create`; `booking-row` with `booking-local`, `booking-price` (Money), `booking-status`, `booking-cancel`, `booking-fee` after cancel.

## Verification

**Commands:**
- `cd android && ./gradlew assembleDebug` -- expected: BUILD SUCCESSFUL
- `cd android && ./gradlew lintDebug` -- expected: BUILD SUCCESSFUL, 0 errors
- `cd android && ./gradlew testDebugUnitTest` -- expected: BUILD SUCCESSFUL, all tests pass (Money, LocalView, queue, SyncEngine/MockWebServer, Compose UI tests)
- `git status --porcelain` -- expected: changes only under `android/` and `_bmad-output/`; no `local.properties`, `build/`, `.gradle/` tracked candidates outside ignore rules

## Auto Run Result

Status: built

- Summary: complete Jetpack Compose Android client in `android/` (single `:app`, Gradle 8.9 wrapper, AGP 8.5.2, Kotlin 2.0.21, Compose BOM 2024.09.00) — UI.md screens 1–12 with persisted offline op queue, sync (push/pull, rollback, conflict, paywall, 410 resync), auto-sync, live WebSocket; Family Office screens 13–22 (online REST, form-error with server code).
- Files: `android/` build scripts + wrapper; `core/` (Money, Api, Store/Queue, LocalView, SyncEngine); `AppState.kt`, `MainActivity.kt`; `ui/` (App, Components, LocalScreens, OnlineScreens); `ui/fo/*` (10 FO screens + FoCommon); tests `MoneyTest`, `CoreTest`, `SyncEngineTest`, `UiTest`, `FakeServer` (MockWebServer).
- Review: 4 patched (medium 3, low 1), 1 deferred (view rebuild perf), 1 rejected (401 handling — see triage log).
- Follow-up review recommended: true (patched: high 0, medium 3, low 1) — unverified risk: offline queue baseVersion resolution/compaction under concurrent edits during an in-flight sync is only unit-tested, not exercised end-to-end against the real server.
- Verification: `./gradlew assembleDebug lintDebug testDebugUnitTest --offline` → BUILD SUCCESSFUL; lint 0 errors (4 warnings); 24 tests, 0 failures. Additional temporary Robolectric smoke test against the real `server/` on 127.0.0.1:18081 (register, household, account, categories, split transaction, budget with rollover, cashflow report, billing usage, assistant PLAN_REQUIRED → form-error+paywall, entity add, NDFL calc = 402000.00) passed and was removed.
- Residual risks: harness text lookup inside rows depends on unmerged-tree child nodes; `bill-add` uses first expense category as fallback; transaction creation order after full resync is best effort; no git commit made (orchestrator commits).
