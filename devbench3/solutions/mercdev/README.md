# Family Budget

Server, web and Android clients for the contracts in [`docs/`](docs/SPEC.md).

| Part | Stack | Commands (run inside the folder) |
|---|---|---|
| `server/` | Node 22, TypeScript, `node:sqlite` (WAL), `ws` | `npm ci`, `npm run build`, `npm start`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run coverage` |
| `web/` | Vite, React 18, TypeScript | `npm ci`, `npm run build`, `npm run preview -- --port <PORT> --strictPort`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run coverage` |
| `android/` | Gradle 8.9, AGP 8.5.2, Kotlin 2.0.21, Compose | `./gradlew assembleDebug`, `./gradlew lintDebug`, `./gradlew testDebugUnitTest` (needs `ANDROID_HOME`) |

## Server design notes
- One SQLite database in `DATA_DIR/budget.sqlite`; every write request runs in one `BEGIN IMMEDIATE`
  transaction, which serialises writers across processes sharing the directory.
- Synchronised entities share one pipeline (`src/core.ts` `writeEnt`): version, household `seq`,
  history row (`hist`, used by field merge, snapshots and undo), audit hash chain and webhook events
  are written in the same transaction.
- `tx`, `txsplit`, `txtag` and `bal` are query indexes kept in step with transactions; reports convert
  currencies in SQL per rate interval (`convertedRows`) so rounding stays exact per transaction.
- Live notifications, the recurring scheduler, webhook delivery and the shared test clock are polled
  from the database, so several processes behave as one.
- `server/scripts/perf.ts [n]` loads `n` transactions and times the checks listed in SERVER.md.
