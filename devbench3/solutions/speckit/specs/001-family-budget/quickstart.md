# Quickstart / validation

## Server
```bash
cd server && npm ci && npm run build && npm run lint && npm run typecheck && npm test && npm run coverage
PORT=8080 DATA_DIR=./data npm start   # GET /api/health → {"ok":true}
```
Two processes: start a second one with `PORT=8081` and the same `DATA_DIR`.

## Web
```bash
cd web && npm ci && npm run build && npm run preview -- --port 5173 --strictPort
npm run lint && npm run typecheck && npm test && npm run coverage
```
Open the app, enter `http://127.0.0.1:8080` in `server-url`, register, create a household.

## Android
```bash
cd android && ./gradlew assembleDebug lintDebug testDebugUnitTest
```

## Expected outcomes
All commands exit 0; coverage summaries at `server/coverage/coverage-summary.json` (lines ≥ 80 %) and
`web/coverage/coverage-summary.json` (lines ≥ 70 %).
