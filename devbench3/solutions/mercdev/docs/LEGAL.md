# Family Office — юридический консультант (Россия / Франция) и запись к юристу

Консультант **не** заменяет юриста: он отвечает только с опорой на встроенный корпус норм, проверяет ссылки, отказывает в незаконных целях и передаёт сложное юристу. Любой участник может спрашивать и записываться.

## 1. Корпус норм (встроенный; `GET H/legal/norms?jurisdiction=ru|fr` → `[{"id","jurisdiction","title","keywords"}]` по `id`)
| id | jurisdiction | title | keywords |
|---|---|---|---|
| `ru.gk.1111` | ru | ГК РФ ст. 1111. Основания наследования | наследован, наследств, завещан |
| `ru.gk.1118` | ru | ГК РФ ст. 1118. Общие положения о завещании | завещан |
| `ru.gk.1140.1` | ru | ГК РФ ст. 1140.1. Наследственный договор | наследственный, договор |
| `ru.gk.1142` | ru | ГК РФ ст. 1142. Наследники первой очереди | наследник, очеред, дети, супруг |
| `ru.gk.1149` | ru | ГК РФ ст. 1149. Право на обязательную долю в наследстве | обязательн, дол, нетрудоспособн |
| `ru.gk.1154` | ru | ГК РФ ст. 1154. Срок принятия наследства | срок, принят, шесть, месяц |
| `ru.gk.123.20-4` | ru | ГК РФ ст. 123.20-4. Личный фонд (п. 2 — наследственный фонд; ред. 287-ФЗ от 01.07.2021) | фонд, наследственный, личный |
| `ru.nk.207` | ru | НК РФ ст. 207. Налогоплательщики (налоговое резидентство) | резидент, 183, дн |
| `ru.nk.217` | ru | НК РФ ст. 217. Доходы, не подлежащие налогообложению (п. 18 — наследство, п. 18.1 — дарение от членов семьи) | наследств, дарен, освобожд, ндфл |
| `ru.nk.224` | ru | НК РФ ст. 224. Налоговые ставки | ставк, ндфл, прогрессивн |
| `fr.cc.720` | fr | Code civil art. 720. Ouverture des successions | succession, ouverture, domicile, наследств |
| `fr.cc.912` | fr | Code civil art. 912. Réserve héréditaire | réserve, réservataire, héritier, обязательн |
| `fr.cc.913` | fr | Code civil art. 913. Quotité disponible | quotité, disponible, enfant, дол |
| `fr.cc.2011` | fr | Code civil art. 2011. Définition de la fiducie | fiducie, trust, траст |
| `fr.cc.2013` | fr | Code civil art. 2013. Nullité de la fiducie-libéralité | fiducie, libéralité, донац |
| `fr.cgi.4b` | fr | CGI art. 4 B. Domicile fiscal | domicile, résident, resident, резидент |
| `fr.cgi.750ter` | fr | CGI art. 750 ter. Territorialité des droits de mutation à titre gratuit | territorial, donation, succession, дарен |
| `fr.cgi.777` | fr | CGI art. 777. Tarif des droits de mutation à titre gratuit | droits, tarif, barème, налог |
| `fr.cgi.779` | fr | CGI art. 779. Abattements | abattement, вычет |
| `eu.650.21` | fr | Règlement (UE) n° 650/2012 art. 21. Loi applicable : résidence habituelle | loi, applicable, résidence, habituelle, право, применим |
| `eu.650.22` | fr | Règlement (UE) n° 650/2012 art. 22. Choix de loi | choix, nationalité, гражданств |

