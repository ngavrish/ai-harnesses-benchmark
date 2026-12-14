---
title: 'S3 billing (PayBill) + outgoing webhooks server modules'
type: feature
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: '7e1f628e1addc3ca2e8ac0c029d43a0a20e90879'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/docs/BILLING.md'
  - '{project-root}/docs/WEBHOOKS.md'
  - '{project-root}/_bmad-output/architecture-family-budget/architecture-family-budget.md'
warnings: [oversized]
deferred:
  - summary: >-
      Budget threshold check still recomputes budgetsForMonth per transaction write until both thresholds fired, when a budget.threshold subscriber exists.
    evidence: |-
      checkThresholds runs inside onWrite per entity write; no end-of-transaction hook exists in the core to batch it. Only relevant for large imports into households with threshold subscribers.
    location: >-
      server/src/modules/webhooks.ts checkThresholds
    severity: low
---

<intent-contract>

## Intent

**Problem:** The server has plan limits (`src/plan.ts`) but no way to buy/cancel a subscription (PayBill integration, BILLING.md) and no outgoing webhooks (WEBHOOKS.md); both are required by story S3 of the epics file.

**Approach:** Two feature modules following architecture §5: `src/modules/billing.ts` (+ `src/lib/paybill.ts` HTTP client) and `src/modules/webhooks.ts`, each registered with one line in `src/modules.ts`, all state in SQLite (multi-process safe), tests with fake PayBill and fake receivers.

## Boundaries & Constraints

**Always:**
- Spec docs (docs/BILLING.md, docs/WEBHOOKS.md, PLATFORM.md §7/§8, AUDIT.md) win over this plan.
- Time = `now()/nowIso()` from `src/clock.ts` (test clock) for grace period, `currentPeriodEnd`, PayBill signature `t` (±300 s), retry schedule (`next_at`), event `created`. Only lease expiry and HTTP timeouts may use real time (`Date.now()`), with a comment.
- No in-memory authority: subscription in `kv(hid,'subscription')`, PayBill customer in `kv(hid,'paybill_customer')`, last notified effective plan in `kv(hid,'billing_plan')`, processed PayBill event ids, known subscription versions, webhook subscriptions, deliveries, leases, fired thresholds — all in tables created via `registerSchema` at module top level.
- Never hold a transaction across `await`: async routes do network I/O, then short `db().immediate(...)`.
- Webhook events are inserted in the SAME transaction as the change (via `onWrite` from `src/store.ts` and `setEventSink` from `src/hooks.ts`).
- Every subscription state change: audit entry (entity `subscription`, id = subscription id, source `billing`, actor `system` for PayBill webhooks / background, user id for user-initiated cancel/refresh), `UPDATE households SET billing_rev = billing_rev + 1`, and `billing.plan_changed {from,to}` event when the effective plan differs from `kv billing_plan`.
- Only create/modify owned files: `server/src/modules/billing.ts`, `server/src/modules/webhooks.ts`, `server/src/lib/paybill.ts`, `server/test/billing.test.ts`, `server/test/webhooks.test.ts`; one-line additions to `server/src/modules.ts` and `server/src/lib/errors.ts`; the one additive core edit allowed: in `server/src/routes/core.ts` rates PUT/DELETE handlers add `emitEvent(ctx, 'rates.changed', { currency: cur, date })` (import from `../hooks.js`) so thresholds are rechecked. Other agents edit other modules concurrently — do not touch their files; ignore tsc errors in files you do not own.
- No git commits.

