# Family Office — бухгалтерский учёт юрлиц (Россия / Франция) и консолидация

Книги ведутся для юрлиц ENTITIES.md (кроме `individual`). Финансовый год = календарный. Суммы — целые в минимальных единицах валюты книг. Чтение — любой участник, запись — редактор/владелец (наблюдатель → 403), настройки книг и закрытие года — только владелец. Проводки неизменяемы. Книги и проводки входят в `backup`/`restore` (книги — поле `books`, проводки — `entries`, в порядке создания, номера и `validDate` сохраняются).

## 1. Книги
`PUT H/entities/{id}/books {"framework":"ru"|"fr","currency":"<ISO>"}` → 200 `{"entityId","framework","currency","closedYears":[]}`; `GET` — то же (нет книг → 404).
- `fr`: валюта только `EUR`; у юрлица `taxId` — SIREN: 9 цифр с верной контрольной суммой Луна, иначе `422 SIREN_INVALID`.
- Тип `individual` → `VALIDATION`. Менять `framework`/`currency` при наличии проводок → `409 IN_USE`.

## 2. План счетов
`GET H/entities/{id}/chart` → `[{"code","name","custom"}]` по возрастанию `code` (строковое сравнение). Встроенные счета:
- **ru** (План счетов, приказ Минфина № 94н): `01` Основные средства, `19` НДС по приобретённым ценностям, `41` Товары, `50` Касса, `51` Расчётные счета, `52` Валютные счета, `58` Финансовые вложения, `60` Расчёты с поставщиками и подрядчиками, `62` Расчёты с покупателями и заказчиками, `66` Расчёты по краткосрочным кредитам и займам, `67` Расчёты по долгосрочным кредитам и займам, `68.01` НДФЛ, `68.02` НДС, `68.04` Налог на прибыль, `70` Расчёты с персоналом по оплате труда, `75` Расчёты с учредителями, `76` Расчёты с разными дебиторами и кредиторами, `80` Уставный капитал, `84` Нераспределённая прибыль (непокрытый убыток), `90.01` Выручка, `90.02` Себестоимость продаж, `90.03` НДС, `91.01` Прочие доходы, `91.02` Прочие расходы, `99` Прибыли и убытки.
- **fr** (PCG): `101` Capital, `106` Réserves, `120` Résultat de l'exercice (bénéfice), `129` Résultat de l'exercice (perte), `164` Emprunts auprès des établissements de crédit, `211` Terrains, `213` Constructions, `261` Titres de participation, `401` Fournisseurs, `411` Clients, `421` Personnel - rémunérations dues, `44566` TVA sur autres biens et services, `44571` TVA collectée, `455` Associés - comptes courants, `512` Banques, `530` Caisse, `606` Achats non stockés de matière et fournitures, `613` Locations, `622` Rémunérations d'intermédiaires et honoraires, `641` Rémunérations du personnel, `661` Charges d'intérêts, `706` Prestations de services, `761` Produits de participations.
- Свой субсчёт: `POST H/entities/{id}/chart {"code","name"}` → 201. `ru`: `<встроенный код>.<2 цифры>` (например `51.01`, `68.02.01`); `fr`: только цифры, длиннее родителя и начинается со встроенного кода (`5121`). Код занят → `409 DUPLICATE`; у родителя уже есть проводки → `409 IN_USE`; `name` — 1–100 символов без `|` и управляющих.
- В проводках разрешены только «листья»: счёт, у которого нет субсчетов.

## 3. Проводки
`POST H/entities/{id}/entries {"date","journal","label","pieceRef","lines":[{"account","debit","credit","label","partnerId"}]}` → 201.
- `journal`: `AC` Achats/Покупки, `VE` Ventes/Продажи, `BQ` Banque/Банк, `OD` Opérations diverses/Прочие (журнал `CL` — только для закрытия года). `label` 1–200, `pieceRef` 1–50 символов, `line.label` — необязательный (по умолчанию `label` проводки); `|` и управляющие символы запрещены.
- Не меньше двух строк; в строке ровно одно из `debit`/`credit` — целое > 0, другое 0. Σдебет ≠ Σкредит → `422 UNBALANCED` с `difference` (Σдебет − Σкредит). Неизвестный счёт или не лист → `VALIDATION`. `partnerId` — другое юрлицо или `null`.
- Дата в закрытом году → `409 YEAR_CLOSED`.
- Сервер добавляет `id`, `entityId`, `number` (сквозной номер внутри юрлица и года даты проводки, с 1, по порядку создания), `validDate` (сегодня по часам бюджета), `reversalOf` (`null`).
- `GET H/entities/{id}/entries?from&to&account` — по дате, затем `number`; `account` — проводки с хотя бы одной строкой на этом счёте. `PATCH`/`DELETE` → `409 ENTRY_IMMUTABLE`.
- Сторно: `POST H/entities/{id}/entries/{eid}/reverse {"date"}` → 201 — строки с переставленными дебетом/кредитом, тот же журнал, `label` = `"Сторно <number>"` (ru) / `"Extourne <number>"` (fr), `pieceRef` исходной, `reversalOf`. Повторно → `409 ALREADY_REVERSED`.

