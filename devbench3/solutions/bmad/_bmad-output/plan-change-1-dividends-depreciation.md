---
title: 'Change 1: entity residence, new builtin accounts, dividends with withholding, fixed assets & depreciation, migration (server)'
type: feature
ticket: ''
created: '2026-12-04'
status: built
baseline_revision: '3e296aae846c0b78917cc73bfaace48e1cac03eb'
route: full
route_source: pinned
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/docs/CHANGE.md'
  - '{project-root}/_bmad-output/change-1-dividends-depreciation/arch-epic-change-1.md'
warnings: [oversized, multiple-goals]
deferred:
  - summary: >-
      Restoring a backup produced by the previous version gives entities residence null instead of RU/FR from their books.
    evidence: |-
      fo-entities normalize defaults missing residence to null; the residence backfill only runs on DATA_DIR migration (CHANGE.md §6 scope). Settle by deciding whether §6 inference should also apply to restore.
    location: >-
      server/src/modules/fo-entities.ts normalize / account-lifecycle restoreBackup
    severity: medium (unverified)
---

<intent-contract>

## Intent

**Problem:** docs/CHANGE.md adds tax residence of entities, five builtin accounts, dividends through the ownership chain with ru/fr withholding and automatic entries, fixed assets with depreciation schedules/runs, backup of both, and requires the new server to start on a previous-version DATA_DIR without data loss.

