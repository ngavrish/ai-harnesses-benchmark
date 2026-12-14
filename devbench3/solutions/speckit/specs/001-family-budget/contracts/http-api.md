# HTTP API contract

The binding contract is `docs/SERVER.md` plus the endpoint sections of every module document
(BILLING §5, ASSISTANT §2, PLATFORM §1–7, AUDIT §1–3, RULES §1–4, BANKFEED §2–3, SHARED §2–3,
WEBHOOKS §1–4, ACCOUNT §1–4, PERIODS §1–2, QUERY, INVEST §1–4, LOANS §1–2, ACCESS §1–2,
ENTITIES §1–3, ASSETS §1–3, PERFORMANCE, PAYABLES §1–4, FORECAST, TAX §1–3, ACCOUNTING §1–9,
DOCUMENTS §1–4, CALENDAR §1–4, LEGAL §1–3). Error envelope: `{"error":{"code","message",...extra}}`.
External APIs consumed: PayBill (BILLING §3–4), OpenLedger (BANKFEED §1), Anthropic Messages API (ASSISTANT §1).
