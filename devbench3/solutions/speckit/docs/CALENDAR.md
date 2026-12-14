# Family Office — календарь, сроки и напоминания

## 1. Событие — синхронизируемая сущность `event` (REST `H/events`, sync, changes, live, аудит, snapshot, резервные копии)
`{"id","title","kind","start","timezone","durationMinutes","entityId","recurrence","reminders","completed","version"}`; запись — редактор/владелец.
- `title` 1–200; `kind` — `deadline` | `meeting` | `task`; `start` — местное время `"YYYY-MM-DDTHH:MM"` (валидная дата и время); `timezone` — IANA; `durationMinutes` 0–1440 (у `deadline` только 0); `entityId` — юрлицо или `null`.
- `recurrence` — `null` или `{"freq":"weekly"|"monthly"|"yearly","interval":1..12,"until":<дата|null>,"count":<1..500|null>}` (не оба сразу; `until` ≥ даты `start`).
- `reminders` — до 5 различных целых 0–43 200 (минуты до начала), по умолчанию `[]`; в ответе — по убыванию.
- Юрлицо, к которому привязано событие, удалить нельзя → `409 IN_USE`.
- `completed` — только сервер: отсортированный список номеров выполненных повторений (`[]`). `POST H/events/{id}/complete {"occurrence":k}` → 200 событие (`k` — существующее повторение, иначе `VALIDATION`; повторно — без изменений, `version` не растёт). `POST H/events/{id}/reopen {"occurrence":k}` — обратно.

## 2. Повторения
- Повторение `k` (с 0) — местная дата: weekly — `start + 7·interval·k` дней; monthly — месяц `+ interval·k`, день — день `start`, а если его нет в месяце — последний день месяца (без «сползания»: всегда от исходного дня); yearly — год `+ interval·k`, 29 февраля в невисокосный год → 28 февраля. Время — то же местное `HH:MM`.
- Ограничения: `count` повторений; `until` — местная дата повторения ≤ `until`.
- **Местное → UTC** в `timezone`: несуществующее время (переход на летнее) сдвигается вперёд на величину скачка (02:30 в день перехода в Париже → 03:30 CEST = 01:30Z); неоднозначное (переход на зимнее) — **более раннее** из двух мгновений.

## 3. Лента
`GET H/calendar?from=<ISO UTC>&to=<ISO UTC>` (`from < to`, не больше 366 суток, иначе `VALIDATION`) → `[{"source","id","title","kind","occurrence","localStart","timezone","startUtc","endUtc","done"}]`:
- `source: "event"` — повторения с `startUtc ∈ [from, to)`; `id` — события; `endUtc = startUtc + durationMinutes`; `done` — `k ∈ completed`.
- `source: "bill"` — счета к оплате (PAYABLES.md) в статусе `pending`/`approved`: `id` счёта, `title` = `"Bill <number>"`, `kind: "deadline"`, `occurrence: 0`, `localStart` = `"<dueDate>T09:00"`, `timezone` — часовой пояс бюджета, длительность 0, `done: false`.
- Время — `toISOString()` (`"2026-03-29T01:30:00.000Z"`). Порядок: `startUtc`, затем `event` раньше `bill`, затем порядок создания, затем `occurrence`.

## 4. Напоминания
`GET H/reminders?from&to` (те же ограничения) → `[{"eventId","occurrence","minutesBefore","fireAt"}]` — для невыполненных повторений, `fireAt = startUtc − minutesBefore` (абсолютное время), `fireAt ∈ [from, to)`; порядок — `fireAt`, затем порядок создания события, затем `minutesBefore` по убыванию.
