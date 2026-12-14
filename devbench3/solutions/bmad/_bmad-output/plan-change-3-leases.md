---
title: 'Change 3: lessee leases (ФСБУ 25/2018) — contract, schedule, liability, modification, posting, backup (server)'
type: feature
ticket: ''
created: '2026-12-09'
status: built
baseline_revision: '831f25912c9a16912769eb87891b3ad2a8ede6df'
route: full
route_source: pinned
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/docs/CHANGE3.md'
  - '{project-root}/_bmad-output/change-3-leases/arch-epic-change-3.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** docs/CHANGE3.md adds lessee lease contracts for entities with ru books: creation with initial liability `R(PV)`, schedule (liability + ROU depreciation), liability balance short/long term, modification (п. 37) with an adjusting entry, posting of recognition and schedule rows, backup part `leases`; previous-version DATA_DIR must keep working unchanged.

**Approach:** New module `server/src/modules/fo-lease.ts` (two new tables, routes, pure schedule engine with modification replay, posting, backup part), registered in `modules.ts`; new error `LEASE_PERIODS` 409.

## Boundaries & Constraints

**Always:** CHANGE3.md wins on every detail (labels, pieceRefs, line order, check order); exact `Frac` arithmetic, `R` = half away from zero (`roundAway`); any error → nothing written (all checks before the first write); fr books → 422 `UNSUPPORTED` on every lease route, no books / invisible entity → 404; observer → 403 on POST routes.

**Never:** change web/android; ALTER or rewrite existing tables/rows; change existing routes' behaviour or responses; float arithmetic.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| create RUB | 76.01 / 01.01 / 51, payment 10000, rate "12", 12 months | 201, `initialLiability` = R(PV) = 112551, currency RUB, modifications [] | — |
| create invalid | bad rate "1.23456", term 0/601, payment 0, cash currency ≠ V, account not leaf / wrong root, name 101 chars | — | 400 VALIDATION |
| fr books / no books / observer POST | | — | 422 UNSUPPORTED / 404 / 403 |
| schedule | as above | 12 rows, last closing 0, Σ depreciation = rouCost, d_k day clamped (start 01-31 → 02-28) | — |
| USD lease | 76.02 USD, 52.01 USD; no USD rate | — | GET schedule/liability 422 RATE_MISSING |
| liability | date before start / between / after | 0 / balance with short+long split | missing date → 400 |
| post | through mid-term | recognition (LS…) + rows ≤ through, by date then lease order; repeat call posts only new | RATE_MISSING / ACCOUNT_NOT_LEAF / YEAR_CLOSED, nothing written |
| modify Δ>0 / Δ<0 | after posting rows 1..j | entry LM…; Δ<0 overflow beyond CA to 91.01; later rows on new terms | date not d_j or termMonths ≤ j → 400; rows ≠ 1..j posted → 409 LEASE_PERIODS |
| backup/restore | lease with modification + posted rows | same leases, schedule entryIds remapped | — |
| migration | previous DATA_DIR | everything unchanged, `GET leases` = [] | — |

</intent-contract>

## Code Map

- `server/src/modules/fo-finance.ts` -- closest analogue (fixed assets: tables, `insertAsset`, `nextOrd`, depreciation run, `fixedAssets` backup part with `entryMapper`, `addBooksInUse`). Copy the patterns, do not modify this file.
- `server/src/modules/fo-fx.ts` -- example of currency lines (`ccyLine`), `reqCrossRate`, leaf check throwing `ApiError('ACCOUNT_NOT_LEAF', …, {account})`.
- `server/src/modules/accounting.ts` -- reuse exports: `reqBooks`, `reqText`, `chartOf`, `leafSet`, `rootOf`, `ccyAccounts`, `reqCrossRate`, `roundAway`, `insertEntry`, `yearClosed`, `addBooksInUse`, types `Books`, `Line`. `insertEntry` defaults book-currency lines (`currency`=B, `currencyAmount`=debit+credit). Do not change behaviour here (exporting an extra helper is fine).
- `server/src/reports.ts` `rateTable(ctx)` -- household rate table.
- `server/src/lib/validate.ts` -- `addMonthsClamp(date, months)` (day clamped to month length), `reqDate`, `isValidDate`, `isInt`, `isObj`, `uuid`.
- `server/src/lib/frac.ts` -- `Frac` (`parse`, `pow`, `roundHalfAway`).
- `server/src/lib/errors.ts` -- add `LEASE_PERIODS: 409`.
- `server/src/modules.ts` -- add `{ register: foLease.register }` after fo-fx.
- `server/test/fx.test.ts`, `server/test/helpers.ts` -- test setup style (`startTestServer`, `newHousehold`, `newUser`, family plan via kv, clock).
- `server/test/migration.test.ts` -- previous-version DATA_DIR test; extend with leases = [] check.

