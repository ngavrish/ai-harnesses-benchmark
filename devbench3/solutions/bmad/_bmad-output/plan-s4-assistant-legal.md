---
title: 'S4 Assistant & legal server modules'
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
followup_review_recommended: true
context:
  - '{project-root}/docs/ASSISTANT.md'
  - '{project-root}/docs/LEGAL.md'
  - '{project-root}/_bmad-output/architecture-family-budget/architecture-family-budget.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** The server lacks the AI assistant (docs/ASSISTANT.md) and the legal consultant + lawyer booking (docs/LEGAL.md); both specs are mandatory (SPEC.md).

**Approach:** Add an Anthropic Messages API client `server/src/lib/llm.ts` and two feature modules `server/src/modules/assistant.ts`, `server/src/modules/legal.ts` following architecture §5 (registerSchema at import, `register()` adds routes, one entry each in `src/modules.ts`), with Vitest suites driven by a scripted fake LLM HTTP server.

## Boundaries & Constraints

**Always:**
- Spec docs win; read ASSISTANT.md and LEGAL.md in full. Also BILLING.md §1 (assistant limits), ACCESS.md §2 (tools see only visible data), ACCOUNT.md §2–3 (conversations exported/deleted with user), PLATFORM.md §5,§7,§8.
- No authoritative in-memory state (several processes share DATA_DIR): BUSY lease per conversation and booking SLOT_TAKEN check live in SQLite and are decided inside `BEGIN IMMEDIATE`.
- Time only via `now()/nowIso()` (src/clock.ts), `today(ctx)` (src/context.ts). Env only via `env()` from src/app.ts.
- Never hold a DB transaction across `await`. Routes doing LLM I/O use `{ async: true }` and short `db().immediate()/db().read()` blocks.
- Entity writes only via `createEnt` (src/crud.ts) with a fresh `memberCtx(hid, user, 'assistant')` (rights at the time of execution).
- TypeScript strict, ESLint clean on owned files.

**Never:**
- Do not modify files other than: `server/src/lib/llm.ts`, `server/src/modules/assistant.ts`, `server/src/modules/legal.ts`, `server/test/assistant.test.ts`, `server/test/legal.test.ts`, plus one import+entry per module in `server/src/modules.ts`. Other agents are editing other files in `server/src/modules/` concurrently — never touch them. Error codes already exist in `src/lib/errors.ts` (BUSY, ALREADY_RESOLVED, ASSISTANT_UNAVAILABLE, JURISDICTION_REQUIRED, OUTSIDE_HOURS, TOO_SOON, SLOT_TAKEN, INVALID_STATE).
- Do not wire `/api/me/export` or `DELETE /api/me` (S5 ticket) — only export helpers.
- No git commits.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Tool loop | fake LLM: tool_use list_accounts, then end_turn text | 200 `{message}` with toolCalls, stopReason end_turn; 2nd LLM request contains tool_result JSON string | — |
| Tool limit | fake LLM always tool_use | exactly 8 LLM calls, stopReason `tool_limit`, text from last response text blocks | — |
| Pending action | create_transaction tool by editor | tool result `{"status":"pending_confirmation","actionId"}`, no tx created; confirm → 200 `{status:'done',result}` tx exists, audit source assistant | repeat → 409 ALREADY_RESOLVED |
| Viewer create | create_transaction by viewer | tool_result is_error, content `{"error":{"code":"FORBIDDEN"}}` | no action stored |
| Confirm fails | action input date in closed period / viewer at confirm time | REST error status+code, action → `failed` | next user message gets `Action <id>: failed <CODE>` block |
| LLM down | fake returns 529/500 three times or drops socket | 503 ASSISTANT_UNAVAILABLE, nothing saved, usage not incremented, ≤3 attempts | retry succeeds on 2nd attempt → 200 |
| Plan | free / plus at 50 used | 402 PLAN_REQUIRED / 402 PLAN_LIMIT `{limit:'assistantMessages',max:50}` | — |
| BUSY | two concurrent messages same conversation | one 200, other 409 BUSY | lease released after error too |
| Foreign conversation | other user's conversation id | 404 NOT_FOUND | — |
| SSE | Accept: text/event-stream | events tool*, delta+, done{message}; on LLM failure event error{code} | — |
| Legal refuse | question with `обнал…` | 201 status refused, no LLM call, norms [] | — |
| Legal no jurisdiction | no markers / both | 422 JURISDICTION_REQUIRED, nothing saved | — |
| Legal citations | LLM answer cites selected + unselected ids | invalid stripped, listed in invalidCitations; status answered/escalated | LLM down → 503 nothing saved |
| Slots | weekday / weekend / within 24h / booked | free 30-min starts 09:00–17:30 local, ISO UTC | unknown lawyer 404 |
| Booking | outside hours / <24h / overlap / concurrent same slot | 422 OUTSIDE_HOURS / 422 TOO_SOON / 409 SLOT_TAKEN; concurrent: exactly one 201 | — |
| Cancel | ≥48h / <48h / started or canceled | fee 0 / round(price/2) / 409 INVALID_STATE | — |

