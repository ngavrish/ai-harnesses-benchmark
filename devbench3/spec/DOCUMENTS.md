# Family Office — хранилище документов и доступ по юрлицам

Документы не синхронизируются (только REST), в резервную копию не входят. Чтение — любой участник (с учётом §4), запись — редактор/владелец (наблюдатель → 403).

## 1. Документ
`{"id","name","folder","entityId","mime","size","sha256","version","legalHold","createdBy","createdAt","updatedAt"}`.
- `name` — 1–200 символов без `/` и управляющих; `folder` — `"/"` или `"/a/b"` (сегменты 1–50 символов без `/` и управляющих, без завершающего `/`), по умолчанию `"/"`; `entityId` — юрлицо или `null`; `mime` — `^[a-z]+/[a-z0-9.+-]+$`; `legalHold` — по умолчанию `false`.
- Пара (`folder`, `name` без учёта регистра) уникальна → `409 DUPLICATE_NAME`.
- `size` — байт в текущей версии, `sha256` — hex (нижний регистр) текущей версии, `version` — номер текущей версии (с 1). `createdAt`/`updatedAt` — ISO-время UTC.

## 2. Содержимое и версии
- `POST H/documents {"name","folder","entityId","mime","content","legalHold"}` → 201; `content` — base64 (RFC 4648, с выравниванием `=`; иначе `VALIDATION`), после декодирования 1 байт … 5 MiB (5 242 880), больше → `413 TOO_LARGE`, пусто → `VALIDATION`.
- Квота бюджета — 50 MiB (52 428 800) по сумме размеров **всех версий** всех документов; превышение → `413 QUOTA_EXCEEDED` (ничего не сохраняется). Удаление документа освобождает место всех его версий.
- `PUT H/documents/{id}/content {"content","mime"}` (`mime` необязателен — по умолчанию текущий) → 200 документ; новая версия, кроме случая, когда `sha256` совпадает с текущей — тогда ничего не меняется (`version` прежняя).
- `GET H/documents/{id}/content[?version=N]` → 200, тело — байты версии, `Content-Type` — её `mime`, `ETag: "<sha256>"`; `If-None-Match` с тем же значением → 304. Нет версии → 404.
- `GET H/documents/{id}/versions` → `[{"version","size","sha256","mime","createdBy","createdAt"}]` по возрастанию.

## 3. Прочее
- `GET H/documents?folder=&recursive=true&entityId=` — по `folder`, затем `name` в нижнем регистре, затем `id`; `folder` без `recursive` — только эта папка, с `recursive=true` — и вложенные (`/a` включает `/a/b`, но не `/ab`).
- `GET H/documents/{id}`; `PATCH H/documents/{id} {"name","folder","entityId","legalHold"}` — `legalHold` меняет только владелец (иначе `403 FORBIDDEN`).
- `DELETE H/documents/{id}` → 204; при `legalHold: true` → `409 LEGAL_HOLD`. Юрлицо, к которому привязан документ, удалить нельзя → `409 IN_USE`.

## 4. Доступ по юрлицам (дополнение к ACCESS.md)
- `PUT H/members/{userId}/access` принимает также `"entities":"all" | [id юрлица, ...]` (необязательно; не передано — прежнее значение; по умолчанию `"all"`; те же правила проверки, что для `accounts`). Ответ и `GET H/members` содержат `entities`; запись `access` в `changes` — тоже.
- Для участника с ограниченным списком юрлиц документы с `entityId` вне списка и все маршруты книг ACCOUNTING.md (`H/entities/{id}/books|chart|entries|trial-balance|income-statement|close-year|vat|fec`) для юрлиц вне списка ведут себя как для несуществующих (`404 NOT_FOUND`, в списках отсутствуют); документы без `entityId` видны всем. `GET H/consolidation` → `403 FORBIDDEN`. Остальное (юрлица, доли, активы) — без изменений.