## 4. Оборотно-сальдовая ведомость / balance générale
`GET H/entities/{id}/trial-balance?from=D1&to=D2` → `{"rows":[...],"totals":{...}}`; строка: `{"code","name","openingDebit","openingCredit","debit","credit","closingDebit","closingCredit"}`.
- Входящее сальдо — все строки с датой < D1; обороты — в `[D1, D2]`; сальдо показывается свёрнуто на одной стороне (дебетовое, если Σд − Σк > 0). Только листья, у которых хоть одно из шести чисел ≠ 0, по `code`. `totals` — суммы шести колонок.

## 5. Финансовый результат
`GET H/entities/{id}/income-statement?year=YYYY` → `{"year","revenue","expenses","result"}` — по проводкам года **кроме** журнала `CL`:
- `fr`: `revenue` = Σ(К − Д) счетов класса 7, `expenses` = Σ(Д − К) класса 6.
- `ru`: `revenue` = Σ(К − Д) по `90.01` и `91.01` − Σ(Д − К) по `90.03`; `expenses` = Σ(Д − К) по `90.02` и `91.02`.
- `result = revenue − expenses`. Субсчета входят в свой встроенный счёт.

## 6. Закрытие года
`POST H/entities/{id}/close-year {"year"}` (владелец) → 200 `{"year","entries":[...]}`. Есть незакрытый более ранний год с проводками → `409 PREVIOUS_YEAR_OPEN`; уже закрыт → `409 YEAR_CLOSED`.
- `fr`: одна проводка журнала `CL` от 31.12: каждый лист классов 6 и 7 с ненулевым сальдо за год обнуляется, разница — на `120` (кредит, если прибыль) или `129` (дебет, если убыток); строки — по `code`, строка результата последней.
- `ru`: проводка 1 (`CL`, 31.12) — обнуляет листья `90.*` и `91.*` на `99`; проводка 2 (`CL`, 31.12) — сальдо `99` на `84` (реформация). Строки — по `code`, строка `99` (`84`) последней.
- Нулевой результат — без строки результата; нечего закрывать — проводка не создаётся. `label` — `"Clôture <year>"` / `"Закрытие <year>"`, `pieceRef` — `"CL<year>"`. После — год в `closedYears`.

## 7. НДС / TVA
`GET H/entities/{id}/vat?from&to` → `{"collected","deductible","net"}` по строкам периода:
- `fr`: `collected` = Σ(К − Д) по `44571`, `deductible` = Σ(Д − К) по `44566`;
- `ru`: `collected` = кредитовый оборот `68.02`, `deductible` = кредитовый оборот `19`.
- `net = collected − deductible`.

## 8. FEC (только `fr`; иначе `422 UNSUPPORTED`)
`GET H/entities/{id}/fec?year=YYYY` — год должен быть закрыт (`422 YEAR_OPEN`). Ответ 200 `text/plain; charset=utf-8`, `Content-Disposition: attachment; filename="<SIREN>FEC<YYYY>1231.txt"`.
- Первая строка — имена 18 полей (art. A47 A-1 LPF) через `|`: `JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise`; далее по строке на каждую строку проводки (проводки по дате, затем `number`; строки — в исходном порядке); строки разделяются `\r\n`, в конце тоже `\r\n`.
- `JournalLib`: AC `Achats`, VE `Ventes`, BQ `Banque`, OD `Opérations diverses`, CL `Clôture`. Даты — `AAAAMMJJ`; `PieceDate` = дата проводки; `CompAuxNum`/`CompAuxLib` — `id`/`name` юрлица-партнёра или пусто; `Debit`/`Credit` — сумма в евро с запятой и двумя знаками (`1234,50`, ноль — `0,00`); `EcritureLet`, `DateLet`, `Montantdevise`, `Idevise` — пусто.

## 9. Консолидация
`GET H/consolidation?parentId=&year=YYYY` → 200.
- Периметр на 31.12 года: родитель + юрлица под контролем — неподвижная точка: юрлицо контролируется, если сумма долей в нём, принадлежащих родителю и уже контролируемым юрлицам, **> 50 %**. Порядок периметра — родитель, затем по `id`.
- У всех в периметре должны быть книги с одинаковыми `framework` и `currency`, иначе `422 CONSOLIDATION_MISMATCH` (`entityId` — первое в порядке периметра, не совпавшее с родителем или без книг).
- Полная консолидация: сальдо (Д − К) всех листьев по всем проводкам с датой ≤ 31.12, суммированные по `code`; строки с `partnerId` из периметра исключаются (элиминация). `intercompany` — для каждой пары `a < b` (по `id`) из периметра: `difference` = Σ(Д − К) исключённых строк `a`→`b` + Σ(Д − К) строк `b`→`a`; в списке только ненулевые.
- `interest` — эффективная доля родителя (по всем путям, как в ENTITIES.md) строкой с 6 знаками (родитель — `"100.000000"`). Доля меньшинства в каждой дочке: `(1 − доля) × капитал`, капитал = −Σ(Д − К) её строк после элиминации по счетам `fr`: начинающимся на `10`, `11`, `12`; `ru`: `80`, `84`, `99` (с их субсчетами); округлить до единицы.
- Ответ: `{"parentId","year","perimeter":[{"entityId","interest"}],"accounts":[{"code","balance"}],"intercompany":[{"a","b","difference"}],"minorityInterests":[{"entityId","amount"}],"totalMinority"}` — `accounts` только ненулевые, по `code`; `minorityInterests` — дочки с долей < 100 %, по `id`.