</intent-contract>

## Code Map

- `server/src/http.ts` -- `route(method, pattern, handler, {async})`, `ok()`, `errorBody(e)`, `Resp.streamed` (handler wrote r.res itself; http.ts then sends nothing). Async routes: `r.ctx` is built once before the handler; sync POST routes run inside one BEGIN IMMEDIATE (so throwing rolls back everything).
- `server/src/context.ts` -- `memberCtx(hid, user, source)`, `today(ctx)`, `ctx.role`, `ctx.access`, `ctx.hh.base_currency`, `ctx.hh.timezone`.
- `server/src/db.ts` -- `db().immediate/read/savepoint/get/all/run`, `registerSchema`.
- `server/src/plan.ts` -- `effectivePlan`, `LIMITS[plan].assistantMessages` (free=0), `assistantUsage(hid)`, `incAssistantUsage(hid)` (inside write tx).
- `server/src/crud.ts` -- `createEnt(ctx,'transaction',input)` (REST rules incl. requireWriter→FORBIDDEN, PERIOD_CLOSED, access), `listVisible`, `getVisible`.
- `server/src/entities/account.ts` -- `accountBalance(hid, account, asOf?)`.
- `server/src/routes/core.ts` -- `visibleAccSql(ctx, 't')` (reuse for search_transactions SQL on `txi t JOIN ent e`), `listTransactions` (ordering: `t.date DESC, t.ord DESC`). txi.payee / txi.note are stored lower-cased (JS toLowerCase) → use `instr(t.payee, ?) > 0 OR instr(t.note, ?) > 0` with JS-lowercased text.
- `server/src/reports.ts` -- `cashflow(ctx, URLSearchParams{from,to})` (months YYYY-MM; returns `{baseCurrency, months}`), `budgetsForMonth(ctx, month)`.
- `server/src/entities/transaction.ts` -- `prepareCreate` applies rules unless explicit splits+payee; uses `ctx.source`.
- `server/src/modules.ts` -- add `{ register: assistant.register }`, `{ register: legal.register }`.
- `server/test/helpers.ts` -- `startTestServer(env)`, `newHousehold`, `newUser`, `client`. Test clock: `PUT /api/__test/clock {now}`. Billing state: insert `kv(hid,'subscription')` JSON directly (test may open `node:sqlite` on `${dataDir}/db.sqlite`, or use existing billing webhook if present) — simplest: write kv row via a second DatabaseSync connection (WAL) with `{status:'active',plan:'plus',currentPeriodEnd:<far future>,cancelAtPeriodEnd:false,pastDueSince:null,...}`.

## Tasks & Acceptance

