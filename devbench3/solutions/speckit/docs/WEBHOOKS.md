# Family Budget — исходящие вебхуки

Бюджет может подписать внешние адреса на события. `H` = `/api/households/:hid`. Управление — только `owner` (иначе 403). Тариф `free` — недоступно (`PLAN_REQUIRED`).

## 1. Подписки
- `POST H/webhooks` `{"url","events":[...]}` → 201 `{"id","url","events","secret","active":true,"createdAt"}` — `url` — `http://` или `https://` (иначе `VALIDATION`); `events` — непустой список из §2 или `["*"]`; `secret` — 32+ случайных символа, показывается только в этом ответе. Не более 5 подписок на бюджет (`PLAN_LIMIT`, `limit: "webhooks"`).
- `GET H/webhooks` (без `secret`), `PATCH H/webhooks/:id` `{events?, active?}`, `DELETE H/webhooks/:id` → 204.

## 2. События
| type | когда | `data` |
|---|---|---|
| `transaction.created` / `.updated` / `.deleted` | любое изменение транзакции любым путём | `{"transaction"}` (после изменения; у deleted — последнее состояние) |
| `account.created` / `.updated` / `.deleted` | — | `{"account"}` (без `balance`) |
| `budget.threshold` | расходы по бюджету месяца впервые достигли 80 % или 100 % `available` (после любого изменения, влияющего на `spent`, `limit` или `carryIn`) | `{"budgetId","month","categoryId","threshold":80|100,"spent","available"}` |
| `member.added` / `.removed` | — | `{"userId","role"}` |
| `billing.plan_changed` | эффективный тариф изменился | `{"from","to"}` |

Порог считается только при `available > 0`: `spent × 100 ≥ available × порог`. `budget.threshold` для одной пары (бюджет, порог) отправляется **один раз**; если расходы опустились ниже порога и снова поднялись — повторно не отправляется. Месяц — только текущий и прошлые месяцы по «сегодня» бюджета.

## 3. Доставка
- `POST <url>`, тело `{"id","type","created","householdId","data"}` (`id` — уникальный id события, `created` — ISO-8601), заголовки `Content-Type: application/json`, `X-Webhook-Id: <id события>`, `X-Webhook-Signature: t=<unix-секунды>,v1=<hex HMAC-SHA256(secret, "<t>.<тело>")>`.
- Успех — ответ 2xx за ≤ 5 с. Иначе — повтор: паузы 1, 2, 4, 8 с (всего ≤ 5 попыток); после пятой неудачи событие становится `dead`.
- **Порядок**: события одной подписки доставляются строго в порядке возникновения: следующее не отправляется, пока предыдущее не доставлено или не стало `dead`. Разные подписки независимы.
- Ответ 410 — подписка сразу становится `active: false`, события ей больше не создаются, ожидающие — `dead`.
- Доставка «не менее одного раза» и переживает перезапуск сервера (в т.ч. `kill -9`): неотправленные события после старта досылаются в том же порядке.
- События создаются атомарно с изменением (изменение без события или событие без изменения недопустимы).

## 4. Журнал доставки
- `GET H/webhooks/:id/deliveries?status=pending|delivered|dead` → `[{"eventId","type","status","attempts","lastStatus","lastError"}]` в порядке событий.
- `POST H/webhooks/:id/deliveries/:eventId/retry` → 200 — только для `dead`: вернуть событие в очередь (5 новых попыток; порядок — в конец очереди подписки). Не `dead` → 409 `NOT_RETRYABLE`.
