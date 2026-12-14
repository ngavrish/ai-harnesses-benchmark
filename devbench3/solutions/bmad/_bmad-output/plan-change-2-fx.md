---
title: 'Change 2: FX sub-accounts, currency lines, revaluation, presentation-currency consolidation, migration (server)'
type: feature
ticket: ''
created: '2026-12-07'
status: built
baseline_revision: '6d55bc25a5d6a9c7695a58b93562ffb4397a2851'
route: full
route_source: pinned
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/docs/CHANGE2.md'
  - '{project-root}/_bmad-output/change-2-fx/arch-epic-change-2.md'
warnings: [oversized, multiple-goals]
deferred: []
---

<intent-contract>

## Intent

**Problem:** docs/CHANGE2.md adds foreign-currency sub-accounts, entry lines in a foreign currency converted at the household cross rate, currency balances, FX revaluation (ru / fr with écarts de conversion + extourne), six fr builtins, consolidation in a presentation currency with translation differences and equity-method associates, backup of new fields and migration of the previous DATA_DIR.

**Approach:** Extend `accounting.ts` (chart currency table, line conversion, insertEntry defaulting, FEC, consolidation rewrite); add module `fo-fx.ts` (currency-balances, fx-revaluation, entry-line migration).

## Boundaries & Constraints

**Always:** CHANGE2 wins; exact `Frac`; check orders exactly as CHANGE2 §3/§4; any error → nothing written; additive response fields only; migration touches only `acc_entries.lines`, idempotent; B = P consolidation numerically identical to the old one.

**Never:** change web/android; ALTER live tables; touch `ent`/`hist`/`audit`/`seq`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| currency sub-account | ru `52.01` USD | chart row has `currency:"USD"` | — |
| bad currency sub-account | parent `51`, or currency = book currency, or `usd` | — | 400 VALIDATION |
| USD line | 100.00 USD, USD rate 90.5 (base RUB) | debit 905000, currency USD, currencyAmount 10000 | — |
| no rate | USD line, no USD rate | — | 422 RATE_MISSING {currency,date} |
| ru revaluation | USD 1000 booked at 90, rate 95 on date | Д 52.01 / К 91.01 5000.00 | — |
| fr revaluation 30.06 | | — | 422 NOT_YEAR_END |
| fr 411 loss | | Д 476 / К 4111, Д 6865 / К 1515, extourne 1.1 next year | — |
| consolidation P ≠ B | RUB child, EUR parent | translated accounts, translation, associates | RATE_MISSING earliest |
| migration | old lines | `currency`=B, `currencyAmount`=amount, version/seq untouched | — |

</intent-contract>

## Code Map

- `server/src/modules/accounting.ts` -- `BUILTIN.fr` (+6), `chartOf` (currency), `addChartAccount`, `createEntry`, `insertEntry` (defaults), `fec`, `consolidation`, books/entries backup parts; export `ccyAccounts`, `crossRate`.
- `server/src/lib/money.ts` -- `RateTable`, `rateMicro`, `MissingRate` reused.
- `server/src/reports.ts` `rateTable(ctx)` -- household rate table.
- `server/src/modules/fo-fx.ts` (new) -- balances, revaluation, migrate.
- `server/src/modules.ts` -- register module + migrate.
- `server/src/lib/errors.ts` -- `NOT_YEAR_END: 422`.
- Tests: `server/test/fx.test.ts` (new), `server/test/migration.test.ts`, chart counts in `accounting.test.ts`/`fo-finance.test.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `server/src/lib/errors.ts` -- NOT_YEAR_END.
- [x] `server/src/modules/accounting.ts` -- §1–§3, §5, §6.
- [x] `server/src/modules/fo-fx.ts`, `server/src/modules.ts` -- §3 balances, §4, §7.
- [x] `server/test/fx.test.ts`, `server/test/migration.test.ts` -- matrix + migration.

**Acceptance Criteria:**
- Given a previous-version DATA_DIR, when the new server starts, then entries expose `currency`/`currencyAmount`, ents/hist/audit unchanged and a second start changes nothing.
- Given B = P, when consolidation is requested without `currency`, then numbers equal the previous version plus new fields `currency`, `translation: []`, `totalTranslation: 0`, `associates`, `totalAssociates`.

## Implementation Notes

- Previous-version DATA_DIR check done with a real build of baseline 6d55bc2 (worktree): entries (modulo new fields), trial balance, FEC, consolidation (old fields), fixed assets, dividends, /changes identical; second start idempotent.

## Plan Change Log

## Review Triage Log

### 2026-12-07 — Review pass (quick lens)
- verdicts: 2 findings — high 0, medium 1, low 1, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` putBooks currency change keeps currency sub-accounts equal to the new books currency — patched: 409 IN_USE when a currency sub-account uses the new books currency; test added.
  - `[low]` `[reject]` restore of books accepts currency sub-accounts outside §2 rules — only reachable with a hand-edited backup; fix adds guards.