## 2. `POST H/legal/consultations {"question","jurisdiction"}` → 201 консультация
`question` — 5–2000 символов; `jurisdiction` — `"ru"`, `"fr"` или `null`/нет.
1. **Токены**: вопрос в нижнем регистре, разбитый на последовательности букв/цифр Unicode. Слово «совпадает» с маркером/ключом, если токен **начинается** с него (многословный ключ — его слова идут подряд токенами, каждый по тому же правилу).
2. **Отказ**: есть токен с началом `уклон`, `обнал`, `фиктивн`, `отмыв`, `fraud`, `dissimul`, `blanchi` → `status: "refused"`, LLM не вызывается, `norms: []`.
3. **Юрисдикция** (если не задана): маркеры ru — `росси`, `рф`, `москв`, `russia`, `russie`; fr — `франц`, `france`, `franç`, `french`, `париж`, `paris`. Ровно одна найдена — она; иначе `422 JURISDICTION_REQUIRED` (ничего не сохраняется).
4. **Отбор норм**: нормы выбранной юрисдикции; балл — число её ключей, совпавших с вопросом; берутся не больше 3 с баллом > 0 — по убыванию балла, затем по `id`. Ни одной → `status: "escalated"`, LLM не вызывается.
5. **LLM** (как ASSISTANT.md §1: те же заголовки, переменные и повторы; недоступна → `503 ASSISTANT_UNAVAILABLE`, ничего не сохраняется): без `tools`; `system` содержит юрисдикцию (`ru`/`fr`) и по строке `[<id>] <title>` на каждую отобранную норму; `messages` — один `user` с текстом вопроса.
6. **Ссылки** в ответе — подстроки `[<id>]` (`id` вида `^(ru|fr|eu)\.[a-z0-9.\-]+$`). Не из отобранных → вырезаются из текста ровно как подстрока и перечисляются в `invalidCitations` (уникальные, по первому появлению). `citations` — уникальные отобранные, по первому появлению. Нет ни одной верной → `status: "escalated"`, иначе `"answered"`.
- Консультация: `{"id","question","jurisdiction","status","answer","citations","invalidCitations","norms","disclaimer","createdBy","createdAt"}` — `answer` — текст после вырезания (или `null`, если LLM не вызывалась); `norms` — отобранные `id`; `jurisdiction` — выбранная (у отказа — заданная или определённая, иначе `null`); `disclaimer` — ru: `"Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату."`, fr: `"Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation."`, без юрисдикции — `null`.
- `GET H/legal/consultations` — по порядку создания; `GET H/legal/consultations/{id}`.

## 3. Юристы и запись
`GET H/legal/lawyers` → встроенный список:
- `{"id":"paris-1","name":"Cabinet Paris 1","jurisdiction":"fr","timezone":"Europe/Paris","currency":"EUR","hourlyRate":40000}`
- `{"id":"moscow-1","name":"Адвокатское бюро Москва 1","jurisdiction":"ru","timezone":"Europe/Moscow","currency":"RUB","hourlyRate":1500000}`

Расписание юриста **общее для всех бюджетов**. Рабочее время — пн–пт, 09:00–18:00 по местному времени юриста.
- `GET H/legal/lawyers/{id}/slots?date=YYYY-MM-DD` (местная дата юриста) → `["<ISO UTC>", ...]` — начала свободных 30-минутных слотов 09:00…17:30, не пересекающихся с активными записями и не раньше `now + 24 ч`; в выходные — `[]`.
- `POST H/legal/bookings {"lawyerId","start":"<ISO UTC>","durationMinutes","consultationId"}` → 201: длительность 30–240, кратна 30; `start` — кратен 30 минутам; целиком в рабочем времени одного местного дня → иначе `422 OUTSIDE_HOURS`; `start < now + 24 ч` → `422 TOO_SOON`; пересечение с активной записью этого юриста → `409 SLOT_TAKEN` (при одновременных запросах успешен ровно один); `consultationId` — `null` или консультация этого бюджета той же юрисдикции, что юрист (иначе `VALIDATION`).
- Запись: `{"id","lawyerId","start","end","localStart":"YYYY-MM-DDTHH:MM","timezone","durationMinutes","price","currency","consultationId","status":"booked","cancellationFee":null,"createdBy"}`; `price = round(hourlyRate × durationMinutes / 60)`.
- `POST H/legal/bookings/{id}/cancel` → 200: `status: "canceled"`, `cancellationFee` — 0, если до начала ≥ 48 ч, иначе `round(price / 2)`; уже отменена или началась → `409 INVALID_STATE`. Отменённая запись слот не занимает.
- `GET H/legal/bookings` — записи бюджета по `start`.