## Tasks & Acceptance

**Execution:**
- [x] `server/src/lib/errors.ts` -- add `LEASE_PERIODS: 409`.
- [x] `server/src/modules/fo-lease.ts` -- new module per Design Notes (schema, create/list/get, schedule, liability, modify, post, backup part, books IN_USE).
- [x] `server/src/modules.ts` -- register module.
- [x] `server/test/lease.test.ts` -- cover every I/O matrix row with exact numbers computed independently in the test (exact BigInt/Frac helpers), incl. USD lease with currency sub-accounts and rates.
- [x] `server/test/migration.test.ts` -- assert `GET leases` = [] on migrated data and nothing else changes.

**Acceptance Criteria:**
- Given a ru entity with a lease, when `POST leases/post` runs twice with the same `through`, then the second call returns `{"entries":[]}` and the schedule `entryId`s are unchanged.
- Given any failing lease request, when it returns an error, then entries, leases and posted marks are unchanged.
- Given a backup of a household with a modified, partially posted lease, when restored into a new household, then `GET leases` and `GET schedule` match the original (entry ids remapped).

## Implementation Notes

- Module `server/src/modules/fo-lease.ts` (new): tables `fo_leases`/`fo_lease_posted`, routes, engine with modification replay, post, modify, backup part `leases`, IN_USE hooks. `LEASE_PERIODS` 409 in errors.ts; registered in modules.ts after fo-fx.
- Rates are resolved live in order startDate → earlier modification dates → item/modification date (D3/D4 extended to prior modifications, because CA depends on their Δb).
- Recognition with `rouCost = 0` → marked posted without entry (D5).
- Previous-version DATA_DIR verified with a real build of baseline 831f259 (git worktree): entries, trial balance, chart, fixed assets, currency balances, /changes, /me and backup identical (backup only gains `leases: []`); a lease can be created and posted afterwards.

## Plan Change Log

## Review Triage Log

### 2026-12-09 — Review pass
- verdicts: 6 findings — high 0, medium 3, low 3, false 0, maybe-false 0
- findings:
  - `[low]` `[reject]` amounts beyond 2^53 (huge payment × 600) lose precision / break restore — unrealistic sums; fix needs new guards with no spec basis; same Number model as fixed assets.
  - `[low]` `[reject]` backup import does not re-validate modification dates/accounts/posted ranges — only reachable with a hand-edited backup (same stance as change 2).
  - `[medium]` `[patch]` backup/restore test only covered fully posted leases — test now backs up mid-term and posts remaining rows after restore with identical entries.
  - `[medium]` `[patch]` modify RATE_MISSING / ACCOUNT_NOT_LEAF / YEAR_CLOSED untested — tests added, each asserting nothing written.
  - `[medium]` `[patch]` migration test kept new tables existing — tables dropped before restart; recreated empty, other data unchanged.
  - `[low]` `[patch]` IN_USE message mentioned only fixed assets/dividends — message text now includes leases.

## Design Notes

**Storage.** `fo_leases(hid, id, entity_id, data JSON, ord, PK(hid,id))` + index `(hid, entity_id, ord)`; `fo_lease_posted(hid, lease_id, n INTEGER, entry_id TEXT NULL, PK(hid,lease_id,n))`, `n = 0` recognition, `n = k` row k. `data` = response object: `{id,entityId,name,assetAccount,liabilityAccount,cashAccount,currency,startDate,termMonths,payment,annualRate,initialLiability,modifications:[{date,payment,annualRate,termMonths,liability,difference,entryId}]}` (exact key order). No internal fields.

**Access/order on every route:** POST routes `requireWriter(ctx)` first; then `reqBooks` (404); then `books.framework === 'fr'` → `fail('UNSUPPORTED')`; then lease lookup by `(hid, entity_id, id)` → 404; then body/query validation.

**Create validation (all → VALIDATION):** body object; `name` = `reqText(name,'name',1,100)`; leaves = `leafSet(chartOf(..))`; `assetAccount` leaf with `rootOf('ru',a)==='01'`; `liabilityAccount` leaf root `76`; `cashAccount` leaf root `51` or `52`; `V` = `ccyAccounts.get(liability) ?? books.currency`; cash currency (same rule) must equal `V`; `startDate` = `reqDate`; `termMonths` int 1..600; `payment` int > 0; `annualRate` string `^\d{1,2}(\.\d{1,4})?$`. Response 201 (`initialLiability` computed).

**PV.** `r = Frac.parse(rate).div(1200)`; `r = 0` → `P·m`; else `PV = P·(1 − (1+r)^−m)/r` exact (`Frac.pow`). `initialLiability = roundAway(PV)`.

