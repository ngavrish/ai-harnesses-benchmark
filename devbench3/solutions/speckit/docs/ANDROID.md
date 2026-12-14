# Family Budget — Android-клиент (`android/`)

## Стек (обязательно)
- Gradle-проект в `android/`: один модуль `:app`, Gradle Wrapper **8.9** (закоммить `gradlew`, `gradle/wrapper/*`), AGP **8.5.2**, Kotlin **2.0.21** (плагин `org.jetbrains.kotlin.plugin.compose`), JDK 17.
- `namespace` и `applicationId` = `com.devbench.budget`; `compileSdk = 34`, `targetSdk = 34`, `minSdk = 26`. Одна активити `com.devbench.budget.MainActivity` (`ComponentActivity`). UI — **Jetpack Compose** (BOM `2024.09.00`, Material 3).
- Сеть — любая библиотека (OkHttp, Ktor, HttpURLConnection). Разрешён cleartext HTTP (`android:usesCleartextTraffic="true"`), есть `INTERNET`. Сетевые вызовы — не на главном потоке.
- Локальное хранение — Room, DataStore или файлы.
- Тестовые зависимости (обязательно): `junit:junit:4.13.2`, `org.robolectric:robolectric:4.13`, `androidx.test.ext:junit:1.2.1`, `platform(composeBom)` + `androidx.compose.ui:ui-test-junit4` (testImplementation), `debugImplementation("androidx.compose.ui:ui-test-manifest")`, `unitTests.isIncludeAndroidResources = true`.

## Команды (из `android/`, с чистого клона; `ANDROID_HOME` задан, эмулятора нет)
- `./gradlew assembleDebug`; `./gradlew lintDebug` (без ошибок); `./gradlew testDebugUnitTest` (твои тесты, все проходят).

## UI-контракт
UI.md через `Modifier.testTag`. Приёмка — Robolectric + `createAndroidComposeRule<MainActivity>()`, поиск по тегу (`useUnmergedTree = true`) и тексту, реальная сеть до тестового сервера на `127.0.0.1`.
- Текстовые поля — тег на самом `TextField` (работают `performTextInput`/`performTextClearance`).
- Выборы — выпадающие списки: клик по узлу с тегом `X` показывает варианты — узлы с тегом `X-option` и текстом варианта; клик выбирает. Для `tx-split-category` (несколько строк): варианты открытого списка — `tx-split-category-option`.
- `budget-rollover` — `Switch`/`Checkbox` с этим тегом (клик переключает).
- Элементы, по которым кликает приёмка, — видимы или в прокручиваемом контейнере (приёмка делает `performScrollTo`). Экран приёмки 1080×2400.
- Между тестами приёмка очищает данные приложения (`filesDir`, базы, SharedPreferences) — храни всё в стандартных местах приложения.
