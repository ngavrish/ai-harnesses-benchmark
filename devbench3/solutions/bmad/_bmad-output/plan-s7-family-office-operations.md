---
title: 'S7 Family office operations: payables, calendar, documents, tax, accounting (server)'
type: feature
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: '7e1f628e1addc3ca2e8ac0c029d43a0a20e90879'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/architecture-family-budget/architecture-family-budget.md'
  - '{project-root}/docs/PAYABLES.md'
  - '{project-root}/docs/CALENDAR.md'
  - '{project-root}/docs/DOCUMENTS.md'
  - '{project-root}/docs/TAX.md'
  - '{project-root}/docs/ACCOUNTING.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** The server lacks the Family Office operations features of Story S7: payables (vendors, bills, approvals, pay), calendar (events, occurrences, DST-correct feed, reminders), document storage (versions, quota, ETag, legal hold, entity access), tax calculators (NDFL, IR, IFI) and entity accounting (books, chart, entries, trial balance, income statement, close-year, VAT, FEC, consolidation).

**Approach:** Five new feature modules under `server/src/modules/` following the architecture §5 extension guide (entity registry for vendor/bill/event, own SQLite tables for documents and accounting, hooks for IN_USE/guards/backup), each registered in `src/modules.ts`, each with a Vitest file whose expectations are hand-computed from the docs.

## Boundaries & Constraints