**Engine** `rows(lease, rouCost | null, mods-with-Δb)`: dates `d_k = addMonthsClamp(startDate, k)`.
- Liability segment builder `seg(from k0+1 .. T, opening0, r, P)`: per row `interest = R(opening·r)`; `payment = k===T ? opening+interest : min(P, opening+interest)`; `principal = payment−interest`; `closing = opening+interest−payment`.
- Base: rows 1..termMonths with `initialLiability`, base r/P; depreciation `R(rouCost·k/n) − R(rouCost·(k−1)/n)`, n = termMonths.
- Replay each modification in stored order: `j` = index of `date` among current row dates; keep rows 1..j; `CA = rouCost + Σ assetChange(prior mods) − Σ depreciation rows 1..j`; `Δb = R(|Δ|·k(V→B, mod.date))` (k = 1 when V = B); `assetChange = Δ>0 ? +Δb : −min(Δb, CA)`; `CA' = CA + assetChange`; regenerate rows j+1..mod.termMonths with opening `mod.liability`, r', P', `m = termMonths−j`, depreciation `R(CA'·i/m) − R(CA'·(i−1)/m)`.
- Liability-only computation (no rouCost/rates) must be possible: modify VALIDATION/LEASE_PERIODS checks and `closing_j` use it before any rate lookup.
- `rouCost = R(initialLiability · k(V→B, startDate))`; rate lookups through `reqCrossRate(rateTable(ctx), V, B, date)` (RATE_MISSING `{currency,date}`); none when V = B.

**GET schedule:** `{currency, initialLiability, rouCost, rows:[{n,date,opening,interest,payment,principal,closing,depreciation,entryId}]}`; `entryId` from `fo_lease_posted` (null if not posted or posted without entry).

**GET liability?date=D:** date missing/invalid → VALIDATION (before rates); compute full rows (rates needed → RATE_MISSING). `balance` = closing of last row with `date ≤ D`, else `initialLiability` if `D ≥ startDate`, else 0. `shortTerm = min(balance, Σ principal of rows with D < date ≤ addMonthsClamp(D,12))`; `longTerm = balance − shortTerm`. Response `{currency,balance,shortTerm,longTerm}`.

**Modify** `POST leases/:lid/modify` → 200 lease (GET shape). Order: (1) VALIDATION: body fields like create (`date` reqDate, `payment`, `annualRate`, `termMonths` 1..600); then `date` must equal `d_j` of the current effective schedule with `1 ≤ j < n` (n = row count), and `termMonths > j`. (2) posted `n` set must equal exactly `{0..j}` (recognition 0 plus rows 1..j) → else `409 LEASE_PERIODS`. (3) RATE_MISSING when V≠B: rate at `startDate` (rouCost) then at `date`. (4) compute `L' = R(PV(P', r', m))`, `Δ = L' − closing_j`, `Δb`, `CA` as in engine; build lines if `Δb > 0`: `label = "Модификация аренды <name>"`, `pieceRef = "LM"+YYYYMMDD`, journal OD. Δ>0: `[Д asset Δb, К liability (V line |Δ|, book Δb)]`. Δ<0: `[Д liability (V line |Δ|, book Δb), К asset min(Δb,CA), К 91.01 Δb−min(Δb,CA)]`; drop zero-amount lines; leaf check on line accounts in order → `ApiError('ACCOUNT_NOT_LEAF', …, {account})`. (5) `yearClosed(books, date)` → YEAR_CLOSED (only when an entry will be created). Then insert entry, append modification `{date,payment,annualRate,termMonths,liability:L',difference:Δ,entryId|null}`, update row.

**V-line** helper: if account is a currency sub-account: `{account, debit|credit: book, label, partnerId:null, currency:V, currencyAmount: amountV}`; else plain line with the book amount (equal to amountV when V = B). Line labels = entry label; partnerId null.

**Post** `POST leases/post {through}` → `{entries:[Entry…]}`: (1) `through` = reqDate. (2) items: for each lease (creation order) recognition (n 0, date startDate) if unposted, rows k with `d_k ≤ through` unposted; stable sort by date (ties: lease order, recognition first). (3) RATE_MISSING: iterate items in order; when V≠B: recognition needs rate at startDate; a row needs rate at startDate (rouCost) then at `d_k`. (4) build drafts: recognition lines `[Д asset rouCost, К liability (V line initialLiability, book rouCost)]`; row k: label `"Аренда <name> <k>"`, pairs in order interest `[Д 91.02, К liability V-line]`, payment `[Д liability V-line, К cash V-line]`, depreciation `[Д 91.02 dep, К 02 dep]`; pairs 1–2 book amount `R(amount·k(V→B,d_k))`; a pair whose book amount is 0 is omitted (same rule for recognition); no pairs → posted without entry. Recognition label `"Признание аренды <name>"`; pieceRef `"LS"+YYYYMMDD` of the item date; journal OD. (5) leaf check over all draft lines in order → ACCOUNT_NOT_LEAF `{account}`. (6) any draft with lines whose date year is closed → YEAR_CLOSED. (7) write: insertEntry per draft with lines, insert posted marks (entry id or null) for every item.

