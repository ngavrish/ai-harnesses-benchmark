# Family Office — активы, частные фонды, обязательства

Обозначения и ошибки — как в SERVER.md. Все сущности ниже синхронизируемые (`changes`, sync, live, аудит, `snapshot`, резервные копии), запись — редактор или владелец; удаление со ссылками на сущность → `409 IN_USE`.

## 1. Активы
- `asset`: `{"id","name","kind","entityId","currency","acquiredDate","acquisitionCost","disposedDate","disposalProceeds","commitment","version"}`.
  - `kind` — `real_estate` | `private_fund` | `art` | `vehicle` | `other` (неизменяем); `entityId` — юрлицо (ENTITIES.md) или `null`; `currency` — код валюты (неизменяем); `acquisitionCost` — целое ≥ 0; `disposedDate` — дата ≥ `acquiredDate` или `null`, `disposalProceeds` — целое ≥ 0, задаётся только вместе с `disposedDate` (оба `null` или оба заданы); `commitment` — целое > 0 только у `private_fund`, у остальных `null`.
  - REST: `POST/GET H/assets` (по `name` без учёта регистра, затем id), `GET/PATCH/DELETE H/assets/{id}`. Имя уникально без учёта регистра (`DUPLICATE_NAME`).
- `valuation`: `{"id","assetId","date","value","source","version"}` — оценка актива; `value` — целое ≥ 0, `source` — строка до 100 символов (по умолчанию `""`). На одну дату у актива одна оценка → `409 DUPLICATE`. REST: `POST H/valuations`, `GET H/valuations?assetId=` (по `date`), `PATCH/DELETE H/valuations/{id}` (`assetId` неизменяем).
- **Стоимость актива на дату D** (в валюте актива): 0, если `D < acquiredDate` или (`disposedDate ≠ null` и `D ≥ disposedDate`); иначе — `value` последней оценки с датой ≤ D и ≥ `acquiredDate`, а если такой нет — `acquisitionCost`.
- `GET H/assets/{id}/value?asOf=D` (по умолчанию «сегодня бюджета») → `{"assetId","asOf","currency","value","held":bool,"gain"}`; `gain` = `value − acquisitionCost`, если актив во владении на D, иначе `null`. Для выбывшего (`D ≥ disposedDate`): `value = 0`, `held = false`, `gain = null`, а реализованный результат `disposalProceeds − acquisitionCost` — в поле `realized` (у невыбывших `realized: null`).

## 2. Частные фонды
- `fundflow`: `{"id","assetId","date","type":"call"|"distribution"|"fee","amount","version"}` — только для активов `private_fund` (иначе `VALIDATION`); `amount` — целое > 0; все поля, кроме `amount` и `date`, неизменяемы. REST: `POST H/fundflows`, `GET H/fundflows?assetId=` (по `date`, затем порядок создания), `PATCH/DELETE H/fundflows/{id}`.
- `GET H/assets/{id}/fund?asOf=D` (только `private_fund`, иначе `VALIDATION`) → учитываются потоки с `date ≤ D`:
  - `called` = Σ call, `fees` = Σ fee, `paidIn = called + fees`, `distributed` = Σ distribution, `unfunded = max(0, commitment − called)`, `nav` = стоимость актива на D (§1);
  - `dpi = distributed / paidIn`, `rvpi = nav / paidIn`, `tvpi = (distributed + nav) / paidIn` — строки с ровно 4 знаками после точки (точное деление, округление половины вверх); при `paidIn = 0` — `null`;
  - `irr` — годовая ставка `r`, при которой Σ cf_i / (1+r)^(t_i/365) = 0, где потоки — call и fee со знаком «−», distribution со знаком «+», плюс `nav` со знаком «+» в дату D (если `nav > 0`); `t_i` — дни от даты самого раннего потока. Ищется бисекцией на `[−0.99, 10]` (200 итераций, в двойной точности; функция убывает), результат — строка с 4 знаками после точки (`"0.1234"`, округление половины от нуля). Если на концах отрезка знак суммы одинаковый или потоков меньше двух — `null`.

## 3. Обязательства
- У кредита (LOANS.md) появляются необязательные поля `entityId` (юрлицо или `null`) и `assetId` (актив-залог или `null`). Кредиты — в базовой валюте бюджета.
- **Остаток кредита на дату D**: `principal`, если `D <` даты первой строки графика; иначе `balance` последней строки графика с датой ≤ D.

## 4. Капитал
- Отчёт о капитале (`GET H/reports/networth`) на конец месяца = счета (как раньше) + стоимость всех активов на эту дату (пересчёт в базовую валюту курсом на эту дату, округление по SPEC для каждого актива) − остатки всех кредитов на эту дату.
- Прямая стоимость юрлица (ENTITIES.md §3) включает его активы (точный пересчёт, без промежуточного округления) и вычитает остатки его кредитов.
- PERIODS.md: создание, изменение и удаление оценок и потоков фонда с датой в закрытом диапазоне → `PERIOD_CLOSED`.
