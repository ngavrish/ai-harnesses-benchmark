# Change №2 (currency subaccounts, FX revaluation, consolidation in presentation currency) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement `docs/CHANGE2.md` on the server without breaking ACCOUNTING.md / CHANGE.md behaviour and with migration of a previous-version DATA_DIR.

**Architecture:** Pure arithmetic in a new lib `server/src/lib/fx.ts` (cross rate as exact `Frac`, revaluation drafts, translation for consolidation) plus changes in `server/src/lib/accounting.ts` (line currency fields, chart currency validation, FEC, consolidation). HTTP in `accounting/index.ts` (chart/entries/consolidation) and a new `accounting/fx.ts` (currency-balances, fx-revaluation) registered from `office.ts`. Migration: `dataMigrations` hook with meta key `mig_fx_lines` (adds `fo_chart.currency` column, fills line `currency`/`currencyAmount`); entries are also normalised on read.

**Tech Stack:** Node 22, TypeScript strict, `node:sqlite`, Vitest 3.

**Spec:** `docs/CHANGE2.md` (+ `docs/ACCOUNTING.md`, `docs/CHANGE.md`, `docs/SPEC.md` §2 rates).

## Global Constraints

- From `server/`: `npm run build`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run coverage` must pass.
- Exact arithmetic (`Frac` from `src/lib/frac.ts`); `R` = `roundHalfAway`; rates stored as micro-integers (`rates.rate`), base currency = 1 000 000. `k(X→Y,D) = rate(X,D)/rate(Y,D)`, `X=Y → 1` without lookup; missing → `422 RATE_MISSING {currency,date}`, `X` checked before `Y`.
- New statuses: `RATE_MISSING` 422 (already core), `NOT_YEAR_END` 422.
- Any error → nothing created (single `ctx.write`).
- Migration must not change `version`, `seq`, history, audit; idempotent.
- Clients unchanged; only additive fields.

## Review Focus

- Old DATA_DIR (built by previous commit) → entries GET show `currency`/`currencyAmount`, chart unchanged for old accounts, fr chart has 6 new accounts, trial balance/FEC/consolidation unchanged (Task 5 test with real old build).
- Restore of a backup from previous version (lines without currency fields, chart without currency) → defaults to book currency (Task 1 test).
- Revaluation called twice on same date → `entryIds: []` (Task 3 test).
- Consolidation with `B = P` returns exactly the old numbers plus `currency`, `translation: []`, `totalTranslation: 0`, `associates`, `totalAssociates` (Task 4 test).
- Reversal of a currency entry copies `currency`/`currencyAmount`/book amounts even if rates changed afterwards (Task 2 test).

---

### Task 1: Line currency fields, currency subaccounts, migration, backup

**Files:** Modify `server/src/lib/accounting.ts`, `server/src/modules/accounting/index.ts`, `server/src/modules/accounting/common.ts`. Test: `server/test/change2-currency.test.ts`.

**Interfaces (Produces):**
- `EntryLine.currency?: string; EntryLine.currencyAmount?: number` (always set on stored entries).
- `ChartAccount.currency?: string | null`; `chartRows` emits `currency` only when non-null.
- `CURRENCY_PARENTS: Record<Framework,string[]>` = ru `52,58,60,62,66,67,76`; fr `164,401,411,455,512`.
- `validateCustomAccount(fw, input, existing, used, bookCurrency?)` returns `{code,name,parent,currency:string|null}`; currency rule: `/^[A-Z]{3}$/`, ≠ bookCurrency, builtin root (longest builtin prefix / ru `m[1]`) in list → else VALIDATION.
- `normalizeEntry(e: Entry, bookCurrency: string): Entry` — fills missing line fields (`currency` = book currency, `currencyAmount` = debit||credit).
- `makeEntry` fills missing fields from books.
- Migration `migrateFxLines(db)` (meta `mig_fx_lines`): `addColumnIfMissing('fo_chart','currency','TEXT')`, rewrite `fo_entries.data` lines lacking fields.

- [ ] Step 1: tests: chart POST `{code:'52.01',name,currency:'USD'}` on RUB books → 201 `{code,name,custom:true,currency:'USD'}`; GET chart has it with currency, other rows have no `currency` key; `currency:'RUB'`, `'usd'`, `'US'`, parent `51` → 400; fr `5121` USD ok, `4571` USD → 400. Plain entry → lines have `currency:'RUB'`, `currencyAmount` = amount. Backup→restore keeps chart currency and line fields; restore of backup with stripped fields → defaults. Migration test: create data, strip line fields & drop column via DatabaseSync, delete meta → restart → fields present, versions/seq unchanged, second restart identical.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS, plus existing accounting tests (update `toEqual` on lines to include new fields). Step 5: commit.

### Task 2: Entries in currency, reversal, FEC, currency-balances

**Files:** Create `server/src/lib/fx.ts`; modify `lib/accounting.ts` (`validateEntry` gains `currencyOf: Map<code,currency>` + `rate: (cur,date)=>Frac|null`, `generateFec` takes `bookCurrency`), `accounting/index.ts`; create `server/src/modules/accounting/fx.ts`. Test: `server/test/change2-currency.test.ts`.

**Interfaces:**
- `fx.ts`: `crossRate(rate:(cur,date)=>number|null, X, Y, D): Frac` (throws `LibError('RATE_MISSING',…,{currency,date})`, X first), `convertAmount(amount:number|bigint, k:Frac): number` = R.
- `accounting/fx.ts`: `rateLookup(c): (cur,date)=>number|null` from RateBook (household base → 1e6); routes `GET E/currency-balances?date`, `POST E/fx-revaluation` (Task 3).
- `validateEntry` order: VALIDATION (all lines) → RATE_MISSING (first line) → VALIDATION (converted 0) → UNBALANCED (book currency) → YEAR_CLOSED.
- FEC: `Montantdevise = fecAmount(currencyAmount)`, `Idevise = currency` when `currency ≠ book currency`.

- [ ] Step 1: tests: RUB household base, USD rate 90.5 on 2026-01-01; entry `Д 52.01 100.00 USD / К 51 9050.00` → stored `debit 905000`, `currency USD`, `currencyAmount 10000`; rate missing → 422 `{currency:'USD',date}`; rounding half away (rate with 6 decimals); converted 0 → 400; UNBALANCED difference in RUB; book currency ≠ household base (EUR books in RUB household: k = rate(USD)/rate(EUR)); reversal copies fields after rate change; FEC fr with USD 5121 line → `…|100,00|USD`; currency-balances date filter, sort, missing date → 400.
- [ ] Step 2–5: FAIL, implement, PASS, commit.

### Task 3: FX revaluation

**Files:** `lib/fx.ts` (`revaluationDrafts(fw, date, accounts): EntryDraft[]`), `accounting/fx.ts`, `lib/accounting.ts` (fr chart + 6 accounts), `common.ts` (`NOT_YEAR_END: 422`). Test: `server/test/change2-revaluation.test.ts`.

- Accounts item `{account,currency,currencyBalance,bookBalance,revalued,difference}`; ru: entry OD label `Переоценка валютных статей`, pieceRef `FX`+YYYYMMDD; diff>0 `Д acc/К 91.01`, <0 `Д 91.02/К acc`. fr: `Écarts de conversion`; root 512 → 766/666; else 477/476; then `Д 6865 L / К 1515 L` where L = Σ 476 lines; extourne (if 476/477 lines) dated `Y+1-01-01`, label `Extourne écarts de conversion`, non-512 pairs swapped, `reversalOf:null`. Lines on currency subaccounts: `currency` = subaccount, `currencyAmount 0`; others book currency. Check order: date VALIDATION → fr NOT_YEAR_END → RATE_MISSING (accounts order) → ACCOUNT_NOT_LEAF (line order) → YEAR_CLOSED (entry year, fr extourne year).

- [ ] Step 1: tests: ru positive and negative differences exact lines; repeat → `entryIds: []`; fr 512 + 411 + 401 mixed → entry lines and extourne exact; `2026-06-30` fr → 422 NOT_YEAR_END; missing rate; closed 2027 (fr extourne) → 409 nothing created; custom `91.01.01` → ACCOUNT_NOT_LEAF `91.01`; viewer 403; restricted member 404; fr chart includes the six new accounts with exact names.
- [ ] Step 2–5.

### Task 4: Consolidation in presentation currency + associates

**Files:** `lib/accounting.ts` `consolidate(args & {currency?: string; rate})`, `accounting/index.ts`. Test: `server/test/change2-consolidation.test.ts`.

- Algorithm per CHANGE2 §5 (line-level for result/equity accounts, groups by code / (code,partnerId) otherwise at D31); `S_e`; minority capital = −Σ translated remaining equity (10/11/12 | 80/84/99) + S_e; associates (outside perimeter, interest ≥ 20, books). RATE_MISSING: collect all, earliest date then smaller currency.
- [ ] Step 1: tests: same-currency result unchanged + new fields; RUB parent, EUR subsidiary 60 % with rates on two dates → hand-computed accounts/translation/minority; `currency=USD`; `currency=usd` → 400; missing rate chooses earliest; associate 25 % with equity.
- [ ] Step 2–5.

### Task 5: Real migration from previous build + full verification

- [ ] Build previous commit (`dcb7be4`) in a temp worktree, seed DATA_DIR via HTTP (ru & fr books, custom accounts, entries, dividends, fixed assets with depreciation, closed year), capture responses, start the new build on it, compare (entries gain fields only; chart gains fr accounts; TB/IS/FEC/consolidation/schedule equal), restart → identical.
- [ ] `npm run build && npm run lint && npm run typecheck && npm test && npm run coverage`; web tests unaffected. Commit.