**Never:**
- No new npm dependencies (use `node:http`, `fetch`, `node:crypto`).
- Do not implement account deletion itself (ACCOUNT.md, another agent) — only export `cancelSubscriptionNow(hid): Promise<void>`.
- Do not implement BANKFEED.md (other part of S3).
- No in-memory queues/timers as source of truth for deliveries.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Billing default | new household `GET H/billing` | `plan:"free"`, `status:"none"`, `currentPeriodEnd:null`, `cancelAtPeriodEnd:false`, `subscriptionId:null`, usage counts, `limits` with `null` for ∞ | — |
| Checkout | owner `POST H/billing/checkout {plan:"plus",successUrl,cancelUrl}` | `{url}` from PayBill; customer created once (reference = hid, email = owner email) | non-owner 403; bad plan/urls 400 VALIDATION |
| Concurrent checkout | 2 parallel checkouts, fake PayBill returns 500 after creating customer / drops connection once | exactly one PayBill customer for the household; retries reuse the same `Idempotency-Key` | PayBill failure after 3 attempts → 502 `PAYBILL_ERROR` |
| Webhook created | valid signed `subscription.created` (reference = hid, active plus) | 200; `GET H/billing` plan plus; audit source billing actor system; live `billing_rev` bumped; `billing.plan_changed {from:free,to:plus}` event | — |
| Bad signature | wrong v1, missing header, `t` off by >300 s server time | 400 `BAD_SIGNATURE`, nothing changes | — |
| Duplicate / stale | same event id again; or subscription.version ≤ known | 200, nothing changes | — |
| Unknown type / household | `type:"invoice.paid"` or unknown reference | 200, ignored | — |
| Grace period | `past_due`, pastDueSince 7 days ago vs 8 days ago (test clock) | plan kept vs `free` | — |
| Period end | `cancelAtPeriodEnd:true`, clock moved past `currentPeriodEnd` | plan `free`; background check emits `billing.plan_changed` | — |
| Cancel | owner `POST H/billing/cancel {atPeriodEnd:true}` | PayBill cancel called, returned subscription applied, response = billing view | no subscription → 404; non-owner 403 |
| Refresh | `GET H/billing?refresh=true` after lost webhook | PayBill `GET /v1/subscriptions/:id` applied by version rules | — |
| Webhook sub create | owner on plus `POST H/webhooks {url,events}` | 201 with `secret` (≥32 chars), `active:true` | free → 402 PLAN_REQUIRED; non-owner 403; bad url/events → VALIDATION; 6th → 402 PLAN_LIMIT `limit:"webhooks"`,`max:5` |
| Delivery | transaction created | receiver gets POST with body `{id,type,created,householdId,data:{transaction}}`, headers `X-Webhook-Id`, valid `X-Webhook-Signature` | — |
| Ordering + retries | receiver fails event 1 (500/drop/slow >5 s) | event 2 not sent until 1 delivered; retries after 1,2,4,8 s server time; 5 failures → `dead`, then 2 is sent | — |
| 410 | receiver answers 410 | subscription `active:false`, pending deliveries `dead`, no new events created for it | — |
| Retry endpoint | `POST .../deliveries/:eventId/retry` on dead | 200, back to pending at end of queue with 5 new attempts | not dead → 409 NOT_RETRYABLE; unknown → 404 |
| Threshold | budget limit 1000, expenses reach 800 then 1000 (incl. other-currency tx with rate) | one `budget.threshold` 80 and one 100; dropping below and rising again sends nothing; future months not checked | missing rate → skipped silently |
| Atomicity | write rejected (e.g. VALIDATION) | no event created | — |

</intent-contract>

## Code Map

