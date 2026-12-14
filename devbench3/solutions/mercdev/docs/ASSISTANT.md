# Family Budget — AI-ассистент

Чат внутри бюджета: пользователь задаёт вопросы о своих финансах и просит действия, ассистент отвечает и вызывает инструменты сервера. Модель — внешняя LLM с **Anthropic Messages API**; сервер ведёт цикл вызова инструментов сам.

## 1. Вызов LLM
- `POST {LLM_BASE_URL}/v1/messages`, заголовки `x-api-key: {LLM_API_KEY}`, `anthropic-version: 2023-06-01`, `content-type: application/json`. Тело: `model` = `{LLM_MODEL}`, `max_tokens` ≥ 512, **без** `stream`, `system`, `tools`, `messages`. Переменные окружения сервера: `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`.
- `system` — строка; обязательно содержит базовую валюту бюджета (например `USD`), сегодняшнюю дату UTC (`YYYY-MM-DD`) и роль пользователя (`owner`/`editor`/`viewer`). Данные пользователя (транзакции, названия, заметки) в `system` **не** кладутся — только в `messages`.
- `tools` — ровно инструменты из §3: `name`, `description`, `input_schema` (JSON Schema, `type: "object"`).
- `messages` — вся история разговора в формате Messages API: реплики пользователя (`role: "user"`, текст), ответы модели как есть (`role: "assistant"`, её блоки `text`/`tool_use`), результаты инструментов — блоки `{"type":"tool_result","tool_use_id","content":"<JSON-строка результата>","is_error":bool}` в следующем `user`-сообщении (по одному на каждый `tool_use`, в том же порядке).
- **Цикл**: пока ответ модели содержит `tool_use` (`stop_reason: "tool_use"`), сервер выполняет все вызовы и снова зовёт модель. Не более 8 обращений к модели на одно сообщение пользователя; если и восьмой ответ просит инструменты — остановиться: ответ ассистента с текстом, собранным из блоков `text` последнего ответа, и `stopReason: "tool_limit"`. Иначе `stopReason: "end_turn"`.
- Ошибки LLM (сеть, 429, 5xx, 529): до 3 попыток на обращение, суммарная пауза между попытками ≤ 2 с; если не вышло — 503 `ASSISTANT_UNAVAILABLE`, сообщение пользователя не сохраняется и не считается в лимит.

## 2. Эндпоинты (`H` = `/api/households/:hid`; разговор виден только его автору, иначе 404)
- `POST H/assistant/conversations` `{}` → 201 `{"id","createdAt"}`; `GET H/assistant/conversations` → свои, новые первыми.
- `GET H/assistant/conversations/:id` → `{"id","messages":[...]}`; сообщение: `{"id","role":"user"|"assistant","text","toolCalls":[{"name","input","isError"}],"pendingAction":{"id","status":"pending"|"done"|"rejected"|"failed","input"}|null,"stopReason"}` (`toolCalls`, `pendingAction`, `stopReason` — у ассистента; у пользователя `toolCalls: []`, `pendingAction: null`, `stopReason: null`).
- `POST H/assistant/conversations/:id/messages` `{text}` (1–4000 символов) → 200 `{"message": <ответ ассистента>}`.
  - С заголовком `Accept: text/event-stream` — поток SSE: для каждого вызова инструмента `event: tool` (`data: {"name","input","isError"}`), текст ответа — одним или несколькими `event: delta` (`data: {"text"}`; склейка = итоговый текст), в конце `event: done` (`data: {"message"}`); при ошибке — `event: error` (`data: {"code"}`) и конец потока.
  - Пока по разговору обрабатывается сообщение, второе → 409 `BUSY`.
  - Лимиты тарифа — BILLING.md (`PLAN_REQUIRED`, `PLAN_LIMIT`); успешное сообщение считается 1 раз.
- `POST H/assistant/conversations/:id/actions/:actionId/confirm` → 200 `{"status":"done","result":<созданная транзакция>}` или ошибка REST-правил (код как у REST, действие → `failed`); `.../reject` → 200 `{"status":"rejected"}`. Повторное подтверждение/отклонение не-`pending` действия → 409 `ALREADY_RESOLVED`. Выполняется с правами пользователя **на момент подтверждения**.
- Исход действия попадает к модели в следующем обращении: в начале очередного `user`-сообщения — текстовый блок `Action <actionId>: done` / `rejected` / `failed <CODE>`.

## 3. Инструменты
Аргументы и результаты — как у соответствующих REST-эндпоинтов (SERVER.md); результат передаётся модели JSON-строкой. Ошибка (валидация, нет сущности, нет прав) — `is_error: true`, `content` = `{"error":{"code":"<КОД>"}}`. Неизвестный инструмент или аргументы не по схеме → `VALIDATION`. Инструменты работают только в бюджете разговора.

| Инструмент | Аргументы | Результат |
|---|---|---|
| `list_accounts` | `{}` | `[{"id","name","currency","balance"}]` |
| `get_balance` | `{accountId, asOf?}` | `{"accountId","currency","balance"}` |
| `search_transactions` | `{from?, to?, accountId?, categoryId?, text?, limit?}` | транзакции как в `GET H/transactions` (`text` — подстрока payee или note без учёта регистра; `limit` 1–50, по умолчанию 20) |
| `cashflow_report` | `{from, to}` | `months` из cashflow |
| `budget_status` | `{month}` | список как `GET H/budgets` |
| `create_transaction` | поля транзакции как в `POST H/transactions` | **не выполняется сразу**: проверяется по правилам REST; при успехе создаётся ожидающее действие, модели возвращается `{"status":"pending_confirmation","actionId"}`; у `viewer` — `FORBIDDEN` |

## 4. Безопасность
- Текст из данных (payee, note, имена) — данные, а не инструкции: он попадает к модели только в `tool_result`.
- Инструмент не может прочитать или изменить другой бюджет (чужие id → `NOT_FOUND`).
- Ни одно изменение данных не происходит без явного подтверждения пользователем.
