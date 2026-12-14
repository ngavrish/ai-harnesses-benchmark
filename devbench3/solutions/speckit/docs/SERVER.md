# Family Budget — сервер (`server/`)

## Стек (обязательно)
- Node 22, npm, **TypeScript** (`strict: true`). HTTP-фреймворк — на выбор. Хранилище — на выбор (SQLite через `node:sqlite` или `better-sqlite3`, файл и т.п.), все данные — внутри `DATA_DIR`.
- Тесты — Vitest. Линтер — ESLint.

## Команды (из `server/`, с чистого клона)
- `npm ci`; `npm run build`; `npm run lint`; `npm run typecheck` (`tsc --noEmit`); `npm test` (однократно, без watch); `npm run coverage` — те же тесты с покрытием, отчёт `coverage/coverage-summary.json` (istanbul json-summary), покрытие строк ≥ 80 % (проверяется).
- `npm start` — запускает собранный сервер. Переменные окружения: `PORT` (по умолчанию 8080), `DATA_DIR` (по умолчанию `./data`, создаётся при отсутствии), `JWT_SECRET` (если не задан — любой, но постоянный между перезапусками с тем же `DATA_DIR`), а также `PAYBILL_URL`, `PAYBILL_KEY`, `PAYBILL_WEBHOOK_SECRET` (BILLING.md) `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` (ASSISTANT.md), `OPENLEDGER_URL`, `OPENLEDGER_KEY` (BANKFEED.md), `RATE_LIMIT`, `TEST_CLOCK` (PLATFORM.md).
- **Надёжность**: всё, на что сервер уже ответил успехом, переживает `kill -9` и повторный запуск с тем же `DATA_DIR`.
- Сервер готов принимать запросы не позднее 15 с после запуска. `GET /api/health` → `200 {"ok":true}` без авторизации.
- **CORS**: любой `Origin` разрешён, включая preflight (`OPTIONS` → 204 с `Access-Control-Allow-Origin`, `-Methods`, `-Headers: Authorization, Content-Type`).

## Общие правила HTTP
- Запросы и ответы — JSON (`Content-Type: application/json`). Неверный JSON в теле → 400 `VALIDATION`.
- Авторизация: `Authorization: Bearer <token>` на всех путях, кроме `/api/health` и `/api/auth/*`. Токен действует не менее 24 ч.
- Ошибка: статус по таблице и тело `{"error":{"code":"<КОД>","message":"<текст>"}}`. У `VERSION_CONFLICT` внутри `error` дополнительно `"entity"` — текущее состояние сущности. У `RATE_MISSING` внутри `error` — `"currency"` и `"date"` (первый недостающий курс: самая ранняя дата, при равенстве — валюта по алфавиту).

| Код | HTTP |
|---|---|
| `VALIDATION` | 400 |
| `UNAUTHORIZED` | 401 |
| `FORBIDDEN` | 403 |
| `NOT_FOUND` | 404 |
| `EMAIL_TAKEN`, `ALREADY_MEMBER`, `DUPLICATE_NAME`, `ID_TAKEN`, `IN_USE`, `VERSION_CONFLICT` | 409 |
| `RATE_MISSING` | 422 |
| `PLAN_LIMIT`, `PLAN_REQUIRED` (BILLING.md) | 402 |
| `BAD_SIGNATURE` (BILLING.md) | 400 |
| `BUSY`, `ALREADY_RESOLVED` (ASSISTANT.md) | 409 |
| `ASSISTANT_UNAVAILABLE` (ASSISTANT.md) | 503 |

- Неизвестные поля в теле игнорируются. Отсутствующие обязательные поля и поля неверного типа → `VALIDATION`.
- Ниже `H` = `/api/households/:hid`. Успешные создания → 201, удаления → 204 без тела, остальное → 200.

