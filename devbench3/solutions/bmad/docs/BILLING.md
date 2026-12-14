# Family Budget — подписки (интеграция с PayBill)

Подписка принадлежит бюджету (Household). Платёжный провайдер — **PayBill** (внешний сервис; его API описан ниже). Сервер — клиент PayBill и получатель его вебхуков.

## 1. Тарифы и лимиты

| Тариф | участников (вкл. владельца) | счетов | регулярных правил | строк импорта за раз | сообщений ассистенту в месяц |
|---|---|---|---|---|---|
| `free` | 2 | 5 | 2 | 500 | — (ассистент недоступен) |
| `plus` | 5 | ∞ | ∞ | 10 000 | 50 |
| `family` | 10 | ∞ | ∞ | 10 000 | 500 |

- Новый бюджет — `free`.
- Превышение лимита при **создании** (участника, счёта — любым путём, включая sync; правила; импорт с бóльшим числом строк данных) → `PLAN_LIMIT` (HTTP 402), тело ошибки содержит `"limit"` (имя лимита: `members` | `accounts` | `recurring` | `importRows` | `assistantMessages`) и `"max"`. Ассистент на `free` → `PLAN_REQUIRED` (402).
- Считаются только существующие сущности (удалённые не считаются).
- Понижение тарифа не удаляет данные: всё уже созданное остаётся и работает, блокируется только создание сверх лимита.
- Месяц для лимита ассистента — календарный месяц UTC.

## 2. Эффективный тариф
Из состояния подписки (последнего известного серверу) в момент запроса:
- нет подписки, `status = canceled`, или `cancelAtPeriodEnd = true` и `currentPeriodEnd` уже прошёл → `free`;
- `status = active` → `plan` подписки;
- `status = past_due` → `plan` подписки, если с `pastDueSince` прошло ≤ 7 суток (льготный период), иначе `free`.

## 3. API PayBill (для сервера)
Базовый адрес — `PAYBILL_URL`, ключ — `PAYBILL_KEY` (`Authorization: Bearer <ключ>`), JSON.
- `POST /v1/customers` `{email, reference}` → `{id, email, reference}`.
- `POST /v1/checkout` `{customer, plan, successUrl, cancelUrl, reference}` → `{id, url}` — страница оплаты для пользователя.
- `GET /v1/subscriptions/:id` → подписка.
- `POST /v1/subscriptions/:id/cancel` `{atPeriodEnd}` → подписка.
- Подписка: `{id, customer, plan, status: "active"|"past_due"|"canceled", currentPeriodEnd (ISO-8601), cancelAtPeriodEnd, pastDueSince (ISO-8601|null), reference, version}`. `version` растёт с каждым изменением подписки у провайдера.
- PayBill иногда отвечает 5xx или обрывает соединение, **уже выполнив** операцию. Все `POST` повторяй (до 3 попыток) с заголовком `Idempotency-Key` — одинаковым для повторов одной логической операции. Двух покупателей PayBill для одного бюджета быть не должно.

## 4. Вебхуки
PayBill шлёт `POST /api/billing/webhook` (без авторизации Bearer) с телом события и заголовком `PayBill-Signature: t=<unix-секунды>,v1=<hex HMAC-SHA256(PAYBILL_WEBHOOK_SECRET, "<t>.<сырое тело>")>`.
- Подпись неверна, отсутствует, или `t` отличается от времени сервера больше чем на 300 с → 400 `BAD_SIGNATURE`, ничего не меняется.
- Событие: `{id, type, created, data: {subscription}}`; типы: `subscription.created`, `subscription.updated`, `subscription.deleted`. Неизвестный тип → 200, игнор.
- Доставка «не менее одного раза», порядок не гарантирован: повтор события с тем же `id` → 200 без изменений; событие с `subscription.version` ≤ уже известной серверу версии этой подписки → 200 без изменений.
- Бюджет определяется по `subscription.reference` (= id бюджета, сервер передаёт его при checkout); неизвестный → 200, игнор.
- Успешно обработанное событие → 200 (тело любое).

## 5. Эндпоинты сервера (`H` = `/api/households/:hid`)
- `GET H/billing[?refresh=true]` → `{"plan","status","currentPeriodEnd","cancelAtPeriodEnd","subscriptionId","usage":{"members","accounts","recurring","assistantMessages"},"limits":{...те же ключи...,"importRows"}}`. `plan` — эффективный тариф; `status` — статус подписки или `"none"`; в `limits` бесконечность — `null`. `refresh=true` — сначала запросить подписку у PayBill (`GET /v1/subscriptions/:id`) и применить её по тем же правилам версий (на случай потерянных вебхуков). Видят все участники.
- `POST H/billing/checkout` `{plan:"plus"|"family", successUrl, cancelUrl}` → `{"url"}` — только владелец (иначе 403). Создаёт покупателя PayBill при первом обращении (один на бюджет, `reference` = id бюджета) и сессию оплаты.
- `POST H/billing/cancel` `{atPeriodEnd: bool}` → как `GET H/billing` — только владелец; нет подписки → 404.
- `PAYBILL_URL`, `PAYBILL_KEY`, `PAYBILL_WEBHOOK_SECRET` — переменные окружения сервера.
