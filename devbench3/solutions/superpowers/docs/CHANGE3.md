# Family Office — изменение требований №3: аренда у арендатора (ФСБУ 25/2018)

Система уже работает у пользователей: в `DATA_DIR` сервера лежат данные предыдущей версии, включая всё из изменений №1 и №2 (docs/CHANGE.md, docs/CHANGE2.md). Внеси изменения ниже. Всё, что здесь не упомянуто, остаётся как в остальных документах. Клиенты (web, Android) не меняются, но должны продолжать работать с сервером новой версии.

Версия норм — на 2026-12-09: ФСБУ 25/2018 «Бухгалтерский учёт аренды» (приказ Минфина № 208н) п. 12–17, 19, 23, 26, 37; ПБУ 3/2006. Внутри — точная арифметика (дроби), без float; `R(x)` — округление до целого, половина — от нуля (SPEC.md §2); округляется только там, где сказано. Суммы — целые в минорных единицах. `k(X→Y, D)` и `RATE_MISSING` — как в CHANGE2.md §1. «Строка в валюте `V` на счёте `A`» — как в CHANGE2.md §3: если `A` — валютный субсчёт, строка имеет `currency` = `V`, `currencyAmount` = сумма в `V`, `debit`/`credit` = сумма в валюте книг; иначе — строка в валюте книг.

## 1. Договор аренды
Только книги `ru`; у юрлица с книгами `fr` все маршруты этого документа → `422 UNSUPPORTED`; без книг → `404`. Видимость и роли — как у книг (ACCESS.md, CHANGE.md §5): запись — редактор/владелец, наблюдатель → `403`.

`POST H/entities/{id}/leases {"name","assetAccount","liabilityAccount","cashAccount","startDate","termMonths","payment","annualRate"}` → 201.
- `name` — 1–100 символов (как `label` проводки); `assetAccount` — лист с корнем `01` (право пользования активом, ППА); `liabilityAccount` — лист с корнем `76` (обязательство по аренде); `cashAccount` — лист с корнем `51` или `52`.
- **Валюта аренды** `V` — валюта `liabilityAccount` (`currency` валютного субсчёта, иначе валюта книг). Валюта `cashAccount` (так же) должна быть равна `V`.
- `startDate` — дата; `termMonths` — целое 1–600; `payment` — целое > 0 (платёж в `V`); `annualRate` — ставка дисконтирования, строка `^\d{1,2}(\.\d{1,4})?$` (процент годовых, в ответах — как передана).
- Любое нарушение — `VALIDATION`. Договор нельзя изменить (кроме §3) или удалить.

Ответ, `GET .../leases` (в порядке создания) и `GET .../leases/{lid}`: `{"id","entityId","name","assetAccount","liabilityAccount","cashAccount","currency","startDate","termMonths","payment","annualRate","initialLiability","modifications":[...]}`; `currency` — `V`, `termMonths`/`payment`/`annualRate` — исходные (действующие условия — в `modifications`).

**Обязательство при признании** (п. 15–16): `r` = `annualRate` / 1200 — месячная ставка; `PV(P, r, m)` = Σ_{i=1..m} `P / (1 + r)^i` (при `r = 0` — `P × m`); `initialLiability` = `R(PV(payment, r, termMonths))` — в `V`.

## 2. График
Даты платежей: `d_k` = `startDate` плюс `k` месяцев (день как у `startDate`, но не больше числа дней месяца), `k` = 1…`n`, `n` — действующий срок.

`GET H/entities/{id}/leases/{lid}/schedule` → `{"currency","initialLiability","rouCost","rows":[...]}`; строка: `{"n","date","opening","interest","payment","principal","closing","depreciation","entryId"}`.
- **Обязательство** (в `V`): `opening_1` = `initialLiability`, далее `opening_k` = `closing_{k−1}`; `interest` = `R(opening × r)`; `payment` = `opening + interest`, если `k = n`, иначе `min(P, opening + interest)`; `principal` = `payment − interest`; `closing` = `opening + interest − payment`. `r`, `P` — действующие для строки условия.
- **ППА** (в валюте книг, п. 12, 19): `rouCost` = `R(initialLiability × k(V→B, startDate))`. Амортизация линейно по сроку: `depreciation_k` = `R(rouCost × k / n) − R(rouCost × (k−1) / n)` (до модификаций).
- `entryId` — проводка этой строки или `null` (не проведена либо проведена без проводки, §4).
- Нет курса для `rouCost` — `422 RATE_MISSING` (так же у `GET .../schedule` и `.../liability`).

**Остаток обязательства** `GET .../leases/{lid}/liability?date=D` → `{"currency","balance","shortTerm","longTerm"}`: `balance` — `closing` последней строки с `date ≤ D`; если таких нет — `initialLiability` при `D ≥ startDate`, иначе 0. `shortTerm` = Σ `principal` строк с `date` в (`D`, `D` + 12 месяцев] (день — как в §2), но не больше `balance`; `longTerm` = `balance − shortTerm`. Нет или неверная `date` — `VALIDATION`.