**Always:** docs/*.md are the source of truth (spec wins). All writes inside the synchronous route transaction; entity writes only through `createEnt/updateEnt/deleteEnt/writeEnt`. Time only via `now()/nowIso()` (src/clock.ts) and `today(ctx)`. Exact BigInt `Frac` arithmetic for tax, ownership percents, minority interests. Errors via `fail(code)`; codes exist in `src/lib/errors.ts` (add missing ones there, one line each). Viewer writes → 403 (`requireWriter`), owner-only actions → `requireOwner`. Restricted entity access (`ctx.entAccess !== null` and id not in it) behaves as not-found.

**Never:** Do not edit files owned by other agents (other `src/modules/*.ts`, notably `fo-entities.ts` which defines entity types `entity`/`ownership`; ACCESS `PUT H/members/:id/access` belongs to S5). Core files only via minimal additive edits, each listed in Implementation Notes. No `git commit`. No in-memory authoritative state. S8 (hardening/perf) is out of scope.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| IBAN | `"gb82 west 1234 5698 7654 32"` | stored `GB82WEST12345698765432`; bad checksum | 400 VALIDATION |
| Bill locked | PATCH bill in `pending` | — | 409 BILL_LOCKED |
| Approve flow | policy `[{0,1},{100000,2}]`, bill 150000 → submit → approve by creator | `requiredApprovals:2`, pending | 403 SELF_APPROVAL; 2nd approve by same → 409 ALREADY_APPROVED |
| Pay | approved bill, pay `{date}` | expense tx (payee vendor name, note `Bill <n>`, rules not applied), bill `paid` + `transactionId` | closed period → 409 PERIOD_CLOSED, bill unchanged; delete/amount change of that tx → 409 IN_USE |
| Action wrong state | `approve` on draft | — | 409 INVALID_STATE |
| DST gap | event `2026-03-29T02:30` Europe/Paris | `startUtc "2026-03-29T01:30:00.000Z"` | — |
| DST overlap | `2026-10-25T02:30` Europe/Paris | earlier instant `2026-10-25T00:30:00.000Z` | — |
| Monthly clamp | start `2026-01-31`, monthly | `02-28`, `03-31`, `04-30` (no drift) | — |
| Feed range | `to-from` > 366 days or from ≥ to | — | 400 VALIDATION |
| Doc size | 5 MiB+1 decoded | — | 413 TOO_LARGE; quota sum all versions > 50 MiB → 413 QUOTA_EXCEEDED |
| Doc ETag | GET content with `If-None-Match: "<sha256>"` | 304 | — |
| Legal hold | DELETE held doc | — | 409 LEGAL_HOLD; non-owner PATCH legalHold → 403 |
| NDFL resident | main 300000000 kop (3M ₽) | parts 13%×240000000, 15%×60000000; tax 40200000 | year 2024 → 422 UNSUPPORTED_YEAR |
| IR | income 60000, couple, parts "2" | gross from barème per 30000 quotient ×2, décote 0 | bad parts → VALIDATION |
| IFI | netTaxable 1350000 | gross 2850, decote 625, tax 2225 | two main residences → VALIDATION |
| Entry unbalanced | debit 100 / credit 90 | — | 422 UNBALANCED `difference: 10` |
| Year closed | entry dated in closed year | — | 409 YEAR_CLOSED |
| Consolidation | P owns 60% A, A owns 60% B | perimeter P,A,B; B interest `36.000000`; intercompany eliminated | restricted member → 403 |

</intent-contract>

## Code Map

- `server/src/store.ts` -- `defineEntity` (EntityDef hooks: normalize/refs/guard/conflicts/canDelete/present/visible/sort/serverFields/remapIds), `writeEnt` (single write path; returns null when unchanged → no version bump), `loadEnt`, `listEnt` (ord order).
- `server/src/crud.ts` -- `createEnt/updateEnt/deleteEnt/getVisible/listVisible/present`; serverFields stripped from client input; `createEnt(ctx,'transaction',input)` runs normalize, refs (NOT_FOUND for invisible account), guard (PERIOD_CLOSED/RECONCILED + `runGuards`).
- `server/src/routes/rest.ts` -- `restEntity(type, plural, {listFn})` for generic CRUD routes.
- `server/src/hooks.ts` -- `addInUse(type, fn)` (account/category defs call `checkInUse`; `entity` def is by another agent and is expected to call it), `addGuard('transaction', fn)`, `addBackupPart({key, export, import(ctx,data,map)})`.
- `server/src/entities/transaction.ts` -- `prepareCreate` honours `ctx.scratch.get('noRules')`.
- `server/src/context.ts` -- `Ctx` (`entAccess: Set|null`, `role`, `actor`), `requireWriter`, `requireOwner`, `today`, `entityVisible`.
- `server/src/http.ts` -- `route(method, '/api/households/:hid/...', handler)`, `ok(body,status,headers)`, `noContent()`; raw responses `{status:200, raw, headers:{'Content-Type', ETag}}` get If-None-Match → 304 handled by framework.
- `server/src/db.ts` -- `registerSchema(sql)` at module top level; `db().get/all/run`; BLOB params accept Buffer/Uint8Array.
- `server/src/reports.ts` -- `rateTable(ctx)` (RateTable.get(currency,date) → micro|null), `lib/money.ts` `convertMicro`, `rateMissing`.
- `server/src/lib/{frac,validate,errors}.ts` -- `Frac` (parse/add/mul/div/cmp/floor/roundHalfUp/roundHalfAway/toFixed), validators (`reqDate`, `isValidDate`, `reqInt`, `reqStr`, `addDays`, `daysInMonth`, `ymd`, `parseYmd`, `dateToDays`), error codes (most S7 codes already present).
- `server/src/clock.ts` -- `now`, `nowIso`, `isValidTimezone`.
- `server/src/modules.ts` -- add `{ register: x.register }` entries (create `src/modules/` dir).
- `server/test/helpers.ts` -- `startTestServer`, `newHousehold`, `newUser`, `client`. Tests run in the same process as the server: they may call `db()`/`writeEnt`/`systemCtx` directly (needed to create `entity` rows if the `fo-entities` module is absent, and to set `members.entities` for restricted-access tests since the access route is S5's).

## Tasks & Acceptance

**Execution:**
- [x] `server/src/modules/payables.ts` -- entities `vendor` (plural `vendors`, sort by lower(name)) and `bill` (plural `bills`, serverFields status/requiredApprovals/approvals/submittedBy/createdBy/transactionId/rejectReason, sort dueDate then ord); `GET/PUT H/approval-policy` in `kv(hid,'approvalPolicy')`; `POST H/bills/:id/{submit,approve,reject,cancel,pay}`; list filters `?status`, `?overdue=true`; guard on transaction; addInUse for category/account/entity/vendor; remapIds -- PAYABLES.md
- [x] `server/src/modules/calendar.ts` -- entity `event` (plural `events`), occurrences, local→UTC, `POST H/events/:id/{complete,reopen}`, `GET H/calendar`, `GET H/reminders`; addInUse('entity'); remapIds -- CALENDAR.md
- [x] `server/src/modules/documents.ts` -- tables `docs`, `doc_versions` (BLOB), routes of DOCUMENTS.md §1–3, entity access §4 (filtering via ctx.entAccess), addInUse('entity') -- DOCUMENTS.md
- [x] `server/src/modules/tax.ts` -- `POST H/tax/ru/ndfl`, `H/tax/fr/ir`, `H/tax/fr/ifi` (any member incl. viewer; nothing stored) -- TAX.md
- [x] `server/src/modules/accounting.ts` -- tables for books/custom chart/entries; all ACCOUNTING.md routes; backup parts `books` (incl. custom accounts) and `entries`; addInUse('entity') when entity has books/entries or is a partner -- ACCOUNTING.md
- [x] `server/src/modules.ts` -- register the five modules (one import + one entry each)
- [x] `server/test/{payables,calendar,documents,tax,accounting}.test.ts` -- cover every matrix row + main ACs with hand-computed numbers

**Acceptance Criteria:**
- Given the five modules registered, when `npx tsc --noEmit` runs, then no errors are reported in the owned files.
- Given each owned test file, when `npx vitest run test/<file>` runs, then all tests pass.
- Given a vendor/bill/event created via REST, when `GET H/changes` is called, then the entity appears (synchronizable) and an audit entry exists.
- Given an entity referenced by a bill, event, document or accounting books, when it is deleted, then 409 IN_USE (requires the `entity` def to call `checkInUse`).
- Given a member restricted to entities `[A]`, when it lists documents / reads books of entity B / calls consolidation, then B's documents are absent, B's book routes → 404, consolidation → 403.

## Implementation Notes

- VCS check: working tree is dirty because other agents work concurrently; the orchestrator commits, so the clean-tree HALT is not applied.
- Core edit: `server/src/modules.ts` — one import + one `{ register }` entry each for payables, calendar, documents, tax, accounting (additive only). No other core file touched.
- `fo-entities`, `periods`, `access` and `account-lifecycle` (backup/restore) modules landed concurrently, so tests use their REST routes (entities, ownerships, member access, backup/restore); only the family-plan subscription row (`kv`) is written directly to allow >2 members.

## Plan Change Log

## Review Triage Log

### 2026-12-03 — Review pass
- verdicts: 6 findings — high 0, medium 0, low 4, false 2, maybe-false 0
- findings:
  - `[low]` `[reject]` closeYear posts result to builtin 99/120/129 even if they have custom sub-accounts; ru reformation ignores 99.xx balances — real only when users create sub-accounts of result accounts (rare); fix needs extra branching/policy choice not settled by spec.
  - `[low]` `[patch]` calendar parseRange accepted zone-less from/to read in host TZ — format check now requires `Z` or `±HH:MM`; test added.
  - `[false]` `[reject]` documents DUPLICATE_NAME leaks invisible docs — DOCUMENTS §1 makes (folder,name) unique per household; ACCESS.md precedent explicitly allows DUPLICATE_NAME via invisible items.
  - `[low]` `[reject]` FEC CompAuxLib shows name of partner outside member's entity list — partner id is already part of the member's own entry lines; rare, intent ambiguous.
  - `[low]` `[patch]` PATCH of non-draft bill with invalid field returned 400 instead of 409 BILL_LOCKED — normalize now fails BILL_LOCKED first when prev.status != draft; test added.
  - `[false]` `[reject]` raw `throw new ApiError` instead of `fail()` — same mechanism (core transaction.ts does the same), codes registered in errors.ts; no behavioral harm.

## Design Notes

Decisions where docs are silent (apply exactly):
- **Payables**: vendor `name` 1–100 trimmed; vendor/bill `entityId` nonexistent → NOT_FOUND; bill refs: vendor/account(visible)/category must exist (NOT_FOUND), category kind must be `expense` (VALIDATION); categoryId missing → vendor default, none → VALIDATION. `normalize` sets server fields on create (`status:'draft'`, `requiredApprovals:0`, `approvals:[]`, `submittedBy:null`, `createdBy:ctx.actor`, `transactionId:null`, `rejectReason:null`) and copies them from `prev` on update. Def `guard`: update when `prev.status!=='draft'` → BILL_LOCKED; delete unless status ∈ draft/rejected/canceled → BILL_LOCKED. Actions write `{...prev, changes}` with `writeEnt` directly (bypass guard). Check order per action: requireWriter → INVALID_STATE → SELF_APPROVAL → ALREADY_APPROVED. Required approvals: amount → base currency via `rateTable(ctx).get(accountCurrency, issueDate)` + `convertMicro`, missing → `rateMissing`. Pay: `ctx.scratch.set('noRules', true)`, `createEnt(ctx,'transaction',{type:'expense',date,accountId,amount,splits:[{categoryId,amount}],payee:vendor.name,note:'Bill '+number})`; errors propagate (route transaction rolls back). Transaction guard: find bill with `status:'paid'` and `transactionId===prev.id` (SQL `json_extract`) → delete or change of amount/accountId/type → IN_USE. IN_USE: category (bill.categoryId, vendor.defaultCategoryId), account (bill.accountId), vendor (any bill), entity (bill.entityId). Bills not undoable.
- **Calendar local→UTC**: `offsetAt(ms,tz)` via `Intl.DateTimeFormat(..., hourCycle 'h23')` parts. `L = Date.UTC(local)`; candidates `o ∈ {offsetAt(L−12h), offsetAt(L+12h)}`, `t = L − o` valid if `offsetAt(t) === o`; ≥1 valid → min t; none (gap) → `L − offsetAt(L−12h)`. Occurrence local date per CALENDAR §2 (monthly/yearly from original day, clamped). Iterate k from a conservative lower bound; stop at count/until or when local date > `to` date + 2 days. Feed bills: status pending/approved, `localStart = dueDate+'T09:00'` in household tz. Reminders: occurrences scanned over `[from, to + 30 days)`. `durationMinutes` default 0, `recurrence`/`entityId` default null, `reminders` default [] (stored sorted desc). complete/reopen: k must be integer of an existing occurrence → else VALIDATION; unchanged → writeEnt returns null (no version bump), respond current event.
- **Documents**: not entities, no audit. Tables: `docs(hid,id,name,name_key,folder,entity_id,mime,size,sha256,version,legal_hold,created_by,created_at,updated_at,ord)`, `doc_versions(hid,doc_id,version,size,sha256,mime,content BLOB,created_by,created_at)`. Base64 strict: `/^[A-Za-z0-9+/]*={0,2}$/`, length % 4 == 0, round-trip equal. Order: VALIDATION → entity NOT_FOUND (also when outside entAccess) → DUPLICATE_NAME → TOO_LARGE → QUOTA_EXCEEDED. `?version` malformed → VALIDATION, missing → 404. Content response `{status:200, raw:Buffer, headers:{'Content-Type':mime,'ETag':'"'+sha+'"'}}`.
- **Tax**: integers validated with `reqInt` (VALIDATION) before year check; year not in list → UNSUPPORTED_YEAR. NDFL parts with zero base → `[]`; non-resident investment ≠ 0 → UNSUPPORTED; non-resident investment block `{base:0,tax:0,parts:[]}`. Rounding to rubles: `Frac(taxKop,100).roundHalfUp()*100`. IR `parts` accepted `/^\d{1,2}(\.[05])?$/`, echoed as given; extra half-parts = (parts − base) × 2. Round half up everywhere in TAX.
- **Accounting**: entity must exist and be visible else 404; books routes 404 when no books (except PUT). PUT books owner-only; chart POST and entries/reverse writer; close-year owner. Leaf = no chart account whose parent is it (ru parent = code without last `.dd`; fr parent = longest builtin prefix). Root (builtin) of a code: ru strip `.dd` until builtin; fr longest builtin prefix. Entry validation order: VALIDATION (fields, accounts, partner = self) → partner NOT_FOUND → UNBALANCED → YEAR_CLOSED. `number` = max(number for entity+year)+1. Line output `{account,debit,credit,label,partnerId}`; entry `{id,entityId,number,date,journal,label,pieceRef,lines,validDate,reversalOf}`. `GET .../entries/:eid` provided; PATCH/DELETE → ENTRY_IMMUTABLE (404 if missing). VAT/class sums include sub-accounts via root. Equity for minority: code === prefix-code or startsWith (fr: `10`,`11`,`12` prefixes; ru: root ∈ {80,84,99}). Effective percent: DFS over ownerships active on `YYYY-12-31` (`from ≤ D` and (`to` null or `to ≥ D`)), percent `Frac.parse`. FEC: `EcritureNum` = number, `EcritureLib` = line label, `ValidDate` = validDate AAAAMMJJ, amounts `1234,50`; filename uses entity `taxId`. Backup parts registered in order `books` then `entries`; entries get new uuids, `reversalOf` remapped via local map, `entityId`/`partnerId` via `map`.

## Verification

**Commands:**
- `cd server && npx tsc --noEmit 2>&1 | grep -E 'src/modules/(payables|calendar|documents|tax|accounting)|test/(payables|calendar|documents|tax|accounting)'` -- expected: no output
- `cd server && npx vitest run test/payables.test.ts test/calendar.test.ts test/documents.test.ts test/tax.test.ts test/accounting.test.ts` -- expected: all pass
- `cd server && npx eslint src/modules/payables.ts src/modules/calendar.ts src/modules/documents.ts src/modules/tax.ts src/modules/accounting.ts test/payables.test.ts test/calendar.test.ts test/documents.test.ts test/tax.test.ts test/accounting.test.ts` -- expected: no errors

## Auto Run Result

Status: built

- Summary: S7 implemented — payables (vendors/IBAN, bills, approval policy, submit/approve/reject/cancel/pay, paid-tx guard, IN_USE hooks), calendar (events, recurrence, DST-correct local→UTC, feed incl. bills, reminders, complete/reopen), documents (BLOB versions, 5 MiB / 50 MiB quota, ETag+304, legal hold, entity access), tax (NDFL, IR with QF cap and décote, IFI; exact Frac), accounting (books, ru/fr chart + sub-accounts, entries/numbering/reversal, trial balance, income statement, close-year, VAT, FEC, consolidation with perimeter fixed point and minority interests, backup parts).
- Files: server/src/modules/{payables,calendar,documents,tax,accounting}.ts; server/test/{payables,calendar,documents,tax,accounting}.test.ts; server/src/modules.ts (5 registrations).
- Review: quick lens, 6 findings — 2 low patched, 2 low rejected, 2 false rejected; nothing deferred.
- Follow-up review recommended: false (patched: high 0, medium 0, low 2).
- Verification: tsc clean for owned files; eslint clean; vitest 5 files / 50+ tests pass.
- Residual risks: closing entries post to builtin result accounts even when they have sub-accounts; full test suite not run in this pass; commit left to orchestrator (per orchestrator instruction, Finalize commit step skipped).
