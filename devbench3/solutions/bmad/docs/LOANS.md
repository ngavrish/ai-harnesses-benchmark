# Family Budget — кредиты

## 1. Сущность
Синхронизируемая сущность `loan` (как остальные: `changes`, sync, live, аудит, `snapshot`, резервные копии):
`{"id","name","principal","annualRate","termMonths","firstPaymentDate","extra":[{"date","amount"}],"rateChanges":[{"date","annualRate"}],"version"}`.
- `name` — как у счёта (1–50 символов после обрезки пробелов); `principal` — целое > 0 (центы); `annualRate` — строка `^\d{1,2}(\.\d{1,4})?$` (процент годовых, например `"5.25"`), в ответах — как передана; `termMonths` — целое 1–600; `firstPaymentDate` — дата.
- `extra` — до 100 досрочных платежей `{date, amount > 0}`; `rateChanges` — до 50 изменений ставки с **разными** датами. В ответах оба списка отсортированы по дате (для `extra` с равными датами — в порядке передачи).
- Все поля изменяемы (`PATCH`, sync `update`, поле целиком). REST: `POST H/loans` → 201, `GET H/loans`, `GET H/loans/{id}`, `PATCH H/loans/{id}`, `DELETE H/loans/{id}` → 204; запись — редактор или владелец.

## 2. График
`GET H/loans/{id}/schedule` → 200 `{"payment":<начальный платёж>,"rows":[...],"totalInterest","totalPaid","payoffDate"}`.

Все вычисления — **точные** (рациональные числа), округление — до цента, половина вверх. `r = annualRate / 1200` — месячная ставка. `annuity(B, r, m)` = `B × r × (1+r)^m / ((1+r)^m − 1)` при `r > 0`, `B / m` при `r = 0`, затем округление.

Строка `k` (k = 1, 2, …): дата `d_k` = `firstPaymentDate` плюс `k−1` месяцев (день как у `firstPaymentDate`, но не больше числа дней месяца). Перед расчётом строки — остаток `B` (сначала `principal`), текущая ставка `r` и платёж `A` (сначала `A = annuity(principal, r, termMonths)`; это и есть `payment` ответа).
1. **Изменение ставки**: если есть изменения с датой ≤ `d_k` и (при k > 1) > `d_{k−1}`, берётся ставка самого позднего из них: `r` = она, `A = annuity(B, r, termMonths − k + 1)`.
2. Проценты `I = B × r` (округл.).
3. Если `k = termMonths`: платёж `pay = B + I`, досрочно `ex = 0`, остаток 0.
4. Иначе: `pay = min(A, B + I)`; `B1 = B + I − pay`; досрочно `ex = min(E, B1)`, где `E` — сумма `extra` с датой ≤ `d_k` и (при k > 1) > `d_{k−1}`; остаток `B1 − ex`.
5. Строка: `{"n":k,"date":d_k,"payment":pay,"interest":I,"principal":pay − I,"extra":ex,"balance":<остаток>}`. Остаток 0 → график закончен.

`totalInterest` = Σ `interest`; `totalPaid` = Σ (`payment` + `extra`); `payoffDate` — дата последней строки. Досрочные платежи с датой после последней строки не учитываются.