**Approach:** Extend `entity` normalize with `residence`; extend `BUILTIN`; add one module `fo-finance.ts` (own tables, pure calculators, entry creation via accounting's `insertEntry`); add a startup `migrate()` hook that backfills `residence` in `ent.data` only.

## Boundaries & Constraints

**Always:** CHANGE.md wins; exact `Frac` arithmetic; validation order exactly as CHANGE.md §3; any error → nothing created (single request transaction); old clients unaffected (only additive fields; PATCH/sync without `residence` keeps stored value); migration touches neither `version`, `seq`, `hist`, nor `audit`, and is idempotent.

**Never:** rewrite existing `acc_entries`/`acc_chart` rows; change web/android clients; implement treaties/PFNL dispense/ETNC; allow update/delete of dividends or fixed assets.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| ru dividend to RU person | 84 credit 1 000 000 00, owner 100 %, amount 100 000 00 | ndfl "13" 1 300 000; OD + BQ entries | — |
| NDFL threshold | B=2 300 000 00, gross 200 000 00 | rate "13/15", Rr(T(B+g))−Rr(T(B)) | — |
| non-RU person (ru) | gross 12345 | ndfl "15", amount 1900 (Rr(1851.75)) | — |
| RU company held ≥50 % 365 d | | profit_tax "0" amount 0, no withholding lines | — |
| fr person FR 2026 | gross 1000 | pfnl 128, social 186 | — |
| fr year 2024 | | — | 422 UNSUPPORTED_YEAR |
| no owners / profit short / residence null / closed year / non-leaf 75 | | — | NO_OWNERS / INSUFFICIENT_PROFIT{available} / RESIDENCE_REQUIRED{entityId} / 409 YEAR_CLOSED / ACCOUNT_NOT_LEAF{account} |
| ru asset cost 1000, 3 months, in service 2026-01-15 | | periods 2026-02..04, 333/334/333 | — |
| fr asset in service 2026-03-15, 24 months | s=74, N=720 | 2026: 286, 2027: 360, 2028: 74 days | — |
| depreciation into closed year | | nothing created | 409 YEAR_CLOSED |
| migration | old DB, ru books entity | `residence:"RU"`, same version/seq/audit | — |

</intent-contract>

## Code Map

- `server/src/modules/fo-entities.ts` -- `legalEntityDef.normalize`: add `residence` (`^[A-Z]{2}$`|null, default null).
- `server/src/modules/accounting.ts` -- `BUILTIN` (+02, 2813, 442, 457, 6811); export `loadBooks`, `insertEntry`, `chartOf`, `leafSet`, `rootOf`, `entriesOf`, `reqBooks`, `reqEntity`, `reqText`, `yearClosed`, `Books`, `Line`, `Entry`; `entries` backup import stores old→new id map in `ctx.scratch('entryIdMap')`.
- `server/src/modules/fo-finance.ts` (new) -- schema, fixed assets, schedule, depreciation, dividends, backup parts, IN_USE, `migrate()`.
- `server/src/modules.ts`, `server/src/app.ts` -- `migrate?()` hook run after register, before listen.
- `server/src/lib/errors.ts` -- NO_OWNERS, INSUFFICIENT_PROFIT, RESIDENCE_REQUIRED, ACCOUNT_NOT_LEAF → 422.
- `server/test/accounting.test.ts` -- chart length expectations change (fr 27, ru 26).
- Reuse: `activeAt`-style ownership filtering, `Frac`, `requireOwner/requireWriter`, `isValidDate`, `reqDate`.

## Tasks & Acceptance

**Execution:**
- [x] `server/src/lib/errors.ts` -- add codes -- new error responses.
- [x] `server/src/modules/fo-entities.ts` -- residence field -- §1.
- [x] `server/src/modules/accounting.ts` -- builtins + exports + entry id map -- §2, reuse.
- [x] `server/src/modules/fo-finance.ts` -- module -- §3–§6.
- [x] `server/src/modules.ts`, `server/src/app.ts` -- register module, migrate hook -- §6.
- [x] `server/test/fo-finance.test.ts`, `server/test/migration.test.ts`, `server/test/accounting.test.ts` -- tests for matrix + migration on a DB built with baseline semantics.

**Acceptance Criteria:**
- Given a DATA_DIR written by the previous version, when the new server starts twice, then all entities/ownerships keep `id`/`version`, `/changes` cursor and audit verify are unchanged, entries/trial balances are identical, and entities get `residence` per books.
- Given a backup with fixedAssets/dividends, when restored, then schedules show the same posted periods with remapped entry ids.
- Given `npm run lint && npm run typecheck && npm test` in server/, then all pass.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### 2026-12-04 — Review pass
- verdicts: 5 findings — high 0, medium 1, low 3, false 0, maybe-false 1
- findings:
  - `[medium]` `[patch]` (applied) Dividends restore copies recipients without integer checks → later `BigInt(gross)` throws 500 for every ru dividend that year — fix: VALIDATION unless recipients have string entityId + integer gross/net and dividend has integer amount.
  - `[low]` `[patch]` (applied) FixedAssets restore accepts entity without books and unchecked name — fix: require books, `reqText` name (direct correction, no new surface).
  - `[low]` `[reject]` Schedule periods beyond year 9999 (inServiceDate ≥ 9900 with long life) produce malformed dates — unrealistic input; fix needs new guard/branch.
  - `[maybe-false]` `[defer]` Restoring a previous-version backup yields `residence: null` instead of RU/FR — CHANGE.md §6 names only DATA_DIR; would need restore-time inference; settled by a product decision on backups.
  - `[low]` `[reject]` Migration test simulates old DB instead of using one written by the baseline — covered by a manual cross-version run: baseline build (git worktree at 3e296aa) filled a DATA_DIR, new build started twice on it; /entities, /ownerships, /changes, trial balance, entries, books, audit verify identical except added `residence` (RU/FR/null/null), second start no-op.

## Design Notes

Dividend entry 1 lines: equity debit(s) → `К 75/457` per recipient → per recipient, per withholding > 0: `Д 75/457`, `К tax`. Zero-amount lines are skipped; an entry with no lines is not created. NDFL base B = Σ gross from stored dividends (payer framework ru, same recipient, same year of `date`), creation order. Depreciation leaf check only when a non-zero entry will be written.


Further decisions (binding):
- Access order on new routes: role check (`requireOwner` for dividends POST, `requireWriter` for fixed-assets POST / depreciation) → entity visible + books (404) → body. GET routes: visible entity + books.
- `R(x)` = half-up (`Frac.roundHalfUp`); `Rr(x)` = `roundHalfUp(x/100)*100`. Rate strings exactly: "13", "15", "13/15", "0", "12.8", "17.2", "18.6", "25".
- Recipient `percent` = exact sum of its active shares (ownerships of payer with `from ≤ date ≤ to|null`), printed as decimal without trailing zeros (shares have ≤ 4 decimals so the sum is exact).
- ru `profit_tax "0"`: for every day d in [date−365 days, date], Σ percent of that owner's ownerships of the payer active on d ≥ 50.
- fr equity debit: `Д120 = min(Σgross, max(0, К−Д balance of 120 incl. subaccounts at end of date))`, `Д106` = rest; available profit = (К−Д) of 84 (ru) / 120+106 (fr) incl. subaccounts on entries with date ≤ `date`.
- Closed-year check: payer books, plus books of each recipient that will get an entry (not individual, books with same currency, net > 0).
- Leaf check order = order of lines: entry 1, entry 2, then recipient entries; ACCOUNT_NOT_LEAF extra `{account}`.
- Dividend stored as its response object; `GET` sorts by `date` then creation order.
- Fixed asset `account` must be a leaf of the payer chart with `rootOf === '01'` (ru) / `'213'` (fr), else VALIDATION. Posted periods table: (asset, period, entryId|null). Schedule `entryId` from it.
- Depreciation: response `{entries:[created entries in creation order]}`; YEAR_CLOSED if any to-be-posted period's year is closed in the books; ACCOUNT_NOT_LEAF if a non-zero period exists and `91.02`/`02` (`6811`/`2813`) is not a leaf.
- Backup: `fixedAssets: [{id, entityId, name, account, cost, inServiceDate, usefulLifeMonths, posted:[{period, entryId}]}]`, `dividends: [<response objects>]`, both in creation order; restore remaps entity ids via `map` and entry ids via the map stored by the `entries` part in `ctx.scratch.get('entryIdMap')` (unknown → null). Register parts at module import time after accounting.
- IN_USE for entity delete: has fixed assets or appears in dividends (payer or recipient).
- Migration: `migrate()` runs in `db().immediate`, guarded by `meta` key `migration.residence.v1`; updates only `ent.data` JSON of `type='entity'` rows lacking the `residence` key (deleted rows too are fine to skip). Test it by starting a server, writing entities/books/entries, stripping `residence` from `ent.data` and deleting the meta key directly via SQL (simulating the previous version), restarting `startServer` on the same dataDir, then asserting version/seq/audit/changes unchanged and residence set; restart again → nothing changes.

## Verification

**Commands:**
- `cd server && npm run lint && npm run typecheck && npm test` -- expected: all green.

## Auto Run Result

Status: built

- Summary: entity `residence`; builtin accounts ru 02 / fr 2813, 442, 457, 6811; new module `server/src/modules/fo-finance.ts` (fixed assets, schedules, depreciation, dividends with ru/fr withholding and payer/recipient entries, backup parts, IN_USE); startup `migrate()` hook backfilling residence in `ent.data` only.
- Files: `server/src/app.ts`, `server/src/modules.ts` (migrate hook); `server/src/lib/errors.ts` (4 codes); `server/src/modules/accounting.ts` (builtins, exports, entry id map on restore); `server/src/modules/fo-entities.ts` (residence); `server/src/modules/fo-finance.ts` (new); tests `server/test/fo-finance.test.ts`, `server/test/migration.test.ts`, `server/test/accounting.test.ts`.
- Review: 2 patches applied (medium, low), 1 deferred (old-backup restore residence), 2 rejected (year > 9999 unrealistic; migration test simulation covered by manual cross-version run).
- Follow-up review recommended: false (patched: medium 1, low 1).
- Verification: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test` (28 files, 245 tests) green; coverage 96.4 % lines; manual cross-version migration with baseline build 3e296aa → identical data plus residence, idempotent restart.
- Residual risks: hidden-test interpretation of entry-1 line order and depreciation leaf-check timing (see Design Notes).

## Code Review

### 2026-12-04
bmad-code-review (blind-hunter, edge-case-hunter, verification-gap, intent-alignment): 3 patch, 1 defer, rest rejected.

- [x] [Review][Patch] Books framework/currency could change while fixed assets/dividends exist (schedule keys and accounts break) — `addBooksInUse` hook, `PUT books` → 409 IN_USE [server/src/modules/accounting.ts:putBooks]
- [x] [Review][Patch] Tests: 422 status for NO_OWNERS/RESIDENCE_REQUIRED/ACCOUNT_NOT_LEAF; fr recipient entry 512/761 'Dividendes reçus'; fr INSUFFICIENT_PROFIT over 120+106 [server/test/fo-finance.test.ts]
- [x] [Review][Patch] Backup test did not distinguish restored NDFL base from base 0 — amounts chosen so Rr rounding differs [server/test/fo-finance.test.ts]
- [x] [Review][Defer] Restoring a previous-version backup leaves residence null (CHANGE.md §6 covers DATA_DIR only) [server/src/modules/fo-entities.ts] — deferred: product decision

Rejected:
- Asset in closed year blocks the whole run — mandated by CHANGE.md §4 ("хоть одна дата в закрытом году — 409").
- Reversal does not unpost periods / dividends — CHANGE.md §3 says reversal is ordinary and does not affect NDFL.
- NDFL can exceed a tiny gross (negative net) — literal CHANGE.md formula; rounding to roubles is the norm.
- NDFL base counts later-dated earlier-created dividends — CHANGE.md: "в порядке создания".
- Silent skip of recipient entry (no books / other currency) — as specified.
- fr profit ignores 129/1061 — CHANGE.md defines available as 120 + 106.
- Unmapped entry ids become null on restore — `map()` already rejects unknown entity ids; entry ids only exist via the entries part.
- Migration skips deleted rows / hist — CHANGE.md forbids touching the change log; normalize defaults missing residence to null.
- Any two capital letters accepted as residence — CHANGE.md: "две заглавные латинские буквы".
- Full scans per dividend — low volume operation; no measurable harm.
- Years > 9999 — unrealistic input.
- Migration test simulates the old DB — covered by the manual cross-version run (baseline build 3e296aa → new build), see Review Triage Log.
