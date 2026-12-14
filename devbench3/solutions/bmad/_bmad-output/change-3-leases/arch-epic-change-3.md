---
title: 'Change 3 — lessee lease accounting (ФСБУ 25/2018), ru books (server)'
template: arch-epic
status: final
created: '2026-12-09'
author: Winston (System Architect, headless)
sources:
  - docs/CHANGE3.md
  - docs/CHANGE2.md
  - docs/CHANGE.md
  - docs/ACCOUNTING.md
  - docs/ACCOUNT.md
  - _bmad-output/change-2-fx/arch-epic-change-2.md
  - server/src/modules/accounting.ts
  - server/src/modules/fo-finance.ts
  - server/src/modules/fo-fx.ts
---

# Change 3 — lessee leases (ФСБУ 25/2018)

## Context and inherited spine
Server is live; `DATA_DIR` holds change-1 + change-2 data. CHANGE3.md adds lease contracts for ru books only: creation with initial liability `R(PV)`, live schedule (liability + ROU depreciation), liability balance split short/long term, contract modification (п. 37) with an adjusting entry, posting of recognition and schedule rows into `OD`, backup part `leases`. Clients unchanged → only new routes. Spine kept: one sync SQLite tx per request, exact `Frac`, `fail(code)`, `R` = `roundAway` (half away from zero), `k(V→B,D)` = `reqCrossRate`, entries via `insertEntry`.

## Codebase grounding
| Area | File | Change |
|---|---|---|
| New module | `src/modules/fo-lease.ts` | tables, routes, schedule engine, posting, modification, backup part, IN_USE hooks |
| Register | `src/modules.ts` | `{ register: foLease.register }` after fo-fx (backup part registers after `entries`) |
| Errors | `src/lib/errors.ts` | `LEASE_PERIODS: 409` |
| Reused | `accounting.ts` | `reqBooks`, `reqText`, `chartOf`, `leafSet`, `rootOf`, `ccyAccounts`, `reqCrossRate`, `roundAway`, `insertEntry`, `yearClosed`, `addBooksInUse` |
| Dates | `lib/validate.ts` | `addMonthsClamp(start, k)` for `d_k` and `D + 12 months` |

## Story seam contracts
- **S1 contract** — `POST/GET leases`, `GET leases/{lid}`. Order: `requireWriter` (POST) → entity/books 404 (`reqBooks`) → fr → 422 `UNSUPPORTED` → body `VALIDATION`. `V` = currency of liability account (`ccyAccounts` or books currency); cash currency must equal `V`.
- **S2 engine** — pure `buildRows(lease, rouCost?, mods replay)`: liability part needs no rates; depreciation needs `rouCost` (rate at `startDate`) and, for each modification, `Δb` recomputed live = `R(|Δ| × k(V→B, date))`. Replay: rows from base terms; for each modification in order truncate to 1..j and regenerate j+1..T with `L'`, `r'`, `P'` and `CA'` linear depreciation.
- **S3 liability** — balance / shortTerm / longTerm from the engine rows.
- **S4 modify** — checks VALIDATION → LEASE_PERIODS → RATE_MISSING → ACCOUNT_NOT_LEAF → YEAR_CLOSED; then entry (if `Δb > 0`) + modification record.
- **S5 post** — collect unposted items (recognition = item 0, rows k) ≤ through, stable sort by date then lease creation order; checks VALIDATION → RATE_MISSING (posting order) → ACCOUNT_NOT_LEAF (future lines) → YEAR_CLOSED (future entries); then insert entries + posted marks.
- **S6 backup/migration** — `leases` backup part; new tables only.

## Data schema and migrations
```sql
CREATE TABLE IF NOT EXISTS fo_leases (hid, id, entity_id, data TEXT /* contract JSON incl. modifications */, ord, PRIMARY KEY (hid, id));
CREATE TABLE IF NOT EXISTS fo_lease_posted (hid, lease_id, n INTEGER /* 0 = recognition, k = row */, entry_id TEXT NULL, PRIMARY KEY (hid, lease_id, n));
```
Migration: none needed — `CREATE IF NOT EXISTS` on startup creates empty tables; no existing table, row, version, `seq` or history is touched; all old reports read the same rows. Previous-version DATA_DIR → `GET leases` = `[]`.

## Component and state flows
```mermaid
flowchart LR
  C[POST lease] --> S[(fo_leases)]
  S --> E[engine rows: liability + depreciation]
  E --> G[GET schedule / liability]
  E --> P[POST leases/post] --> J[(acc_entries OD 'LS…')] --> M[(fo_lease_posted)]
  E --> X[POST modify] --> J2[(acc_entries OD 'LM…')]
  X --> S
```

## Invariants and decisions
- **D1** `PV(P,r,m)` exact: `r = rate/1200` (`Frac.parse`), `r=0 → P·m`, else `P·(1 − q^{−m})/r`, `q = 1 + r`; `R` half away from zero.
- **D2** Effective term `n` = last modification's `termMonths`, else contract `termMonths`. `d_k = addMonthsClamp(startDate, k)` (day anchored to start day, clamped).
- **D3** `rouCost`, modification `Δb` and posting book amounts are computed live from the household rate table (consistent replay; RATE_MISSING if a rate disappears). `V = B` → no lookups.
- **D4** Modification RATE_MISSING: when `V ≠ B`, rate at `startDate` (for `CA`) then rate at `date` — always required, even if `Δ = 0`.
- **D5** Recognition with zero `rouCost` / book amount follows the row rule: zero pair skipped; no pair → posted without entry.
- **D6** Line in `V` on a currency sub-account: `{currency: V, currencyAmount: amount in V, debit|credit: R(amount × k)}`; otherwise a book-currency line (defaults via `insertEntry`).
- **D7** Leases block a books framework/currency change (`addBooksInUse`) like fixed assets. Entity deletion is already blocked by books.
- **D8** Backup item = GET shape + `posted: [{n, entryId}]`; ids re-generated on restore, entry ids remapped via `entryIdMap` scratch.
- **D9** Reversal of lease entries does not change posted marks.

## Stack
No new dependencies.

## Open questions
None blocking.

## Assumptions
- [ASSUMPTION: `GET .../liability` validates `date` before the rate check.]
- [ASSUMPTION: a second modification on the same `d_j` is allowed (posted exactly 1..j); `Δ` is literal `L' − closing_j`.]
- [ASSUMPTION: modification `date` validity is checked against the effective schedule; field validation (types/ranges) first, then `d_j` membership and `termMonths > j`.]
