---
title: 'Change 1 — dividends through ownership, depreciation, tax residence (server)'
template: arch-epic
status: final
created: '2026-12-04'
author: Winston (System Architect, headless)
sources:
  - docs/CHANGE.md
  - docs/ENTITIES.md
  - docs/ACCOUNTING.md
  - docs/ACCOUNT.md
  - docs/ACCESS.md
  - _bmad-output/architecture-family-budget/architecture-family-budget.md
  - server/src/modules/accounting.ts
  - server/src/modules/fo-entities.ts
  - server/src/store.ts
  - server/src/db.ts
  - server/src/app.ts
  - server/src/modules/account-lifecycle.ts
---

# Change 1 — dividends through ownership, depreciation, tax residence

## Table of Contents
- [Context and inherited spine](#context-and-inherited-spine) — what CHANGE.md adds, what must not move
- [Codebase grounding](#codebase-grounding) — files touched
- [Story seam contracts](#story-seam-contracts) — S1 residence + chart, S2 fixed assets, S3 dividends, S4 migration/backup
- [Data schema and migrations](#data-schema-and-migrations) — new tables, startup migration
- [Component and state flows](#component-and-state-flows) — dividend pipeline, depreciation run
- [Invariants and decisions](#invariants-and-decisions)
- [Stack](#stack) · [Spine impact and deferred](#spine-impact-and-deferred) · [Open questions](#open-questions) · [Assumptions](#assumptions)

## Context and inherited spine
The server is live; `DATA_DIR` holds data of the previous version. CHANGE.md adds: entity `residence`; new builtin accounts (ru `02`; fr `2813`, `442`, `457`, `6811`); dividends with withholding (ru NK RF / fr CGI) posted as payer + recipient entries; fixed assets with ru monthly / fr 360-day prorata schedules and depreciation runs; `fixedAssets`/`dividends` in backup; a one-shot data migration. Web/Android clients do not change and must keep working (additive fields only). Spine rules kept: one synchronous SQLite transaction per request, exact `Frac` arithmetic, errors via `fail(code)`, entity writes only via the store write path, time only via `today(ctx)`.

## Codebase grounding
| Area | File | Change |
|---|---|---|
| Entity residence | `src/modules/fo-entities.ts` | `normalize` accepts `residence` (`^[A-Z]{2}$` or null, default null) |
| Chart | `src/modules/accounting.ts` `BUILTIN` | add 5 builtin accounts; export internals (`loadBooks`, `insertEntry`, `chartOf`, `leafSet`, `rootOf`, `entriesOf`, `reqBooks`, `reqText`, `yearClosed`, types); entries restore publishes old→new entry id map in `ctx.scratch` |
| New module | `src/modules/fo-finance.ts` | fixed assets, schedule, depreciation, dividends, backup parts, IN_USE, residence migration |
| Startup | `src/app.ts`, `src/modules.ts` | optional `migrate()` per module, run once after schema init and before `listen` |
| Errors | `src/lib/errors.ts` | `NO_OWNERS`, `INSUFFICIENT_PROFIT`, `RESIDENCE_REQUIRED`, `ACCOUNT_NOT_LEAF` (422) |
| Tests | `server/test/fo-finance.test.ts`, `server/test/migration.test.ts`, chart counts in `accounting.test.ts` | |

## Story seam contracts
- **S1 residence + chart.** `entity.residence: string|null`; REST/sync/PATCH through the generic entity path; PATCH/sync without the field keeps the stored value (merge), so old clients never erase it. Chart is computed from `BUILTIN` at read time, so existing books get new accounts with no data change. No existing custom code can collide (old rules required a builtin parent; none of the new codes had one).
- **S2 fixed assets.** `POST/GET H/entities/{id}/fixed-assets`, `GET …/{aid}/schedule`, `POST …/depreciation {through}`. Schedule is a pure function `schedule(asset, framework)` → periods; posted state lives in `fo_depr_posted (asset, period, entry_id|null)`.
- **S3 dividends.** `POST/GET H/entities/{id}/dividends`. Pure computation `planDividend()` validates in the CHANGE.md order and returns recipients + entry drafts; only after all checks pass are entries inserted through `insertEntry` (same numbering as manual entries). NDFL base `B` = Σ gross of earlier-created dividends of ru payers in this household with same recipient and same calendar year of `date`.
- **S4 backup + migration.** Backup parts `fixedAssets` (with `posted: [{period, entryId}]`) and `dividends` (response objects), registered after `entries` so restore can map entry ids via `ctx.scratch.get('entryIdMap')`.

## Data schema and migrations
```sql
CREATE TABLE IF NOT EXISTS fo_assets (hid, id, entity_id, data TEXT, ord INTEGER, PRIMARY KEY (hid, id));
CREATE TABLE IF NOT EXISTS fo_depr_posted (hid, asset_id, period, entry_id, PRIMARY KEY (hid, asset_id, period));
CREATE TABLE IF NOT EXISTS fo_dividends (hid, id, entity_id, date, data TEXT, ord INTEGER, PRIMARY KEY (hid, id));
```
New tables are created by `CREATE TABLE IF NOT EXISTS` (existing pattern), so an old DB simply gains empty tables.

**Residence migration** (`migrate()` in fo-finance, inside one `BEGIN IMMEDIATE`): guarded by `meta.k = 'migration.residence.v1'`. For every `ent` row with `type='entity'` and `deleted=0` whose JSON lacks the `residence` key, set it to `RU`/`FR` from `acc_books.framework`, else `null`, by rewriting `ent.data` only. `version`, `seq`, `hist`, `audit`, household `seq` stay untouched; the per-transaction entity cache is bypassed (startup, before any request). Re-running is a no-op (meta flag + key check). Multi-process start is safe: the flag is set in the same transaction.

Parity proof: trial balance / income statement / consolidation read only `acc_entries` + chart; no entry rows are rewritten, and the new builtin codes have no lines in old data.

## Component and state flows
```mermaid
flowchart LR
  A[POST dividends] --> B{body valid?} -->|no| V[400]
  B --> C{currency RUB/EUR} --> D{fr year>=2025} --> E{owners on date} --> F{profit >= Σgross}
  F --> G{all residence set} --> H{years open payer+recipients} --> I{all accounts leaves}
  I --> J[insert payer OD, payer BQ, recipient BQ entries] --> K[store dividend row]
```
Depreciation run: collect unposted periods with `date ≤ through` across the entity's assets (sort by date, then asset creation order) → closed-year check → leaf check (only accounts of entries actually written) → insert entries, mark periods posted (zero amount → `entry_id NULL`).

## Invariants and decisions
- **D1** One new module rather than growing `accounting.ts` past ~1000 lines; it imports accounting internals (exported, not copied).
- **D2** Migration runs before `listen`, never lazily per request — readers never see a half-migrated household.
- **D3** Lines with zero amount are never written; an entry whose lines would all be zero is not created (its id is absent from `entryIds`).
- **D4** Rounding `R` = half-up on non-negative values (`Frac.roundHalfAway` is identical there); `Rr` = half-up to multiples of 100 minor units.
- **D5** Dividends are immutable; reversal of their entries is the generic reverse and does not alter stored dividend rows (NDFL base uses stored gross).
- **D6** Access: dividends POST `requireOwner`, fixed assets/depreciation `requireWriter`; invisible entity → 404 via the accounting `reqEntity` helper; read routes for any visible member.

## Stack
No new dependencies: Node 22 `node:sqlite`, TypeScript, Vitest.

## Spine impact and deferred
Adds `migrate?()` to `FeatureModule` (additive). Deferred: tax treaties, PFNL dispense, ETNC rates (explicitly out of scope in CHANGE.md).

## Open questions
None blocking.

## Assumptions
- [ASSUMPTION: entry 1 line order = debit equity line(s), then `К 75/457` for every recipient, then withholding pairs per recipient in list order.]
- [ASSUMPTION: depreciation leaf check applies only when at least one non-zero entry would be written; closed-year check applies to every period to be marked posted.]
- [ASSUMPTION: `percent` of a recipient = exact sum of its active shares, formatted like ENTITIES.md (no trailing zeros).]