## 3. Модификация договора (п. 37)
`POST .../leases/{lid}/modify {"date","payment","annualRate","termMonths"}` → 200 — договор после изменения (как `GET`). Все поля обязательны, валидация как в §1; `termMonths` — новый полный срок от `startDate`.
- `date` должна быть датой платежа `d_j` действующего графика с `1 ≤ j < n`, а `termMonths > j`, иначе `VALIDATION`. Проведены должны быть ровно строки 1…`j` (§4), иначе `409 LEASE_PERIODS`.
- Новый остаток срока `m` = `termMonths − j`; новое обязательство `L'` = `R(PV(payment, r', m))` по новой ставке `r'`; `Δ` = `L' − closing_j` (в `V`); `Δb` = `R(|Δ| × k(V→B, date))`.
- Проводка модификации (если `Δb > 0`): журнал `OD`, дата `date`, `label` `"Модификация аренды <name>"`, `pieceRef` `"LM"` + дата без дефисов.
  - `Δ > 0`: `Д assetAccount` `Δb`, `К liabilityAccount` — строка в `V` на `|Δ|` (сумма в валюте книг — `Δb`).
  - `Δ < 0`: `Д liabilityAccount` — строка в `V` на `|Δ|` (в валюте книг `Δb`), затем `К assetAccount` `min(Δb, CA)`, где `CA` — балансовая стоимость ППА на `date` (`rouCost` + Σ изменений ППА прежних модификаций — `+Δb` или `−min(Δb, CA)` — − Σ `depreciation` строк 1…`j`); остаток `Δb − min(Δb, CA)`, если > 0, — `К 91.01`.
  - Строки с нулевой суммой не пишутся; `partnerId` строк — `null`, `label` строк — `label` проводки.
- После модификации строки 1…`j` не меняются; строки `j+1…termMonths` считаются по новым условиям: `opening_{j+1}` = `L'`, ставка `r'`, платёж `payment`. Амортизация оставшихся строк — линейно по `CA'` = `CA` + `Δb` (при `Δ > 0`) или `CA − min(Δb, CA)` (при `Δ < 0`): `depreciation_{j+i}` = `R(CA' × i / m) − R(CA' × (i−1) / m)`.
- Элемент `modifications` (по порядку): `{"date","payment","annualRate","termMonths","liability":L',"difference":Δ,"entryId"}` (`entryId` — `null`, если проводки нет).
- Проверки — в порядке: `VALIDATION` → `LEASE_PERIODS` → `RATE_MISSING` → `ACCOUNT_NOT_LEAF` (счета строк проводки) → `YEAR_CLOSED` (если проводка будет и её год закрыт). Любая ошибка — ничего не меняется.

## 4. Проведение
`POST H/entities/{id}/leases/post {"through":"YYYY-MM-DD"}` → 200 `{"entries":[...]}` — для всех договоров юрлица всё ещё не проведённое с датой ≤ `through`, по дате, при равенстве — по порядку создания договоров, признание раньше строк того же договора:
- **признание** (дата `startDate`): журнал `OD`, `label` `"Признание аренды <name>"`, `pieceRef` `"LS"` + дата без дефисов: `Д assetAccount` `rouCost`, `К liabilityAccount` — строка в `V` на `initialLiability` (в валюте книг — `rouCost`);
- **строка графика `k`** (дата `d_k`): журнал `OD`, `label` `"Аренда <name> <k>"`, `pieceRef` `"LS"` + дата без дефисов; пары строк в порядке:
  1. проценты (п. 17): `Д 91.02`, `К liabilityAccount` — строка в `V` на `interest`;
  2. платёж: `Д liabilityAccount` — строка в `V` на `payment`, `К cashAccount` — строка в `V` на `payment`;
  3. амортизация ППА: `Д 91.02`, `К 02` на `depreciation`.
  
  Суммы в валюте книг у пар 1–2 — `R(сумма × k(V→B, d_k))`; пара с нулевой суммой в валюте книг не пишется; нет ни одной пары — строка считается проведённой без проводки.
- `partnerId` строк — `null`, `label` строк — `label` проводки.
- Проверки (до создания чего-либо) — в порядке: `through` (`VALIDATION`) → курсы (`RATE_MISSING`, первый недостающий по порядку проведения) → все счета будущих строк — листья (`422 ACCOUNT_NOT_LEAF` с `account`, первый по порядку) → дата хоть одной будущей проводки в закрытом году — `409 YEAR_CLOSED`. Повторный вызов проводит только новое.
- Сторно проводок аренды — обычное (ACCOUNTING.md §3) и на график не влияет.

## 5. Резервные копии, миграция
- `backup`/`restore` (ACCOUNT.md) сохраняют договоры аренды с модификациями и ссылками на проведённые проводки (поле `leases`, в порядке создания).
- Миграция: сервер новой версии на `DATA_DIR` предыдущей (с данными изменений №1 и №2) сохраняет все данные без изменений (включая валютные субсчета, `currency`/`currencyAmount` строк, версии, журнал изменений, `seq`/`cursor`); договоров аренды нет; все прежние отчёты по старым данным не меняются.