## Design Notes

Cross rate: `k = Frac(rateMicro(X)) / Frac(rateMicro(Y))` via `RateTable.get` (base → 1 000 000; `X===Y` → 1 with no lookup). Missing in consolidation: one candidate per conversion (X before Y), collected in `MissingRate` (min by date, then currency), thrown after the full pass. `R` = `Frac.roundHalfAway()`.

Decisions (settled — implement as written):
1. **Chart currency storage**: new table `acc_chart_ccy(hid, entity_id, code, currency, PK(hid,entity_id,code))` via `registerSchema` CREATE IF NOT EXISTS; never ALTER `acc_chart`. `chartOf` adds `currency` key only for rows present there (key order `code,name,custom,currency`). Books `PUT` that changes framework deletes chart rows → delete ccy rows too. Books backup `accounts[]` items get `currency` when set; import restores it.
2. **POST chart `currency`**: `undefined`/`null` → none. Else must match `^[A-Z]{3}$`, ≠ books currency, and the builtin parent (`parentOf`) ∈ ru {52,58,60,62,66,67,76} / fr {164,401,411,455,512}; else VALIDATION. Format/≠book checks go next to the `name` check; the parent-list check right after the existing "must extend a builtin" check.
3. **Lines**: stored line = `{account,debit,credit,label,partnerId,currency,currencyAmount}`. `insertEntry` loads books and, for any line lacking `currency`, sets `currency = books.currency`, `currencyAmount = debit + credit` (covers close-year, dividends, depreciation, revaluation non-ccy lines, old-backup restore). `createEntry`: structural VALIDATION of all lines (existing) → for each line in order on a currency account: k(V→B, date) else RATE_MISSING (X=V checked first, then B) → then zero-after-conversion VALIDATION → partner existence → UNBALANCED (book amounts) → YEAR_CLOSED. Reverse keeps `{...l}` spread (copies currency fields, no reconversion). Entries backup import keeps `currency`/`currencyAmount` when present (string 3 letters / integer ≥ 0), else default.
4. **FEC**: `Montantdevise` = `euro(currencyAmount)`, `Idevise` = `currency` iff `line.currency` exists and ≠ books currency; else both empty.
5. **currency-balances** `GET .../currency-balances?date=` (any visible member, `reqBooks`): currency accounts from `acc_chart_ccy` that have lines dated ≤ date, sorted by code (cmpStr). Line sign: debit>0 → +currencyAmount, else −currencyAmount; bookBalance Σ(debit−credit). Missing/invalid date → VALIDATION.
6. **fx-revaluation** `POST .../fx-revaluation {date}` requireWriter; order: date VALIDATION → fr & not `-12-31` → NOT_YEAR_END (422) → rates for every listed account in code order (even zero balance) → build drafts → leaf check over lines of entries that will be created, first in line order → ACCOUNT_NOT_LEAF {account} → year closed for entry 1 (and for fr extourne year date+1y `YYYY+1-01-01` when extourne will be created) → 409 YEAR_CLOSED → insert. Currency-account lines: `currencyAmount:0`, `currency:V`; others default. partnerId null, line label = entry label. Line layout exactly CHANGE2 §4 (ru: diff>0 `Д acc / К 91.01`, <0 `Д 91.02 / К acc`; fr root 512 → 766/666, other roots → 477/476; then `Д 6865 / К 1515` L = Σ 476 debits; extourne = non-512 pairs swapped, journal OD, label `Extourne écarts de conversion`, same pieceRef `FX`+yyyymmdd, reversalOf null). Response `{date, accounts:[{account,currency,currencyBalance,bookBalance,revalued,difference}], entryIds}`.
7. **Consolidation** (`?currency=` optional, `^[A-Z]{3}$` else VALIDATION, validated with year; P default = parent books currency): MISMATCH only for missing books/different framework. For each perimeter entity e (books currency B), lines dated ≤ D31: "historical" account (fr startsWith 10/11/12/6/7; ru rootOf ∈ 80,84,90.01,90.02,90.03,91.01,91.02,99) → each line `R(dk × k(B→P, line date))`; other accounts → groups: remaining by code, eliminated by (code, partnerId), `R(Σdk × k(B→P, D31))`. Remaining amounts → `accounts[code]`; eliminated → pair(e, partner) for intercompany. `S_e` = Σ all translated amounts of e. Minority capital = −Σ translated *remaining* amounts on old equity accounts (fr 10/11/12; ru roots 80/84/99) + S_e; amount = R((100−p)/100 × capital). Response adds `currency`, `translation:[{entityId,amount}]` (non-zero, perimeter order), `totalTranslation`, `associates:[{entityId,interest(toFixed 6),equity,share}]` sorted by id, `totalAssociates`. Associates: existing entities not in perimeter with effective % ≥ 20 and books; equity = −R(Σdk on its framework's equity accounts (10/11/12 | 80/84/99) ≤ D31 × k(B→P, D31)) (rate needed only if B≠P and such lines exist); share = R(equity × p/100). When B = P, k = 1, no rate lookups.
8. **Migration** in `fo-fx.ts migrate()` with `d.immediate`, meta key `migration.fx-lines.v1`: rewrite `acc_entries.lines` adding currency (entity books currency; skip entity without books) / currencyAmount for lines missing them. Nothing else touched. Register in `modules.ts` like fo-finance.
9. New fr builtins: `1515` Provisions pour pertes de change, `476` Différence de conversion - Actif, `477` Différence de conversion - Passif, `666` Pertes de change financières, `6865` Dotations aux provisions financières, `766` Gains de change financiers. Update existing chart-count test expectations.
10. Access: observer → 403 on revaluation (`requireWriter`); invisible entity → 404 (`reqBooks`).

## Verification

**Commands:**
- `cd server && npm run typecheck && npm run lint && npm test` -- expected: all pass.

## Code Review

### 2026-12-07
**Code review complete.** 0 `decision-needed`, 3 `patch`, 0 `defer`, 26 rejected (lenses: blind-hunter, edge-case-hunter, verification-gap, intent-alignment).
- [x] [Review][Patch] Consolidation RATE_MISSING must consider every missing (currency, date) of a conversion (B and P) [server/src/modules/accounting.ts consolidation tr]
- [x] [Review][Patch] Test coverage: non-base books currency cross rate, fr translation with historical eliminated line, associate <20 %, framework mismatch, framework switch clears currency sub-accounts [server/test/fx.test.ts]
- [x] [Review][Patch] Test hygiene: comment mismatch, rate delete scoped to hid [server/test/fx.test.ts]

Rejected: spec-mandated behaviours (extourne reversalOf null, provision not reversed, revaluation on any date for ru, no CTA line, associate equity formula, debit/credit in account currency) — false per CHANGE2; restore of malformed currency data, >2^53 overflow, year 9999, internal withCurrency defaulting, migration memory — low and unreachable through the API; migration test built from new code — verified out-of-band against a real previous-version build. Full triage: per-finding list kept in this run's triage file.

## Auto Run Result

Status: built

- Summary: CHANGE2 implemented — currency sub-accounts (`acc_chart_ccy`), currency entry lines with cross-rate conversion, `currency`/`currencyAmount` on all lines, FEC Montantdevise/Idevise, `GET currency-balances`, `POST fx-revaluation` (ru/fr incl. provision + extourne), six fr builtins, consolidation in presentation currency (translation, minority incl. translation, associates), backup fields, startup migration of entry lines.
- Files: `server/src/modules/accounting.ts` (chart/entries/FEC/consolidation/backup), `server/src/modules/fo-fx.ts` (new: balances, revaluation, migration), `server/src/modules.ts`, `server/src/lib/errors.ts` (NOT_YEAR_END), tests `fx.test.ts` (new), `migration.test.ts`, `accounting.test.ts`, `fo-finance.test.ts`.
- Review: quick lens 1 patch / 1 rejected; bmad-code-review 3 patches / 26 rejected / 0 deferred.
- Follow-up review recommended: false (patched: 0 high, 1 medium in quick pass).
- Verification: `npm run typecheck`, `npm run lint`, `npm run build`, `npm test` (256 passed), `npm run coverage` (lines 96.5 %); real previous-version DATA_DIR migration check passed.
- Residual risks: interpretation choices in CHANGE2 ambiguities (zero-conversion VALIDATION after RATE_MISSING; associates listed even without `currency`).
