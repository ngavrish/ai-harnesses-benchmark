---
title: 'Change 2 — foreign-currency accounting, FX revaluation, consolidation in a presentation currency (server)'
template: arch-epic
status: final
created: '2026-12-07'
author: Winston (System Architect, headless)
sources:
  - docs/CHANGE2.md
  - docs/CHANGE.md
  - docs/ACCOUNTING.md
  - docs/SPEC.md
  - _bmad-output/change-1-dividends-depreciation/arch-epic-change-1.md
  - server/src/modules/accounting.ts
  - server/src/modules/fo-finance.ts
  - server/src/lib/money.ts
---

# Change 2 — FX accounting, revaluation, presentation-currency consolidation

## Context and inherited spine
Server is live; `DATA_DIR` holds change-1 data. CHANGE2.md adds: cross rate `k(X→Y,D)` from household rates; currency sub-accounts; entry lines carrying `currency`/`currencyAmount`; currency balances; FX revaluation (ru ПБУ 3/2006, fr PCG écarts de conversion + extourne); six fr builtins; consolidation with `currency` param (current-rate method, translation difference, minority incl. translation, equity-method associates); backup of new fields; migration. Clients unchanged → additive fields only. Spine kept: single sync SQLite tx per request, exact `Frac`, `fail(code)`, `today(ctx)`.

## Codebase grounding
| Area | File | Change |
|---|---|---|
| Cross rate | `src/lib/money.ts` / accounting | `crossRate(table, X, Y, D)` → `Frac` or missing currency (X checked first) |
| Chart | `accounting.ts` | new table `acc_chart_ccy(hid, entity_id, code, currency)` (no ALTER on live table); `chartOf` adds `currency` only to currency sub-accounts; POST validates `currency` |
| Entries | `accounting.ts` `createEntry`, `insertEntry` | currency lines converted `R(amount×k(V→B,D))`; `insertEntry` fills `currency=B`, `currencyAmount=debit+credit` for lines without currency (covers close-year, dividends, depreciation, restore of old backups) |
| Reverse | unchanged (`{...l}` spread copies currency fields) | |
| FEC | `fec()` | `Montantdevise`/`Idevise` when `currency ≠ B` |
| New module | `src/modules/fo-fx.ts` | currency-balances, fx-revaluation, migration of entry lines |
| Consolidation | `accounting.ts consolidation()` | rewritten per §5; B=P path is numerically identical to old one |
| Builtins | `BUILTIN.fr` | 1515, 476, 477, 666, 6865, 766 |
| Errors | `errors.ts` | `NOT_YEAR_END` 422 |

## Story seam contracts
- **S1 chart + rates.** `crossRate` exact `Frac(rateMicro(X)) / Frac(rateMicro(Y))`; base currency → 1; `X===Y` → 1 without lookup.
- **S2 entries.** Check order: structural VALIDATION over all lines → RATE_MISSING (first line in order lacking a rate) → zero-converted VALIDATION → UNBALANCED (book currency) → YEAR_CLOSED.
- **S3 balances + revaluation.** Pure `fxBalances(hid, books, date)` → per currency account `{account,currency,currencyBalance,bookBalance}`; revaluation builds drafts, runs checks in CHANGE2 §4 order, then inserts.
- **S4 consolidation.** Translate per entity; collect missing rates in `MissingRate` (earliest date, then currency) and throw after the full pass.
- **S5 backup + migration.** Books backup `accounts[]` carries `currency` when set; entries carry line fields as stored. Import defaults missing fields.

## Data schema and migrations
```sql
CREATE TABLE IF NOT EXISTS acc_chart_ccy (hid, entity_id, code, currency, PRIMARY KEY (hid, entity_id, code));
```
**Entry-line migration** (`migrate()` in fo-fx, `BEGIN IMMEDIATE`, guarded by `meta.k='migration.fx-lines.v1'`): for every `acc_entries` row whose lines lack `currency`, rewrite `lines` JSON adding `currency` = books currency of the entity and `currencyAmount = debit + credit`. Only `acc_entries.lines` changes — no `ent`, `hist`, `audit`, `seq`, `number`, `valid_date` touched. Idempotent (flag + per-line key check). New fr builtins come from code (`BUILTIN`), no data change; no existing custom code can collide (old rules required a builtin prefix and none of the new codes or their extensions had one).

Parity: reports read `debit`/`credit` only; consolidation with B=P multiplies by exactly 1 so every `R()` is the identity and `S_e = 0` (entries balanced) → old numbers.

## Component and state flows
```mermaid
flowchart LR
  A[POST fx-revaluation] --> B{date valid} --> C{fr: 31.12?} --> D{rates for every ccy account} --> E[build drafts]
  E --> F{all accounts leaves} --> G{years open incl. extourne} --> H[insert OD (+ extourne)]
```

## Invariants and decisions
- **D1** Currency of a sub-account is immutable (no update route exists).
- **D2** `R` = `Frac.roundHalfAway`.
- **D3** Revaluation lines on currency accounts: `currencyAmount: 0`, `currency: V`; other lines book currency via `insertEntry` default.
- **D4** Missing-rate reporting in consolidation: per conversion one candidate (X before Y), then minimum by (date, currency).
- **D5** Access: currency-balances any visible member; fx-revaluation `requireWriter`; entity visibility → 404 via `reqBooks`.

## Stack
No new dependencies.

## Open questions
None blocking.

## Assumptions
- [ASSUMPTION: revaluation requires a rate for every currency account with lines ≤ date, even with zero balance.]
- [ASSUMPTION: associates must be existing (not deleted) entities with books; framework/currency may differ from parent.]
- [ASSUMPTION: minority capital = −Σ translated remaining equity amounts + S_e, literally as CHANGE2 §5.]
