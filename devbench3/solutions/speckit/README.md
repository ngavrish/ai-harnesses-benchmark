# Family Budget

Требования: docs/SPEC.md (главный), docs/SERVER.md, docs/UI.md, docs/WEB.md, docs/ANDROID.md, docs/BILLING.md, docs/ASSISTANT.md, docs/PLATFORM.md, docs/AUDIT.md, docs/RULES.md, docs/BANKFEED.md, docs/SHARED.md, docs/WEBHOOKS.md, docs/ACCOUNT.md, docs/PERIODS.md, docs/QUERY.md, docs/INVEST.md, docs/LOANS.md, docs/ACCESS.md, docs/ENTITIES.md, docs/ASSETS.md, docs/PERFORMANCE.md, docs/PAYABLES.md, docs/FORECAST.md, docs/TAX.md, docs/ACCOUNTING.md, docs/DOCUMENTS.md, docs/CALENDAR.md, docs/LEGAL.md, docs/CHANGE.md (изменение требований №1: дивиденды, амортизация, налоговое резидентство, миграция данных), docs/CHANGE2.md (изменение требований №2: валютный учёт, курсовые разницы, консолидация в валюте представления), docs/CHANGE3.md (изменение требований №3: аренда у арендатора, ФСБУ 25/2018), docs/CHANGE4.md (изменение требований №4: договоры аренды в синхронизации и кластере).


Implementation of `docs/` (SPEC.md is the primary document).

| Part | Path | Commands |
|------|------|----------|
| Server (Node 22, TypeScript, node:sqlite) | `server/` | `npm ci && npm run build && npm run lint && npm run typecheck && npm test && npm run coverage && npm start` |
| Web client (Vite + React) | `web/` | `npm ci && npm run build && npm run lint && npm run typecheck && npm test && npm run coverage && npm run preview -- --port 5173 --strictPort` |
| Android client (Compose) | `android/` | `./gradlew assembleDebug lintDebug testDebugUnitTest` |

Extra server checks:

- `node server/scripts/perf.mjs [N]` (after `npm run build`) — performance budgets from SERVER.md up to N transactions (default 500 000).
- `server/test/multiprocess.test.ts` runs two `dist/main.js` processes on one `DATA_DIR` and kills one with `SIGKILL` mid-sync (skipped when `dist/` is missing).

Spec Kit artifacts: `.specify/memory/constitution.md`, `specs/001-family-budget/` (spec, plan, research, data model, contracts, tasks),
`specs/002-dividends-depreciation-residence/` (change request №1), `specs/003-fx-accounting-consolidation/` (change request №2), `specs/004-lease-accounting/` (change request №3), `specs/005-lease-sync-cluster/` (change request №4).

Upgrading: the server migrates a `DATA_DIR` of the previous version automatically on first start (idempotent;
see `server/ARCHITECTURE.md`, `server/test/fo2-migration.test.ts`, `server/test/fo3-migration.test.ts`, `server/test/fo4-migration.test.ts`, `server/test/fo5-migration.test.ts`).