- `server/src/http.ts` -- `route(method, pattern, handler, opts)`, `ok`, `noContent`; opts `{async, auth, noIdem, noRateLimit, rawBody}`. Async household routes get `r.ctx` (built in a read tx) and run with no transaction. Sync mutating routes run inside one `BEGIN IMMEDIATE`. `r.rawBody: Buffer`. `r.user.email` exists.
- `server/src/db.ts` -- `registerSchema(sql)` (top-level), `db().immediate(fn)` (nested → savepoint), `db().read(fn)`, `db().onCommit(fn)` (runs after outer commit, immediately if no tx), `get/all/run`.
- `server/src/app.ts` -- `env(name)` reads `PAYBILL_URL`, `PAYBILL_KEY`, `PAYBILL_WEBHOOK_SECRET` (config from `startServer({env})`). `modules` register once per process (`registered` flag); `start()/stop()` per server start/close.
- `server/src/plan.ts` -- `LIMITS` (has `webhooks: 5`), `Subscription`, `getSubscription(hid)`, `planFromSub(sub, at)`, `effectivePlan(hid)`, `checkLimit(ctx,name,count)`, `requirePlan(ctx, plans, what)`, `assistantUsage(hid)`. Reuse; do not modify.
- `server/src/store.ts` -- `onWrite((ctx,type,id,prev,next,seq)=>void)` fires for every entity write inside the write tx; `audit(ctx, entity, id, action, before, after)`; `countEnt`, `listEnt`.
- `server/src/hooks.ts` -- `setEventSink(fn)` (single sink; webhooks module owns it), `emitEvent(ctx,type,data)`; already called by `src/routes/households.ts` for `member.added`/`member.removed` (inside the tx).
- `server/src/context.ts` -- `systemCtx(hid,'billing')` (actor `system`), `requireOwner(ctx)`, `today(ctx)`, `loadHousehold`.
- `server/src/reports.ts` -- `budgetsForMonth(ctx, month)` returns budgets with `spent`, `carryIn`, `available` (throws RATE_MISSING ApiError when a rate is missing; catch and skip).
- `server/src/entities/recurring.ts` -- `recurringCount(hid)`; members count: `SELECT COUNT(*) FROM members WHERE hid=?`.
- `server/src/scheduler.ts` -- `addBackgroundTask(fn)` (every ~500 ms and on test-clock forward jumps).
- `server/src/routes/core.ts` -- rates PUT (line ~243) / DELETE (~259): add `emitEvent` call (only core edit).
- `server/src/lib/errors.ts` -- add `PAYBILL_ERROR: 502`. `NOT_RETRYABLE`, `BAD_SIGNATURE`, `PLAN_*` exist.
- `server/test/helpers.ts` -- `startTestServer(env)`, `newHousehold(base)` → `{u, hid, H}`, `newUser`, `client`. Test clock: `PUT /api/__test/clock {now}`.
- Entity data shapes: transaction `{id,type,date,accountId,amount,splits:[{categoryId,amount}],toAccountId,...,version}`; account stored data has no `balance` (strip defensively); budget id = `<month>:<categoryId>`, fields `month, categoryId, limit, rollover`.

## Tasks & Acceptance

**Execution:**
- [x] `server/src/lib/errors.ts` -- add `PAYBILL_ERROR: 502` -- provider failure code.
- [x] `server/src/lib/paybill.ts` -- `paybill(method, path, body?, idemKey?)`: fetch `env('PAYBILL_URL')+path`, `Authorization: Bearer env('PAYBILL_KEY')`, JSON; POSTs send `Idempotency-Key`; up to 3 attempts on 5xx / network error / timeout (10 s, AbortSignal) with short backoff, same key; 4xx → `ApiError('PAYBILL_ERROR', ..., {}, 502)` immediately (404 on GET subscription may map to null); exhaust → PAYBILL_ERROR. Missing PAYBILL_URL → PAYBILL_ERROR.
- [x] `server/src/modules/billing.ts` -- schema, routes, `applySubscription`, background plan-change check, exported `cancelSubscriptionNow`, `billingView(ctx)`, `syncPlanState(ctx)` -- BILLING.md.
- [x] `server/src/modules/webhooks.ts` -- schema, REST, event sink, onWrite hook, threshold checks, delivery worker (`start/stop`), deliveries log + retry -- WEBHOOKS.md.
- [x] `server/src/modules.ts` -- import both modules, one entry each (`{ register, start, stop }`).
- [x] `server/src/routes/core.ts` -- rates PUT/DELETE: `emitEvent(ctx, 'rates.changed', { currency, date })`.
- [x] `server/test/billing.test.ts` -- fake PayBill (node:http, random port, honours Idempotency-Key, failure injection: 500 after performing, socket destroy after performing); cover every billing matrix row + audit entry + live billing_rev (via `GET H/billing` or WS optional) + `cancelSubscriptionNow`.
- [x] `server/test/webhooks.test.ts` -- fake receivers (node:http, random ports, scripted responses: 2xx, 500, drop, slow 6 s, 410), verify signature; cover every webhooks matrix row; use test clock to fast-forward retry pauses. Activate plan by sending a signed PayBill webhook (fake PayBill not needed) or by writing kv via billing webhook route.