**Execution:**
- [x] `server/src/lib/llm.ts` -- `callLlm({system, messages, tools?, maxTokens=1024}): Promise<LlmResponse>`; POST `${LLM_BASE_URL}/v1/messages` with headers/body per ASSISTANT §1 (omit `tools` key when not given; never `stream`); up to 3 attempts on network error/429/5xx/529/unparsable body with backoff 200 ms then 600 ms; per-attempt timeout 30 s; any final failure or missing LLM_BASE_URL → `ApiError('ASSISTANT_UNAVAILABLE')`. Export `textOf(content)` helper.
- [x] `server/src/modules/assistant.ts` -- schema, routes, tool loop, actions, SSE, export helpers (see Design Notes).
- [x] `server/src/modules/legal.ts` -- corpus, consultations, lawyers, slots, bookings, cancel (see Design Notes).
- [x] `server/src/modules.ts` -- one import + one entry per module.
- [x] `server/test/assistant.test.ts`, `server/test/legal.test.ts` -- fake LLM server (node:http on port 0) with a scriptable queue of responses (`{status, body}` or `'drop'` = destroy socket) that records every request (headers + parsed body); cover every matrix row incl. exact request format (headers, model, max_tokens≥512, no stream, system contains base currency, UTC date, role; tools names exactly the 6; tool_result shape/order; outcome text block).

**Acceptance Criteria:**
- Given a plus household, when a user sends a message, then GET conversation returns user+assistant messages in the spec shape and GET billing-equivalent usage (`assistantUsage`) increased by exactly 1.
- Given restricted access (ACCESS.md), when the model calls list_accounts/search_transactions/get_balance, then invisible accounts/transactions are absent / NOT_FOUND.
- Given two processes are not available in tests, concurrency is proven by parallel requests to one server (BUSY and SLOT_TAKEN decided in DB transactions).
- `npx tsc --noEmit` clean for owned files; `npx eslint` clean on owned files; both test files pass.

## Implementation Notes

- Implemented by step-03 subagent; files: server/src/lib/llm.ts, server/src/modules/assistant.ts, server/src/modules/legal.ts, server/test/assistant.test.ts, server/test/legal.test.ts; modules.ts got one import+entry per module. No core edits; all error codes pre-existed.
- Tests seed subscription/usage/closed period/access by writing the test server's SQLite directly.
- Dirty working tree at start (concurrent agents) accepted: orchestrator owns commits.

## Plan Change Log

## Review Triage Log