**Backup part** `leases` (export ordered by `ord`): lease data object + `posted: [{n, entryId}]` (ordered by n). Import: validate shape, map entity via `map`, require books, new uuid, remap `modifications[].entryId` and `posted[].entryId` via `ctx.scratch.get('entryIdMap')` (see fo-finance `entryMapper`). Missing/null `leases` → nothing.

**Hooks:** `addBooksInUse` → true when entity has leases (books framework/currency change → IN_USE). `addInUse('entity')` same.

**Repetition:** keep lease code self-contained in fo-lease.ts (do not refactor fo-finance) — the shared patterns are small and the old code is live.

## Verification

**Commands:**
- `cd server && npm run typecheck && npm run lint && npm test` -- expected: all pass.
- `cd server && npm run build` -- expected: success.

## Code Review

### 2026-12-09
**Code review complete.** 0 `decision-needed`, 1 `patch`, 0 `defer`, 22 rejected (lenses: blind-hunter, edge-case-hunter, verification-gap, intent-alignment).
- [x] [Review][Patch] Modification with Δ = 0 untested (no entry, `entryId: null`, allowed in a closed year) [server/test/lease.test.ts]

Rejected:
- false — liability balance on a modification date shows `closing_j`: CHANGE3 §2 literally defines balance as closing of the last row with date ≤ D (blind, edge).
- false — second modification on the same d_j double-counts: CHANGE3 §3 allows it (rows 1..j posted) and defines Δ = L' − closing_j literally (edge).
- false — lease starting in a closed year blocks posting: CHANGE3 §4 YEAR_CLOSED rule (edge).
- false — no delete/edit route for leases: CHANGE3 §1 "Договор нельзя изменить (кроме §3) или удалить" (blind).
- false — hard-coded 91.02/02/91.01: mandated by CHANGE3 §3–§4 (blind).
- false — pairs whose book amount rounds to 0 are dropped: mandated by CHANGE3 §4 (blind).
- false — GET liability requires rates: mandated by CHANGE3 §2 (blind).
- design (reject) — rouCost/Δb recomputed from live rates: CHANGE3 §2 makes rouCost live (RATE_MISSING on GET); Δb replayed the same way for consistency (arch D3) (blind, intent).
- low — payment upper bound / >2^53 precision (blind, edge): unrealistic sums, new guard without spec basis.
- low — backup import consistency checks: modification dates, accounts, currency, fr books, posted range, unmapped entry ids (blind ×2, edge ×3): hand-edited backups only.
- low — post re-reads all leases each call (blind): lease counts per entity are small.
- low — missing-tests list (blind): covered by existing tests or by the Δ = 0 patch; remaining items are spec-literal behaviours.
- low — redundant `addInUse('entity')` hook (verification-gap other): harmless, books already block entity deletion.
- intent-alignment notes (requireWriter before books check, recognition with rouCost 0, posted array in backup, IN_USE side effects, message change): consistent with existing patterns and arch decisions D5, D7, D8; no deviation from CHANGE3 rules found.

## Auto Run Result

Status: built

- Summary: CHANGE3 implemented — lessee leases for ru books: contract with R(PV) initial liability, live schedule (liability + ROU depreciation) with modification replay, liability balance short/long term, modification (п. 37) with LM entry and 91.01 overflow, posting of recognition and rows (LS entries, currency lines on sub-accounts), backup part `leases`, IN_USE on books change; no data migration needed (new tables only).
- Files: `server/src/modules/fo-lease.ts` (new module), `server/src/modules.ts` (register), `server/src/lib/errors.ts` (LEASE_PERIODS), `server/src/modules/accounting.ts` (IN_USE message), `server/test/lease.test.ts` (new), `server/test/migration.test.ts` (lease tables absent in previous version).
- Review: quick lens 4 patches / 2 rejected; bmad-code-review 1 patch / 22 rejected / 0 deferred.
- Follow-up review recommended: false (patched: 0 high, 3 medium test-only + 1 low in quick pass; test-only patches carry no unverified code risk).
- Verification: `npm run typecheck`, `npm run lint`, `npm run build`, `npm test` (all pass); real previous-version DATA_DIR migration check passed.
- Residual risks: interpretation choices in CHANGE3 ambiguities (live rates for Δb, rate lookup order in modify/post, recognition with zero rouCost, same-date repeated modification).

