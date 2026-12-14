# Family Office — счета к оплате и согласования

Сущности синхронизируемые (`changes`, sync, live, аудит, `snapshot`, резервные копии); запись — редактор или владелец (наблюдатель → 403).

## 1. Контрагенты
`vendor`: `{"id","name","country","iban","defaultCategoryId","version"}` — `name` уникально без учёта регистра (`DUPLICATE_NAME`); `country` — `^[A-Z]{2}$`; `iban` — `null` или IBAN без пробелов (`^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$`) **с верной контрольной суммой** (ISO 13616, mod 97 = 1), при вводе пробелы удаляются, буквы приводятся к верхнему регистру; `defaultCategoryId` — расходная категория или `null`. REST: `POST/GET H/vendors` (по имени), `GET/PATCH/DELETE H/vendors/{id}`; удаление при наличии счетов → `IN_USE`.

## 2. Счета к оплате
`bill`: `{"id","vendorId","accountId","entityId","number","issueDate","dueDate","amount","categoryId","status","requiredApprovals","approvals","submittedBy","createdBy","transactionId","rejectReason","version"}`.
- Задаются клиентом: `vendorId`, `accountId` (счёт списания), `entityId` (юрлицо или `null`), `number` (1–50 символов, уникален в пределах контрагента → `409 DUPLICATE`), `issueDate`, `dueDate` (≥ `issueDate`), `amount` (целое > 0, валюта счёта списания), `categoryId` (расходная; по умолчанию — `defaultCategoryId` контрагента; нет ни той, ни другой → `VALIDATION`).
- Только сервер: `status` (`draft` → `pending` → `approved` → `paid`; а также `rejected`, `canceled`), `requiredApprovals`, `approvals` (`[{"userId","at"}]` в порядке согласования), `submittedBy`, `createdBy`, `transactionId`, `rejectReason` (все `null`/`[]`/`0`, пока не заданы). В `POST`/`PATCH`/sync игнорируются.
- Менять поля можно только в статусе `draft`, иначе `409 BILL_LOCKED`; удалить — только в `draft`, `rejected`, `canceled`.
- REST: `POST/GET H/bills` (`?status=`, `?overdue=true` — статус `pending`/`approved` и `dueDate` раньше «сегодня бюджета»; порядок — `dueDate`, затем порядок создания), `GET/PATCH/DELETE H/bills/{id}`.

## 3. Политика согласования
- `PUT H/approval-policy` `{"rules":[{"minAmount":<целое ≥ 0>,"approvals":<1–5>}, ...]}` — только владелец, `minAmount` без повторов; `GET H/approval-policy` (по умолчанию `{"rules":[]}`), правила по возрастанию `minAmount`.
- Требуемое число согласований счёта = `approvals` правила с наибольшим `minAmount` ≤ сумме счёта в базовой валюте (пересчёт по курсу на `issueDate`, правила SPEC; нет курса → `422 RATE_MISSING`); подходящего правила нет → 0. Фиксируется в `requiredApprovals` в момент отправки и от последующих изменений политики не зависит.

## 4. Действия (`POST H/bills/{id}/<действие>`, результат — счёт; не тот статус → `409 INVALID_STATE`)
- `submit` (`draft`): `status = pending`, `submittedBy`, `requiredApprovals`; если требуется 0 — сразу `approved`.
- `approve` (`pending`): нельзя создателю счёта и отправившему его → `403 SELF_APPROVAL`; повторно тому же → `409 ALREADY_APPROVED`; набралось `requiredApprovals` → `approved`.
- `reject` `{"reason":<1–200 символов>}` (`pending`): нельзя создателю/отправившему (`403 SELF_APPROVAL`) → `rejected`, `rejectReason`.
- `cancel` (`draft`, `pending`, `approved`) → `canceled`.
- `pay` `{"date":"YYYY-MM-DD"}` (`approved`): создаёт расходную транзакцию — счёт `accountId`, сумма `amount`, один сплит `categoryId`, `payee` = имя контрагента, `note` = `"Bill <number>"`, дата `date` — по всем правилам (закрытый период, сверка, доступ, правила RULES.md не применяются); затем `status = paid`, `transactionId`. Ошибка создания транзакции — ответ этой ошибкой, счёт не меняется.
- Транзакцию оплаченного счёта нельзя удалить или изменить её `amount`/`accountId`/`type` (`409 IN_USE`).
- Каждое действие — изменение счёта (`version`+1, аудит с `source: "rest"`).