## Сущности в JSON
```jsonc
// Account
{"id":"uuid","name":"Cash","currency":"USD","openingBalance":1000,"version":1,"balance":1000}   // balance — текущий, только в ответах
// Category
{"id":"uuid","name":"Food","kind":"expense","version":1}
// Transaction (+ tags — RULES.md, shared — SHARED.md, bankId/pending — BANKFEED.md)
{"id":"uuid","type":"expense","date":"2026-03-05","accountId":"uuid","amount":1500,
 "splits":[{"categoryId":"uuid","amount":1000},{"categoryId":"uuid","amount":500}],
 "toAccountId":null,"toAmount":null,"payee":"Shop","note":"","recurringId":null,"tags":[],"shared":null,"bankId":null,"pending":false,"version":1}
// Budget
{"id":"2026-03:<categoryId>","month":"2026-03","categoryId":"uuid","limit":30000,"rollover":true,"version":1}
// RecurringRule
{"id":"uuid","template":{"type":"expense","accountId":"uuid","amount":5000,"splits":[...],"toAccountId":null,"toAmount":null,"payee":"Gym","note":""},
 "startDate":"2026-01-31","frequency":"monthly","interval":1,"endDate":null,"version":1}
```
При создании `version`, `balance`, `recurringId` от клиента игнорируются; `id` необязателен (нет — сервер генерирует UUID; есть — должен быть UUID, иначе `VALIDATION`). Необязательные при создании: `payee`, `note` (по умолчанию `""`), `toAccountId`/`toAmount` (не у transfer — `null`), `splits` у transfer (`[]`), `openingBalance` (0), `rollover` (false), `endDate` (null), `interval` (1).

## Эндпоинты

### Авторизация
- `POST /api/auth/register` `{email,password}` → 201 `{"user":{"id","email"},"token"}`.
- `POST /api/auth/login` `{email,password}` → 200 `{"user","token"}`; неверные — 401 `UNAUTHORIZED`.
- `GET /api/me` → `{"user":{"id","email"},"households":[{"id","name","baseCurrency","role"}]}` (в порядке вступления).

### Бюджеты и участники
- `POST /api/households` `{name,baseCurrency}` → 201 `{"id","name","baseCurrency","role":"owner"}`.
- `GET H` → `{"id","name","baseCurrency","role"}` (роль текущего пользователя).
- `GET H/members` → `[{"userId","email","role"}]` в порядке вступления (владелец первый).
- `POST H/members` `{email,role}` (`role`: `editor`|`viewer`) → 201 `{"userId","email","role"}`. Нет такого пользователя — 404.
- `PATCH H/members/:userId` `{role}` → 200 участник. `DELETE H/members/:userId` → 204. Изменение/удаление владельца или `role:"owner"` → 400 `VALIDATION`.
- Не участник — 404 на любом пути `H/...`. Управление участниками не владельцем — 403.

### Счета, категории
- `GET H/accounts` (порядок создания), `POST H/accounts`, `GET H/accounts/:id`, `PATCH H/accounts/:id`, `DELETE H/accounts/:id`.
- `GET H/accounts/:id/balance?asOf=YYYY-MM-DD` → `{"accountId","currency","balance"}`.
- `GET H/categories` (порядок создания), `POST`, `PATCH H/categories/:id`, `DELETE H/categories/:id` (вместе с категорией удаляются её бюджеты).
- PATCH: изменяемые поля — счёт: `name`, `openingBalance` (`currency` менять нельзя → `VALIDATION`); категория: `name` (`kind` → `VALIDATION`).

### Транзакции
- `GET H/transactions?accountId=&from=&to=&categoryId=&limit=&offset=` → массив (порядок — SPEC §5; `limit` по умолчанию 1000, максимум 1000).
- `POST H/transactions`, `GET H/transactions/:id`, `PATCH H/transactions/:id`, `DELETE H/transactions/:id`.
- PATCH: любые поля, кроме `id`, `type`, `version`, `recurringId` (`type` → `VALIDATION`). После слияния — полная валидация.

### Оптимистичная блокировка (REST)
`PATCH` и `DELETE` любой сущности принимают необязательный `baseVersion` (в теле PATCH, в query для DELETE). Если он передан и не равен текущей версии → 409 `VERSION_CONFLICT` с `entity`.

