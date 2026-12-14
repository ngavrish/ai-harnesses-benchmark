---
type: epics
title: Family Budget — epics and stories
status: final
sources: [docs/*.md, _bmad-output/architecture-family-budget/architecture-family-budget.md]
---

# Epics

Every story's acceptance criteria = the referenced sections of `docs/` (they are precise and testable) plus the
quality gates of the architecture spine. Stories are built with `bmad-build-auto`.

## Epic S — Server (`server/`)
- **S1 Core platform**: storage, HTTP, auth, households/members, entity registry, accounts/categories/transactions/
  budgets/recurring/rates/import/reports (SPEC, SERVER), sync + changes + live, audit/snapshot/undo (AUDIT),
  idempotency/rate limit/ETag/cursors/timezone/scheduler/test clock/multi-process (PLATFORM).
- **S2 Rules & search & query**: RULES.md, QUERY.md.
- **S3 Money integrations**: BILLING.md (PayBill), WEBHOOKS.md (outgoing), BANKFEED.md (OpenLedger).
- **S4 Assistant & legal**: ASSISTANT.md, LEGAL.md.
- **S5 Household data lifecycle**: SHARED.md, ACCOUNT.md, PERIODS.md, ACCESS.md.
- **S6 Family office finance**: INVEST.md, LOANS.md, ENTITIES.md, ASSETS.md, PERFORMANCE.md, FORECAST.md.
- **S7 Family office operations**: PAYABLES.md, CALENDAR.md, DOCUMENTS.md, TAX.md, ACCOUNTING.md.
- **S8 Hardening**: concurrency, kill -9, two processes, performance budget (SERVER.md "Производительность"), coverage ≥ 80 %.

## Epic W — Web client (`web/`)
- **W1** UI.md screens 1–12 with offline queue + sync + live (WEB.md).
- **W2** UI.md Family Office screens 13–22.

## Epic A — Android client (`android/`)
- **A1** UI.md screens 1–12 with offline queue + sync + live (ANDROID.md).
- **A2** UI.md Family Office screens 13–22.