### 2026-12-03 — Review pass
- verdicts: 3 findings — high 0, medium 2, low 1, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` assistantMessages limit could be exceeded by parallel messages in different conversations — usage slot now reserved (incAssistantUsage) inside the lease transaction and given back in release() when the message fails.
  - `[medium]` `[patch]` BUSY lease (5 min) shorter than worst-case processing and release cleared any lease — LEASE_MS = 15 min; release only clears busy_until equal to this request's lease value.
  - `[low]` `[patch]` booking start accepted non-ISO / offset-less strings — strict ISO-8601 regex with Z or offset, else VALIDATION.

## Design Notes

**Assistant storage** (registerSchema at module top):
- `asst_conv(id PK, hid, user_id, created_at TEXT, n INTEGER autoinc-ish ord, busy_until INTEGER NULL)`.
- `asst_msg(id PK, conv_id, n, role, text, tool_calls JSON, action_id NULL, stop_reason NULL)` — UI-visible messages.
- `asst_api(conv_id, n, role, content JSON)` — full Messages-API transcript (user text turns, assistant content as returned, tool_result user turns) replayed as `messages`.
- `asst_action(id PK, conv_id, hid, user_id, msg_id, input JSON, status, code NULL, resolved_n NULL, reported INTEGER 0)`.
- GET conversation messages: `{id, role, text, toolCalls:[{name,input,isError}], pendingAction: action?{id,status,input}:null, stopReason}`; user messages `toolCalls:[]`, `pendingAction:null`, `stopReason:null`. If one assistant message created several actions, `pendingAction` = the last one; all are confirmable by id.
- Conversations visible only to author (else 404, also for non-member hid via memberCtx). List: own in this household, newest first: `[{id, createdAt}]`.

**POST messages** (`{async:true}`) order: conversation (404) → `text` string 1–4000 (VALIDATION) → plan: effectivePlan free → PLAN_REQUIRED; `assistantUsage >= max` → PLAN_LIMIT `{limit:'assistantMessages', max}` → acquire lease in `db().immediate`: `UPDATE asst_conv SET busy_until=now()+300000 WHERE id=? AND (busy_until IS NULL OR busy_until < now())`, 0 changes → BUSY. `finally` release lease (`busy_until=NULL`). All these pre-check errors are plain HTTP errors even with SSE Accept; SSE starts only after the lease.
- Build user turn: outcome blocks for actions of this conversation with status≠pending and reported=0 (order resolved_n) as `{type:'text',text:'Action <id>: done|rejected|failed <CODE>'}` followed by `{type:'text',text}`; with no outcomes content is the plain string `text`.
- Loop ≤8 calls: `callLlm({system, tools: TOOLS, messages: history+new turns})`. If response has tool_use blocks and calls<8: execute each in order, append assistant turn (content as is) and a user turn of tool_results (one per tool_use, same order, `content` = JSON string, `is_error`). If 8th still has tool_use → stop `tool_limit`; persist that last assistant turn with tool_use blocks removed (keep text; if empty use `[{type:'text',text:'(tool limit reached)'}]`) so history stays valid. Final `text` = concatenation of text blocks of the last response.
- Persist everything (user msg, assistant msg, api turns, new actions, reported=1 for consumed outcomes, `incAssistantUsage`) in ONE `db().immediate` after success. On ASSISTANT_UNAVAILABLE nothing persisted (actions are kept in memory until then; their ids are generated up front).
- system string: `You are the Family Budget assistant. Base currency: USD. Today (UTC): YYYY-MM-DD. Household today: <today(ctx)> (<timezone>). User role: editor. ...` — no user data.
- Tools (exactly 6, `input_schema` type object): list_accounts, get_balance{accountId, asOf?}, search_transactions{from?,to?,accountId?,categoryId?,text?,limit? 1–50 default 20}, cashflow_report{from,to} (accept YYYY-MM or YYYY-MM-DD → month), budget_status{month}, create_transaction (transaction fields, schema loose). Each tool runs in `db().read()` with fresh `memberCtx(hid,user,'assistant')`; wrong arg types / unknown tool → VALIDATION; ApiError → `{"error":{"code"}}` is_error true; other errors → INTERNAL. list_accounts → `[{id,name,currency,balance}]` of visible accounts. create_transaction: viewer → FORBIDDEN; dry-run `db().immediate(() => { createEnt(memberCtx(..,'assistant'),'transaction',input); throw ROLLBACK_SENTINEL })` to validate with REST rules; success → new action id → `{"status":"pending_confirmation","actionId"}`.
- SSE: `r.res.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-cache', 'Access-Control-Allow-Origin':'*'})`, `event: tool` per executed call, one `event: delta {text}` then `event: done {message}`; on error `event: error {code}`; end; return `{status:200, streamed:true}`.
- confirm/reject: sync routes (already in BEGIN IMMEDIATE). 404 for foreign conversation/unknown action; status≠pending → ALREADY_RESOLVED. confirm: `ctx.source='assistant'`; `db().savepoint(() => createEnt(ctx,'transaction',input))`; ApiError → mark failed(code), set resolved_n, and RETURN `{status:e.status, body: errorBody(e)}` (do not throw — throwing would roll back the failed mark). Success → done, `{status:'done', result}`. reject → `{status:'rejected'}`.
- Exports: `exportConversations(hid, userId): Obj[]` (`[{id, createdAt, messages:[...]}]` oldest first) and `deleteUserConversations(userId): void` (deletes conv, msg, api, action rows; call inside caller's tx).

**Legal**:
- Corpus constant exactly as LEGAL.md table (keywords array per row). `GET H/legal/norms?jurisdiction=` (optional; invalid → VALIDATION) sorted by id.
- Tokens: `q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)`; match = token.startsWith(key); multi-word key = consecutive tokens each startsWith.
- Order: validate (question string 5–2000, jurisdiction 'ru'|'fr'|null|absent) → detect jurisdiction (markers) → refusal check (refused even when jurisdiction undetermined; jurisdiction = given or uniquely detected else null) → if no jurisdiction → 422 JURISDICTION_REQUIRED → scoring top-3 → none → escalated → LLM (system: jurisdiction + `[id] title` lines; one user message = question; no tools) → citations via `/\[((?:ru|fr|eu)\.[a-z0-9.\-]+)\]/g`; invalid stripped by `split('[id]').join('')`.
- Route `POST H/legal/consultations` `{async:true}`; save in short `db().immediate` → 201. Table `legal_consult(id PK, hid, n, data JSON)`; list by n.
- Lawyers constant per LEGAL.md §3. Local↔UTC via Intl (`zonedToUtc(date,h,m,tz)` iterate offset twice). Slots: `GET H/legal/lawyers/:id/slots?date=YYYY-MM-DD` (VALIDATION bad date; 404 unknown lawyer); weekday Mon–Fri; slot start ≥ now()+24h; not overlapping active bookings (global, all households). ISO via `toISOString()`.
- Booking (sync POST, so BEGIN IMMEDIATE serialises across processes): validate lawyerId (unknown → VALIDATION), start parseable ISO, durationMinutes int 30–240 multiple of 30 (VALIDATION), consultationId null/absent or this household's consultation with jurisdiction == lawyer's (VALIDATION) → OUTSIDE_HOURS (start not on :00/:30 exact, weekend, before 09:00 or end after 18:00 local, or crossing day) → TOO_SOON (start < now+24h) → SLOT_TAKEN (overlap active booking same lawyer any household). Table `legal_booking(id PK, hid, lawyer_id, start_ms, end_ms, status, data JSON)`; index (lawyer_id, status, start_ms). price `Math.round(hourlyRate*duration/60)`. Store `start` as `new Date(ms).toISOString()`.
- Cancel: 404 not in household; canceled or now ≥ start → INVALID_STATE; fee 0 if start-now ≥ 48h else `Math.round(price/2)`.
- Any member (viewer too) may ask and book. `GET H/legal/bookings` household bookings by start_ms.

## Verification

**Commands:**
- `cd server && npx vitest run test/assistant.test.ts test/legal.test.ts` -- expected: all pass
- `cd server && npx tsc --noEmit 2>&1 | grep -E "src/(lib/llm|modules/(assistant|legal))|test/(assistant|legal)"` -- expected: no output
- `cd server && npx eslint src/lib/llm.ts src/modules/assistant.ts src/modules/legal.ts test/assistant.test.ts test/legal.test.ts` -- expected: no errors

## Auto Run Result

Status: built

- Summary: AI assistant (conversations, Messages-API tool loop ≤8 calls, 6 tools with user rights/visibility, pending actions confirm/reject with outcome blocks, SSE, plan limits, DB BUSY lease) and legal consultant + lawyer booking (corpus, tokenization/refusal/jurisdiction/scoring/citation validation, global lawyer slots, OUTSIDE_HOURS/TOO_SOON/SLOT_TAKEN, cancel fees).
- Files: server/src/lib/llm.ts (LLM client with retries), server/src/modules/assistant.ts, server/src/modules/legal.ts, server/test/assistant.test.ts (18 tests), server/test/legal.test.ts (12 tests), server/src/modules.ts (registration).
- Review: 3 patches applied (2 medium, 1 low), 0 deferred, 0 rejected.
- Follow-up review recommendation: true — two medium patches (usage reservation and lease ownership) were applied after review without a second review pass; concurrency behaviour verified only by existing single-process tests.
- Verification: vitest assistant+legal 30/30 pass; tsc clean for owned files; eslint clean.
- Residual risks: crash mid-message leaves a reserved usage slot counted and the conversation BUSY until the 15-min lease expires; export helpers not yet wired into /api/me (S5).