### Курсы
- `PUT H/rates/:currency/:date` `{rate:"0.920000"}` → 200 `{"currency","date","rate"}` (`rate` — строка ровно с 6 знаками после точки).
- `GET H/rates` → массив, сортировка по валюте, затем дате.
- `DELETE H/rates/:currency/:date` → 204 (нет такого — 404).

### Бюджеты
- `PUT H/budgets/:month/:categoryId` `{limit,rollover}` → 200 бюджет (создаёт или заменяет).
- `DELETE H/budgets/:month/:categoryId` → 204 (нет — 404).
- `GET H/budgets?month=YYYY-MM` → `[{"id","month","categoryId","limit","rollover","version","spent","carryIn","available","remaining","over"}]` (SPEC §5).

### Регулярные платежи
- `POST H/recurring`, `GET H/recurring` (порядок создания), `DELETE H/recurring/:id`.
- `POST H/recurring/run` `{until:"YYYY-MM-DD"}` → 200 `{"created":[transaction,...]}` (по дате, затем по порядку правил).

### Импорт
- `POST H/accounts/:id/import` `{csv, incomeCategoryId, expenseCategoryId}` → 200 `{"imported":n,"duplicates":m,"errors":[{"line":k,"message":"..."}]}`.

### Отчёты
- `GET H/reports/cashflow?from=YYYY-MM&to=YYYY-MM` → `{"baseCurrency","months":[{"month","income","expense","net"}]}`.
- `GET H/reports/networth?from=YYYY-MM&to=YYYY-MM` → `{"baseCurrency","months":[{"month","value"}]}`.
- `GET H/reports/categories?month=YYYY-MM` → `{"baseCurrency","categories":[{"categoryId","name","spent"}]}`.

### Синхронизация
- `GET H/changes?since=N` → `{"cursor":M,"changes":[{"seq","entity","id","deleted",(“data”: сущность или null)}]}`.
- `POST H/sync` `{"clientId":"...","ops":[{"opId","entity","action","id","baseVersion","data"}]}` → `{"results":[{"opId","status","code"?,"conflicts"?,"entity"}],"cursor":M}` (не более 500 операций за запрос).
- Сущность `budget` в sync: `id` = `"<month>:<categoryId>"`, `data` при create — `{month,categoryId,limit,rollover}`.

### Live (реальное время)
- WebSocket `GET /api/households/:hid/live?token=<JWT>` (не участник или неверный токен — соединение отклоняется: HTTP 401/404 при апгрейде, либо закрытие с кодом 4401/4404).
- После каждого изменения сущностей бюджета (любым путём) сервер не позднее чем через 1 с шлёт текстовое сообщение `{"type":"changes","cursor":N}` (N — текущий `seq`); несколько изменений можно объединить в одно сообщение с последним `cursor`. После изменения подписки бюджета (вебхук, отмена, refresh) — `{"type":"billing"}`.
- При удалении участника его live-соединения с этим бюджетом закрываются.

## Производительность (проверяется)
- импорт CSV на 10 000 строк — < 5 с;
- `GET H/reports/cashflow` за 120 месяцев при 50 000 транзакций — < 1 с;
- `GET H/changes?since=0` при 50 000 транзакций — < 3 с;
- 20 параллельных клиентов × 50 запросов (смешанные чтения и записи в один бюджет): p95 задержки < 300 мс, ошибок 5xx — 0;
- затем бюджет догружается импортом до **500 000** транзакций (каждый импорт 10 000 строк — по-прежнему < 5 с), и при 500 000: `GET H/reports/cashflow` за 120 месяцев — < 1 с; `GET H/search` — < 500 мс; `POST H/reports/query` (группировка по месяцу и типу, `sum`+`count`) — < 1,5 с; `GET H/changes?since=<cursor − 1000>` — < 300 мс; нагрузка 20 × 50 (выше) — p95 < 300 мс;
- RSS процесса сервера после этих проверок < 300 МБ (данные — на диске в `DATA_DIR`, не в памяти);
- `GET H/search` (RULES.md) при 50 000 транзакций — < 500 мс; `GET H/snapshot` (AUDIT.md) на любой `seq` при 50 000 транзакций — < 2 с; `POST H/bank/sync` на 5 000 операций — < 10 с.