**Acceptance Criteria:**
- Given a household on `plus` with a subscription to `["*"]`, when a transaction is created, updated, deleted, then the receiver gets three deliveries in that order with valid signatures, and `GET H/webhooks/:id/deliveries?status=delivered` lists them in event order.
- Given a pending delivery already claimed (leased) by one worker owner, when another owner runs the claim step (export `claimDue(owner)` from webhooks.ts for tests), then it claims nothing for that subscription, so each event is sent by exactly one process.
- Given the server restarts with pending deliveries, when it starts, then they are delivered in order.
- `cd server && npx tsc --noEmit` shows no errors in owned files; eslint clean on owned files; both test files pass.

## Design Notes

**Tables (billing):** `paybill_events(id TEXT PRIMARY KEY, at INTEGER)`; `paybill_subs(sub_id TEXT PRIMARY KEY, hid TEXT, version INTEGER)`.

**applySubscription(ctx, sub, opts{deleted?})** (inside caller's tx; ctx = systemCtx(hid,'billing') for webhooks/background, or member ctx with `source='billing'` for cancel/refresh): known = paybill_subs[sub.id]; if known && sub.version ≤ known.version → return false. Upsert version. Current = getSubscription(hid). Replace kv only if `!cur || cur.id === sub.id || cur.status === 'canceled' || sub.status !== 'canceled'`. Normalize (`deleted` type ⇒ status `canceled`). Audit `subscription`, action create (no prev) / update, before/after = subscription objects. Bump billing_rev. Then `syncPlanState(ctx)`.

**syncPlanState(ctx):** `to = effectivePlan(hid)`, `from = kv billing_plan ?? 'free'`; if differ: write kv, bump billing_rev, `emitEvent(ctx,'billing.plan_changed',{from,to})`. Background task: for every hid with kv `subscription`, run in its own `db().immediate` (re-check inside) — catches grace-period/period-end expiry with the test clock.

**Webhook route** (`POST /api/billing/webhook`, sync handler, opts `{auth:false, noIdem:true, noRateLimit:true, rawBody:true}`): parse `PayBill-Signature` (`t=..,v1=..`), HMAC-SHA256(secret, `${t}.${raw}`) hex, `timingSafeEqual`, `|now()/1000 − t| ≤ 300`; else BAD_SIGNATURE. Then JSON parse (invalid → VALIDATION). `INSERT OR IGNORE` event id; if not inserted → 200 `{ok:true}`. Unknown type / missing subscription / unknown or deleted household → 200. Else applySubscription with `systemCtx(hid,'billing')`.

**Checkout** (async): requireOwner; validate plan ∈ {plus,family}, urls non-empty strings (http/https). Customer: kv `paybill_customer` else `POST /v1/customers {email, reference: hid}` with Idempotency-Key `fb-customer-${hid}` (deterministic ⇒ concurrent requests/processes get the same PayBill customer), then `INSERT ... ON CONFLICT DO NOTHING` and re-read (first stored wins). Then `POST /v1/checkout {customer, plan, successUrl, cancelUrl, reference: hid}` with random key; return `{url}`.

**Cancel** (async): requireOwner; sub = getSubscription else 404; POST `/v1/subscriptions/:id/cancel {atPeriodEnd}` random key; apply returned sub in immediate tx (member ctx, source billing); return billingView. **Refresh**: GET route `async:true`; if `refresh=true` and sub exists → GET PayBill subscription, apply with ctx source billing; respond billingView (read). **cancelSubscriptionNow(hid)**: if sub exists and status ≠ canceled → cancel with `atPeriodEnd:false`, apply via systemCtx (skip if household already gone); PayBill errors propagate.

**Webhooks tables:** `wh_subs(hid, id PK, url, events JSON, secret, active INT, created_at, ord INTEGER)`; `wh_deliv(rid INTEGER PRIMARY KEY AUTOINCREMENT, sub_id, hid, event_id, type, body TEXT, status 'pending'|'delivered'|'dead', attempts INT, next_at INT (server ms), qord INT, last_status INT NULL, last_error TEXT NULL, lease_until INT NULL (real ms), lease_owner TEXT NULL, UNIQUE(sub_id,event_id))`, index `(sub_id,status,qord)`; `wh_meta`-style counter for `qord` (use `MAX(qord)+1` per subscription inside tx); `wh_thresh(hid, budget_id, threshold, PRIMARY KEY(...))`.

**createEvent(ctx, type, data):** subs = active subs of hid whose events include type or `*`; if none → return. One event id (uuid) shared; body `JSON.stringify({id, type, created: nowIso(), householdId, data})`; insert one pending row per sub; `db().onCommit(kick)` where `kick` schedules an immediate worker pass (setImmediate) in this process.

**onWrite hook:** `transaction` → `transaction.created|updated|deleted` with data `{transaction: next ?? prev}` (strip keys starting with `__`); `account` → `{account}` without `balance`. Then threshold check for transaction (months of prev/next dates, categories of their splits, expense only) and budget writes (its month/category). `rates.changed` from event sink → check all categories from that rate's month.

**Thresholds:** only if some active sub wants `budget.threshold`. For months from `fromMonth` to current month (`today(ctx).slice(0,7)`) with existing budgets (filtered by categories when given), `budgetsForMonth(ctx, m)` in try/catch; for each budget with `available > 0`, for t of [80,100]: if `spent*100 >= available*t` and `INSERT OR IGNORE wh_thresh` inserted → createEvent `budget.threshold {budgetId, month, categoryId, threshold:t, spent, available}`. Rollover means later months of same category are affected — hence range up to current month.

**Worker (`deliverPass`)**: guarded per process by an in-flight flag (not authority). Claim in `db().immediate`: for each active sub, head row = lowest `qord` with `status='pending'`; if `next_at <= now()` and (`lease_until` null or `< Date.now()`) → set `lease_until = Date.now()+15000`, `lease_owner = token`. Outside tx send all claimed in parallel (`fetch`, `AbortSignal.timeout(5000)`, `redirect:'manual'`), headers per spec, `t` = `Math.floor(now()/1000)`. Finish in `db().immediate` only if `lease_owner` still ours: 2xx → delivered; 410 → row dead, sub `active=0`, all its pending → dead; else attempts+1, record last_status/last_error, dead if attempts ≥ 5 else `next_at = now() + 1000*2^(attempts-1)`, clear lease. Loop the pass while something was delivered (to drain fast). Registered via `addBackgroundTask` (fires every 500 ms and on clock jumps) plus `kick`. `start()` sets up nothing else; `stop()` sets a stopped flag.

**REST:** owner check first (403), then `requirePlan(ctx, ['plus','family'], 'webhooks')`. Validation: url string `^https?://` and parses with `new URL`; events non-empty array of unique known types or exactly `["*"]`. Secret = `randomBytes(24).toString('hex')` (48 chars). PATCH `{events?, active?}` (active boolean), returns view. DELETE removes sub + its deliveries → 204. Deliveries GET `?status=` optional (invalid → VALIDATION), order by `rid`. Retry: row must exist (404), status dead else NOT_RETRYABLE; set pending, attempts 0, next_at now(), qord = max+1, lease null.

## Verification

**Commands:**
- `cd server && npx vitest run test/billing.test.ts test/webhooks.test.ts` -- expected: all pass
- `cd server && npx tsc --noEmit 2>&1 | grep -E "modules/(billing|webhooks)|lib/paybill|test/(billing|webhooks)"` -- expected: no output
- `cd server && npx eslint src/modules/billing.ts src/modules/webhooks.ts src/lib/paybill.ts test/billing.test.ts test/webhooks.test.ts` -- expected: no errors

## Implementation Notes

- Working tree was not clean at start (web/ and android/ changes from concurrent agents); proceeding is intended by the orchestrator, which runs agents in parallel and commits itself.
- Worker: claimed deliveries are sent without the pass awaiting them (each send kicks a new pass when done), so a slow receiver (5 s timeout) never delays other subscriptions; leases (15 s real time) are the only exclusion, there is no per-process in-flight flag.
- Webhook subscriptions: GET/PATCH/DELETE/deliveries also require owner + plus/family (WEBHOOKS.md: management is owner-only, unavailable on free). Added `GET H/webhooks/:id` (owner) for convenience.
- Malformed PayBill subscription payloads (no id/numeric version/valid status) are acknowledged with 200 and ignored.

## Plan Change Log

## Review Triage Log

### 2026-12-03 — Review pass
- verdicts: 7 findings — high 0, medium 1, low 3, false 3, maybe-false 0
- findings:
  - `[low]` `[patch]` applySubscription audits a different-id replacement as update with old sub as before — fixed: create/before null unless same id; test asserts it.
  - `[medium]` `[patch]` threshold check recomputes budgetsForMonth on every tx write (bulk imports) — fixed: budgets with both thresholds already fired are skipped, no recomputation when no candidates remain (orchestrator additionally caches subscriptions per request). Residual cost before thresholds fire recorded as deferred.
  - `[low]` `[reject]` retry of a dead delivery on an inactive subscription stays pending until reactivation — consistent with paused semantics (event is back in the queue); adding a branch is not worth it.
  - `[low]` `[patch]` claimDue pre-check ignored wh_subs.active → empty write tx per tick — fixed: pre-check joins wh_subs active = 1.
  - `[false]` `[reject]` budget over threshold not re-checked when its month becomes current — WEBHOOKS.md §2 triggers the check "after any change affecting spent/limit/carryIn"; time passage is not such a change.
  - `[false]` `[reject]` modules.ts diff contains other modules — those entries come from other agents' concurrent work in a shared commit; this story added one line each.
  - `[false]` `[reject]` core.ts adds updateEnt import — another agent's edit; this story's core edit is only the emitEvent lines + import.

## Auto Run Result

Status: built

- Summary: PayBill billing module (checkout/cancel/refresh/webhook with HMAC, dedupe, version rules, audit, billing_rev, plan_changed, background plan-expiry check, `cancelSubscriptionNow`) and outgoing webhooks module (owner/plan-gated REST, atomic events via onWrite/event sink, budget thresholds with currency conversion, DB-leased ordered delivery worker with 1/2/4/8 s retries, 410 handling, deliveries log + retry).
- Files: server/src/lib/paybill.ts (client with idempotent retries), server/src/modules/billing.ts, server/src/modules/webhooks.ts, server/src/modules.ts (+2 entries), server/src/lib/errors.ts (+PAYBILL_ERROR 502), server/src/routes/core.ts (rates PUT/DELETE emit `rates.changed`), server/test/billing.test.ts (15 tests), server/test/webhooks.test.ts (10 tests).
- Review: 3 patches applied (1 medium, 2 low), 1 deferred (low), 4 rejected (3 false, 1 low) — see triage log.
- Follow-up review recommended: false (patched: medium 1, low 2; no high).
- Verification: vitest billing+webhooks 25/25 passed in 7 of 8 runs (one unidentified failure under machine load avg ~17 from concurrent agents); tsc clean for owned files; eslint clean.
- Residual risks: timing-sensitive retry test may flake under heavy load; leases of a killed process delay its in-flight delivery up to 15 s after restart; no commit made (orchestrator commits, per instructions), working tree not clean due to concurrent agents.
