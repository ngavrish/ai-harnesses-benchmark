# Change №3 (lessee leases, ФСБУ 25/2018) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement `docs/CHANGE3.md` (lease contracts, schedule, liability split, modification, posting, backup) on the server without changing any previous behaviour and keeping previous-version DATA_DIR intact.

**Architecture:** Pure exact arithmetic in a new lib `server/src/lib/lease.ts` (PV, schedule with modification segments, carrying amount of the ROU asset, entry drafts). HTTP + storage in a new `server/src/modules/accounting/leases.ts` (table `fo_leases`, JSON per lease like `fo_fixed_assets`), registered from `office.ts` (`initLeases()` in `init`, `registerLeases(r, E)` in `register`). Migration = new table only (`CREATE TABLE IF NOT EXISTS` in `schemaHooks`); no data rewrite.

**Tech Stack:** Node 22, TypeScript strict, `node:sqlite`, Vitest 3.

**Spec:** `docs/CHANGE3.md` (+ `docs/CHANGE2.md` §1/§3 for `k(X→Y,D)`, `RATE_MISSING`, currency lines; `docs/ACCOUNTING.md` for entries/reversal).

## Global Constraints

- From `server/`: `npm run build`, `npm run lint`, `npm run typecheck`, `npm test` pass.
- Exact arithmetic (`Frac` in `src/lib/frac.ts`), `R` = `roundHalfAway`; `crossRate`/`convertAmount` from `src/lib/fx.ts` (`X=Y → 1` without lookup; missing → `422 RATE_MISSING {currency,date}`).
- ru books only: fr books → `422 UNSUPPORTED` on every lease route (after entity/books 404); writes `minRole: 'editor'` (viewer 403).
- New error: `LEASE_PERIODS` 409 (add to `addFoStatuses`).
- Any error → nothing written (everything inside one `ctx.write`).
- Previous data untouched: no change to `version`/`seq`/history/audit; old reports identical.

## Design decisions (spec silent)

- Lease stored as `{...view fields, recognitionEntryId: string|null|undefined (undefined = not posted), posted: Record<k, entryId|null>, modifications: [{...view fields, j, bookDifference: Δb}]}`.
- `rouCost` and all row amounts are computed live from current rates (as GET would); `Δb` is stored at modification time.
- Modification RATE_MISSING: `k(V→B,date)` is looked up even when `Δ = 0`.
- Recognition with `rouCost = 0`: zero lines skipped; no lines → posted without entry (`null`).
- Posting RATE_MISSING order: for each candidate in posting order check `k(V→B,startDate)` (rouCost) then `k(V→B,d_k)` for rows.
- `name`: same text rule as entry labels (1–100 code points, no `|`, no control chars).

## Review Focus

- Modification at the same `d_j` twice (second overrides rows `j+1…`; CA includes first's change) → test in Task 2.
- Lease in a currency (`USD` liability `76.01`, cash `52.01`) on RUB books: currency lines and per-date rates → Task 3 test.
- `Δ < 0` larger than carrying amount → `К 91.01` remainder → Task 2 lib test.
- Last row pays `opening + interest` (closing 0) even when `P` is small/large → Task 1 test.
- Backup/restore keeps posted links so a repeated post after restore creates nothing → Task 4 test.

---

### Task 1: Pure lease lib

**Files:** Create `server/src/lib/lease.ts`; Test `server/test/lib/lease.test.ts`.

**Interfaces (Produces):**
- `monthlyRate(annualRate: string): Frac` = decimal / 1200.
- `presentValue(P: number, r: Frac, m: number): Frac` (r = 0 → P·m; else closed form `P·(a^m − 1)/(r·a^m)`, a = 1 + r, exact).
- `initialLiability(P, annualRate, n): number` = `R(PV)`.
- `paymentDates(startDate, n): string[]` via `addMonthsClamped(startDate, k)`.
- `interface LeaseModCalc { j: number; payment: number; annualRate: string; termMonths: number; liability: number; difference: number; bookDifference: number }`
- `interface LeaseRow { n; date; opening; interest; payment; principal; closing; depreciation }`
- `leasePlan(l: {startDate; termMonths; payment; annualRate; initialLiability}, rouCost: number, mods: LeaseModCalc[]): { rows: LeaseRow[]; carryingAt(j: number): number; assetChanges: number[] }` — segments per CHANGE3 §2/§3; `carryingAt(j)` = rouCost + Σ assetChanges(all mods) − Σ depreciation rows 1..j.
- `liabilitySplit(rows, initialLiability, startDate, D) → {balance, shortTerm, longTerm}`.

- [x] Step 1: tests — `initialLiability(10000, '12', 12)` = R(Σ 10000/1.01^i) = 112551; `'0'` → P·m; schedule of 3-month lease rows sum: Σ principal = initialLiability, last closing 0, depreciation telescopes to rouCost; dates `2026-01-31` → `2026-02-28, 2026-03-31`; mod with Δ>0 and Δ<0 > CA (assetChange = −CA); two mods at same j; liabilitySplit before start = 0, at start = initialLiability, cap by balance.
- [x] Step 2: FAIL; Step 3: implement; Step 4: PASS; Step 5: commit.

### Task 2–4: HTTP module `leases.ts` (create/list/get/schedule/liability, modify, post, backup)

**Files:** Create `server/src/modules/accounting/leases.ts`; modify `office.ts`, `common.ts` (`LEASE_PERIODS: 409`). Test `server/test/change3-leases.test.ts`.

**Interfaces (Consumes):** `requireBooks`, `fullChart`, `currencyAccounts`, `entriesOf`, `makeEntry`, `rateFn` (accounting/index.ts); `crossRate`, `convertAmount` (lib/fx.ts); Task 1 lib.

- [x] Step 1: tests — create 201 exact view; validation table (name, accounts roots/leaf/unknown, currency mismatch cash vs liability, termMonths 0/601/1.5, payment 0, annualRate `'100'`, `'1.23456'`, `12`); fr → 422 UNSUPPORTED; no books → 404; viewer POST → 403; list order; get 404; schedule exact rows for a small lease; liability split; post: recognition + rows exact lines/labels/pieceRefs, repeat → `[]`, through invalid 400, closed year 409 nothing created, ACCOUNT_NOT_LEAF after adding `91.02.01`; zero-dep pair skipped; modify: LEASE_PERIODS when rows not posted exactly 1..j, VALIDATION for non-payment date / j = n / termMonths ≤ j, entry Δ>0 and Δ<0 exact, schedule after modify; currency lease USD with rates; RATE_MISSING; backup→restore → leases equal (new ids), post after restore → `[]`.
- [x] Step 2: FAIL; Step 3: implement; Step 4: PASS; Step 5: commit.

### Task 5: Migration from previous build

**Files:** Create `server/test/fixtures/change3/gen.mjs`, `v2.db`, `expected.json`; test `server/test/change3-migration.test.ts`.

- [x] Step 1: build HEAD-before-change (`0d5da8d`) in a temp worktree; gen.mjs seeds ru/fr books, currency subaccounts, currency entries, fx revaluation, dividends, fixed assets, reversal, closed year; records GETs (incl. `currency-balances`, consolidation, changes, FEC) and snapshots DB.
- [x] Step 2: test: new server twice on a copy → every recorded GET equal, `GET leases` = `[]`, lease creation works on old books, ent/households/history counts unchanged.
- [x] Step 3: full verification `npm run build && npm run lint && npm run typecheck && npm test`; commit.
