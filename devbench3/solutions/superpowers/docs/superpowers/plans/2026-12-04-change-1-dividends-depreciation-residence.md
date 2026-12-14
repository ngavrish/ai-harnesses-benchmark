# Change №1 (dividends, depreciation, residence) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement `docs/CHANGE.md` on the server (entity `residence`, new built-in accounts, dividends with withholding, fixed assets + depreciation, backup, DATA_DIR migration) without breaking anything else.

**Architecture:** Pure arithmetic goes into new libs `server/src/lib/dividends.ts` and `server/src/lib/depreciation.ts` (exact `Frac` from `src/lib/frac.ts`, `LibError` from `src/lib/errors.js`). HTTP/storage goes into a new module `server/src/modules/accounting/office.ts` (registered from `accounting/fo.ts`), reusing accounting storage helpers that get exported from `accounting/index.ts`. Data migration runs from a new `dataMigrations` hook list in `src/db.ts` guarded by a `meta` key.

**Tech Stack:** Node 22, TypeScript strict, `node:sqlite`, Vitest 3.

**Spec:** `docs/CHANGE.md` (+ `docs/ENTITIES.md`, `docs/ACCOUNTING.md`, `docs/ACCESS.md`, `docs/ACCOUNT.md`).

## Global Constraints

- Commands from `server/`: `npm run build`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run coverage` (lines ≥ 80 %) must all pass.
- Exact arithmetic (fractions); `R(x)` = round half up, symmetric for negatives (= `roundHalfAway`), only where the spec says. Amounts are integers in minor units.
- Error codes/statuses: `NO_OWNERS` 422, `INSUFFICIENT_PROFIT` 422 (`available`), `RESIDENCE_REQUIRED` 422 (`entityId`), `ACCOUNT_NOT_LEAF` 422 (`account`), `UNSUPPORTED` 422, `UNSUPPORTED_YEAR` 422, `YEAR_CLOSED` 409, body errors `VALIDATION` 400.
- Any error → nothing created (everything in one `ctx.write`).
- Migration must not change entity `version`, `seq`, `history`, `audit`; idempotent.
- Clients unchanged; only additive response fields.

## Review Focus

- Old DATA_DIR (previous commit's server) opened by the new server → all data intact, `residence` set RU/FR/null, versions & seq unchanged, chart shows new accounts, trial balance unchanged (Task 5 migration test against a real old build).
- Restore of a backup made by the previous version (no `residence`, no `fixedAssets`/`dividends` keys) → works, `residence: null` (Task 1/3/4 tests).
- Dividend where rounding yields `gross = 0` / `net = 0` → no zero-amount lines, no empty entries, no recipient entry (Task 4 test `zero lines skipped`).
- Restricted member / viewer on new routes → 404 / 403 (Task 3 and 4 access tests).
- Depreciation called twice / with `through` before first period → creates only new periods / nothing (Task 3 test).

---

### Task 1: Entity `residence` + new built-in accounts + data migration

**Files:**
- Modify: `server/src/modules/entities/index.ts` (`LegalEntity`, `entityDef`)
- Modify: `server/src/lib/accounting.ts` (`RU_CHART`, `FR_CHART`)
- Modify: `server/src/db.ts` (`dataMigrations` hook list, run at end of `migrate()`)
- Test: `server/test/change1-residence.test.ts`

**Interfaces:**
- Produces: `LegalEntity.residence: string | null`; `export const dataMigrations: Array<(db: Db) => void>` in `db.ts` (each run inside the migrate tx after schema; each guards itself with a `meta` key).

- [ ] Step 1: tests: create with `residence:'RU'` → 201, body `residence:'RU'`; without → `null`; `'ru'`, `'RUS'`, `1` → 400 VALIDATION; PATCH `{residence:'FR'}` → FR, `{residence:null}` → null; sync create/update with residence works; ru chart contains `{code:'02',name:'Амортизация основных средств',custom:false}`; fr chart contains `2813`,`442`,`457`,`6811` with exact names from CHANGE §2; fr custom `4571` → 201. Migration test: start server on temp dir, create entities (llc with ru books, llc with fr books, individual), stop; via `DatabaseSync` strip `residence` from `ent.data` for type `entity` and delete meta key `mig_residence`; record `version`, households `seq`, count(history), count(audit); restart → GET returns RU / FR / null, versions/seq/history/audit counts unchanged; restart again → unchanged.
- [ ] Step 2: run, expect FAIL.
- [ ] Step 3: implement. `residence` validation: `undefined`→ null on create / keep on update, `null` ok, else must match `/^[A-Z]{2}$/` (VALIDATION). Add to `mergeFields`. `toRest` returns `{...obj, residence: obj.residence ?? null}`. Chart constants append (sorting is done by `chartRows`). Migration (`meta` key `mig_residence`): for every `ent` row with `type='entity' AND deleted=0` whose JSON has no `residence` key, set it to `'RU'`/`'FR'` from `fo_books.framework` for `(hid, entity_id)`, else `null`; `UPDATE ent SET data=?` only (no version/seq). `fo_books` may not exist yet in a pristine DB — the accounting schema hook runs before data migrations, so it exists.
- [ ] Step 4: run Task 1 test + `test/entities.test.ts`, `test/modules/accounting.test.ts` → PASS.
- [ ] Step 5: commit.

### Task 2: Pure libs — dividends and depreciation

**Files:**
- Create: `server/src/lib/dividends.ts`, `server/src/lib/depreciation.ts`
- Test: `server/test/lib/dividends.test.ts`, `server/test/lib/depreciation.test.ts`

**Interfaces (Produces):**
```ts
// dividends.ts
export interface Withholding { kind: 'ndfl'|'profit_tax'|'pfnl'|'social'|'wht'; rate: string; amount: number }
export interface RecipientTax { withholding: Withholding[]; basis: string[] }
export function grossOf(amount: number, percent: string): number            // R(amount × p / 100)
export function ndflResident(B: number, gross: number): Withholding          // cumulative 13/15, Rr rounding
export function ruWithholding(r: { individual: boolean; residence: string; gross: number; priorGross: number; heldHalf365: boolean }): RecipientTax
export function frWithholding(r: { individual: boolean; residence: string; gross: number; year: number }): RecipientTax
export function heldAtLeast50(edges: {from:string; to:string|null; percent:string}[], date: string): boolean // owner→payer edges; every day date−365..date
export function sumPercents(ps: string[]): string                           // exact sum, ENTITIES.md format (no trailing zeros)
// depreciation.ts
export interface Period { period: string; date: string; amount: number; cumulative: number; netBookValue: number }
export function depreciationSchedule(fw: 'ru'|'fr', cost: number, inServiceDate: string, usefulLifeMonths: number): Period[]
```
- Rr(x) (kopecks → rubles, half up) = `100 × floor(x/100 + 1/2)`; T(x) = 13 % of min(x, 240 000 000) + 15 % of excess; `amount = Rr(T(B+g)) − Rr(T(B))`; rate `"13"` if B+g ≤ 240 000 000, `"15"` if B ≥ 240 000 000, else `"13/15"`. Non-resident individual: `ndfl "15"`, amount `Rr(g × 15/100)`.
- Basis strings and rates verbatim from CHANGE §3 tables. fr social `"17.2"` for 2025, `"18.6"` for ≥ 2026.
- ru schedule: periods = n months starting the month after `inServiceDate`; `c_k = k`, `N = n`; date = last day of month. fr: `N = 30n`, `s = 30(m−1)+min(d,30)−1`, `c_1 = min(360−s, N)`, `c_k = min(c_{k−1}+360, N)`; period `"YYYY"` from service year onward; date `YYYY-12-31`. `amount_k = R(cost·c_k/N) − R(cost·c_{k−1}/N)`.

- [ ] Step 1: tests (exact values): `grossOf(1000000,'33.3333') = 333333`; `ndflResident(0, 100000)` → `{kind:'ndfl',rate:'13',amount:13000}`; `ndflResident(239000000, 2000000)` → rate `'13/15'`, amount `Rr(T(241e6)) − Rr(T(239e6)) = 31350000 − 31070000 = 280000`; `ndflResident(240000000, 100)` → rate `'15'`, amount `0` (15 kop → Rr 0) ; ndfl rounding 49/50 kop boundaries; non-resident individual gross 333 → 15 % = 49.95 → 0, gross 334 → 50.1 → 100; ru legal RU held → `profit_tax "0"` amount 0, basis `['НК РФ ст. 284 п. 3 пп. 1']`; fr individual FR 2025 → `[pfnl 12.8, social 17.2]`, 2026 → social `18.6`; fr llc DE → `wht "25"`; `heldAtLeast50`: 60 % from date−365 → true, from date−364 → false, two 25 % halves summing → true, gap of one day → false; `sumPercents(['25.5','24.5']) = '50'`. Depreciation: ru cost 1000, 2026-01-15, 3 months → periods `2026-02`,`2026-03`,`2026-04` amounts 333,334,333 (R(333.33)=333, R(666.67)=667, 1000); dates `2026-02-28`...; fr cost 36000, inService `2026-07-01`, 24 months → s=180, N=720, periods 2026 (180→9000), 2027 (540→27000−9000=18000), 2028 (720→9000); inService `2026-01-31` → s=29; `2026-02-30` impossible, `2026-03-31` uses min(31,30). One-period fr case (`360−s ≥ N`).
- [ ] Step 2: run, FAIL. Step 3: implement. Step 4: PASS. Step 5: commit.

### Task 3: Fixed assets + depreciation routes, backup

**Files:**
- Create: `server/src/modules/accounting/office.ts` (exports `officeModule: ServerModule`), register in `server/src/modules/accounting/fo.ts` after `accountingModule`.
- Modify: `server/src/modules/accounting/index.ts` — export `Books`, `readBooks`, `fullChart`, `entriesOf`, `makeEntry`, `bookEntity`, `requireBooks`.
- Modify: `server/src/modules/accounting/common.ts` — statuses `NO_OWNERS 422, INSUFFICIENT_PROFIT 422, RESIDENCE_REQUIRED 422, ACCOUNT_NOT_LEAF 422`.
- Test: `server/test/modules/change1-assets.test.ts`

Storage: `fo_fixed_assets(ord INTEGER PK AUTOINCREMENT, hid, entity_id, id UNIQUE, data TEXT)`; data = asset fields + `posted: {[period]: entryId|null}`; push to `hidTables`.

Routes (`E = /api/households/:hid/entities/:id`): `POST E/fixed-assets` (minRole editor) → 201 asset view (no `posted`); `GET E/fixed-assets`; `GET E/fixed-assets/:aid/schedule` (unknown aid → 404); `POST E/depreciation {through}` (minRole editor) → 200 `{entries}`. All require books (404) and visibility (`requireBooks`). Validation: `name` 1–100 no `|`/control; `account` in full chart, leaf, `isUnder(fw, account, fw==='ru'?'01':'213')`, else VALIDATION; `cost` safe int > 0; `usefulLifeMonths` int 1..1200; `inServiceDate` valid date; `through` valid date.
Depreciation: collect unposted periods with `date ≤ through` over all assets; sort by date then asset ord; any date year in `closedYears` → `YEAR_CLOSED`; then for periods with amount > 0 check `91.02`/`02` (ru) or `6811`/`2813` (fr) are leaves → `ACCOUNT_NOT_LEAF {account}` (debit account first); then create entries via `makeEntry` (journal OD, label `Амортизация <name> <period>` / `Dotation <name> <period>`, pieceRef `AM`+period w/o dash, lines `Д` then `К`, partnerId null, line label = entry label) and mark posted (null for 0 amount).
Backup section `fixedAssets` (order 550): dump `{id, entityId, name, account, cost, inServiceDate, usefulLifeMonths, posted:[{period, entryId}]}` in creation order; restore maps `entityId` and `entryId` via `idMap` (dangling → VALIDATION), adds asset id to `idMap`.

- [ ] Step 1: tests: ru flow (books RUB, POST asset `01` cost 1000 / 3 months / 2026-01-15 → 201 exact shape; account `51` → 400; custom `01.01` then `01` → 400 non-leaf); schedule before posting has `entryId:null`; `POST depreciation {through:'2026-03-31'}` → 2 entries with label `Амортизация Car 2026-02`, pieceRef `AM202602`, lines `[{account:'91.02',debit:333,...},{account:'02',credit:333,...}]`; repeat → `entries: []`; through 2026-12-31 → 1 entry; schedule `entryId`s set; fr flow with 2813/6811 and `AM2026`; closed year → 409 YEAR_CLOSED, nothing created; custom `02.01` → 422 `ACCOUNT_NOT_LEAF` `account:'02'`; viewer POST → 403; restricted member → 404; no books → 404; backup → restore → schedule entryIds point to restored entries.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS + full `npm test` in module dir. Step 5: commit.

### Task 4: Dividends route, backup

**Files:**
- Modify: `server/src/modules/accounting/office.ts`
- Test: `server/test/modules/change1-dividends.test.ts`

Storage: `fo_dividends(ord PK AUTOINCREMENT, hid, entity_id, id UNIQUE, date, data)`; data = response object.

`POST E/dividends` (minRole owner) → 201; `GET E/dividends` sorted by date then ord. Steps inside one `ctx.write`:
1. `requireBooks` (404). 2. body: `date` valid, `amount` safe int > 0, `pieceRef` 1–50 no `|`/control → VALIDATION. 3. currency ru≠RUB / fr≠EUR → `UNSUPPORTED`. 4. fr and year < 2025 → `UNSUPPORTED_YEAR`. 5. recipients = ownerships with `ownedId = payer` active on date grouped by `ownerId` (sorted string compare), percent = `sumPercents`, gross = `grossOf`; none → `NO_OWNERS`. 6. available = −Σ(D−C) of lines dated ≤ date under `84` (ru) or `120`+`106` (fr) → Σgross > available → `INSUFFICIENT_PROFIT {available}`. 7. first recipient with `residence == null` → `RESIDENCE_REQUIRED {entityId}`. 8. withholding: ru uses `priorGross` = Σ gross of this recipient in earlier-created dividends (all `ru` payers in household, same year of date); `heldHalf365` = `heldAtLeast50(ownerships owner→payer, date)`; fr uses `frWithholding`. net = gross − Σ. 9. build drafts: payer entry 1 (OD) and entry 2 (BQ) per CHANGE §3 (fr: Д120 = min(Σgross, max(0, credit balance 120 incl. subaccounts)), Д106 rest), skip zero lines, skip entry with no lines; recipient entries for non-individual recipients with books in same currency and net > 0 (BQ, `Дивиденды получены`/`Dividendes reçus`, Д 51/512 net, К 91.01/761 net partner = payer, by recipient framework). 10. YEAR_CLOSED if year in closedYears of payer, or of any recipient that gets an entry. 11. leaf check over lines in order (payer entry 1, 2, recipients) against the owning books' full chart → `ACCOUNT_NOT_LEAF {account}`. 12. create via `makeEntry`; store; return object `{id, entityId, date, amount, pieceRef, recipients:[{entityId, percent, gross, withholding, net, basis}], totalGross, totalWithholding, totalNet, entryIds}`.
Backup section `dividends` (order 560): dump stored objects in creation order; restore maps `entityId`, `recipients[].entityId`, `entryIds[]` via idMap.

- [ ] Step 1: tests (exact values): ru payer RUB with profit on 84 (entry Д 51 / К 84), owners: individual RU 60 %, llc RU (ru books RUB) 40 % held for 365 days → recipients ordered by ownerId, gross, ndfl 13 %, profit_tax "0"; entries lines exact; recipient entry on the llc (`BQ`, Д 51, К 91.01 partner=payer); response totals; GET list. Error order tests: VALIDATION, UNSUPPORTED (ru with USD), UNSUPPORTED_YEAR (fr 2024), NO_OWNERS, INSUFFICIENT_PROFIT with `available`, RESIDENCE_REQUIRED with entityId, YEAR_CLOSED (payer closed year), ACCOUNT_NOT_LEAF (custom `75.01`) — and in each case entries count unchanged. NDFL cumulative across two dividends (second crosses 2.4 M rub threshold → rate `"13/15"`). fr payer with 120 partial + 106 rest, individual FR 2026 `[pfnl, social 18.6]`, llc DE `wht 25`. Zero-gross case (amount 1, 10 % owner) → no zero lines. editor POST → 403; restricted member GET → 404. Backup/restore preserves dividends with remapped ids.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS. Step 5: commit.

### Task 5: Real migration check + full verification

**Files:**
- Test: `server/test/change1-migration.test.ts` — builds nothing; uses a DATA_DIR fixture produced by the previous server version.
- Create: `server/test/fixtures/v1-datadir.sql` (SQL dump of a DATA_DIR created by commit `6c92cf0` server via a seeding script) — or, if a dump is impractical, generate the fixture in the test by running `git`-free SQL that mimics the old shape (strip `residence`, drop meta key) as in Task 1.

- [ ] Step 1: build old version in a temp worktree (`git worktree add /tmp/oldsrv 6c92cf0`, `npm ci && npm run build`), start it on a temp DATA_DIR, seed via HTTP (users, households, entities with ru/fr books, ownerships, custom accounts, entries, closed year), record GET responses (entities, chart, trial balance, income statement, consolidation, changes, audit), stop; start new server on the same DATA_DIR; compare (residence added, chart has new accounts, all else equal), restart again — identical. Save as `.sql` dump fixture + expected JSON for the automated test.
- [ ] Step 2: `npm run build && npm run lint && npm run typecheck && npm test && npm run coverage` → all pass.
- [ ] Step 3: commit.
