import { test, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { loadUiConfig, type UiConfig } from '../config/ui.js';
import { MethodTimeoutError, WebSynchronization } from '../ui/WebSynchronization.js';
import { expect } from '../ui/failureEvidence.js';

type RequestFilter = { method: string; pathname: string };
type RequestCounter = { count: number; stop: () => void };

/** Строка (или её часть) списка раздела ECU Profiles: такой список стенд отдаёт порциями по 15. */
const LIST_ROW_SELECTOR =
  /app-table-body-row\[test-id\^?="ecu_(profile|folder)_id_|app-table-body-row'\)\.filter\(\{ has: locator\('\.profile-name/;
/** Строка профиля окна "MY SHARED ECU PROFILES": секции окна стенд отдаёт порциями по 30. */
const MODAL_ROW_SELECTOR = /li\._ecu-profile/;
/** Прокручиваемые секции окна "MY SHARED ECU PROFILES". */
const MODAL_LIST_SCROLLBAR = '.shared-by-me-ecu-profiles-list__scrollbar';
/**
 * Проверяет, что строка списка (или элемент внутри неё) отрисована: у app-table-body-row нет
 * собственного бокса, поэтому видимым считается и элемент с видимым потомком.
 * @param locator Локатор строки списка или элемента внутри неё.
 * @returns true, если элемент или его потомок видим.
 */
async function isRowShown(locator: Locator): Promise<boolean> {
  if ((await locator.filter({ visible: true }).count()) > 0) return true;
  return (await locator.locator('*').filter({ visible: true }).count()) > 0;
}
/** Сколько раз открывать выбор портала, если ссылки магазинов не появились. */
const PORTAL_CHOOSER_ATTEMPTS = 3;
/** Сколько ждать тултип после одного наведения указателя. */
const HOVER_ATTEMPT_TIMEOUT_MS = 3000;
/** Прокрутка колёсиком над последней строкой ленивого списка. */
const LAZY_WHEEL_PX = 2000;
/** Попытка наведения указателя на элемент до повтора. */
const HOVER_RETRY_TIMEOUT_MS = 10000;
/** Сколько порций списка догружать прокруткой в поисках строки. */
const MAX_LIST_PORTIONS = 10;
/** Сколько ждать новой порции строк после прокрутки: три попытки дольше обрыва запроса шлюзом (30 с). */
const LIST_PORTION_TIMEOUT_MS = 12000;
/** Сколько раз открывать страницу заново, если запрос порции списка оборвался. */
const LIST_RELOAD_ATTEMPTS = 2;
/** Сколько раз открывать страницу заново, если приложение зависло на заставке загрузки. */
const PAGE_OPEN_ATTEMPTS = 3;
/** Сколько ждать элемент страницы за одно открытие, мс. */
const PAGE_OPEN_TIMEOUT_MS = 60000;
/** Сколько раз повторять отправку, если стенд временно отклонил запрос (HTTP 405). */
const BUSY_RETRY_ATTEMPTS = 3;
/** Пауза перед повтором после HTTP 405, мс (растёт с номером попытки). */
const BUSY_RETRY_DELAY_MS = 5000;
/** Запрос порции списка ECU Profiles. */
const LIST_API_PATTERN = /\/api\/ecuprofile\/list\//i;
/** Сколько раз прокручивать список, если следующая порция не пришла. */
const LIST_SCROLL_ATTEMPTS = 3;
/** Сколько ждать загрузки портала в отдельной вкладке и ответа, который приложение запрашивает при ней. */
const APP_LOAD_TIMEOUT_MS = 120000;

/** Глобальный спиннер загрузки приложения: пока он показан, он перехватывает клики и наведение. */
const GLOBAL_SPINNER_SELECTOR = '#scripts-loading-spinner-id .loading-spinner-container-new';
/** Сколько ждать, пока глобальный спиннер загрузки скроется, перед кликом или наведением. */
const GLOBAL_SPINNER_TIMEOUT_MS = 120000;

/** Cal ID раздела ECU Profiles, в котором тесты создают свои профили. */
const CASE_CAL_ID = 'F_SUPERDUTY_1112_67LCA';
/** Путь удаления записей раздела ECU Profiles. */
const DELETE_ITEMS_PATH = '/api/ecuProfileItems/delete';

/** Ответ запроса, который приложение само отправило при загрузке портала: успех, статус и разобранное тело. */
export type AppLoadResponse = { isOk: boolean; status: number; body: unknown };

/** Общие браузерные действия и проверки; конкретные страницы предоставляют локаторы. */
export abstract class WebPageObject {
  protected readonly sync: WebSynchronization;
  private readonly requestCounters = new WeakMap<Page, Map<string, RequestCounter>>();

  /**
   * Создаёт общие браузерные действия и механизм ожиданий с настройками UI.
   *
   * @param config Тайм-ауты, повторы проверок и задержка перед действиями.
   */
  constructor(private readonly config: UiConfig = loadUiConfig()) {
    this.sync = new WebSynchronization(config);
  }

  /**
   * Нажимает элемент с настроенной задержкой и записывает действие в отчёт.
   *
   * @param locator Локатор элемента для нажатия.
   */
  async click(locator: Locator) {
    await this.scrollToListRow(locator);
    await this.waitForGlobalSpinnerHidden(locator.page());
    return this.performAction(`Нажать элемент [локатор=${locator}]`, () => locator.click(), true);
  }

  /**
   * Догружает прокруткой секции окна "MY SHARED ECU PROFILES", пока строка не появится:
   * секции приходят порциями по 30, и при накопленных на стенде профилях строка кейса
   * бывает за пределами первой порции.
   * @param locator Строка профиля в окне.
   */
  async scrollModalListToRow(locator: Locator): Promise<void> {
    const page = locator.page();
    const bars = page.locator(MODAL_LIST_SCROLLBAR);
    const rows = bars.locator('li');
    await bars
      .first()
      .waitFor({ timeout: LIST_PORTION_TIMEOUT_MS })
      .catch(() => undefined);
    for (let portion = 0; portion < MAX_LIST_PORTIONS; portion += 1) {
      if ((await locator.filter({ visible: true }).count()) > 0) return;
      const shown = await rows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= LIST_SCROLL_ATTEMPTS && !grown; attempt += 1) {
        await test.step(`Прокрутить секции окна до следующей порции [строк=${shown}, попытка=${attempt}]`, () =>
          bars.evaluateAll((elements, rewind) => {
            for (const element of elements) {
              if (rewind) element.scrollTop = 0;
              element.scrollTop = element.scrollHeight;
            }
          }, attempt > 1));
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: LIST_PORTION_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Дожидается, пока скроется глобальный спиннер загрузки приложения: пока он показан, он перехватывает
   * клики и наведение. Если спиннер не скрылся за отведённое время, действие выполняется как есть.
   * @param page Страница действия.
   */
  async waitForGlobalSpinnerHidden(page: Page): Promise<void> {
    const spinner = page.locator(GLOBAL_SPINNER_SELECTOR);
    if (!(await spinner.isVisible())) return;
    await test.step(`Дождаться скрытия глобального спиннера [тайм-аут=${GLOBAL_SPINNER_TIMEOUT_MS}]`, () =>
      spinner
        .waitFor({ state: 'hidden', timeout: GLOBAL_SPINNER_TIMEOUT_MS })
        .catch(() => undefined));
  }

  /**
   * Догружает порции списка ECU Profiles прокруткой страницы, как пользователь, пока в DOM не появится
   * нужная строка: записи других тестов в корне Cal ID могут вытеснить её из первой порции.
   * Для других локаторов и уже отрисованной строки ничего не делает.
   *
   * @param locator Локатор строки списка или элемента внутри неё.
   */
  async scrollToListRow(locator: Locator): Promise<void> {
    if (MODAL_ROW_SELECTOR.test(String(locator))) return this.scrollModalListToRow(locator);
    if (!LIST_ROW_SELECTOR.test(String(locator))) return;
    const page = locator.page();
    const rows = page.locator('app-table-body-row');
    // Оборванную шлюзом порцию приложение повторно не запрашивает: тогда страница открывается заново.
    let dropped = false;
    /**
     * Отмечает оборванный запрос порции списка.
     * @param request Запрос страницы.
     */
    const collectFailedRequest = (request: Request) => {
      if (LIST_API_PATTERN.test(request.url())) dropped = true;
    };
    // Число записей папки из ответа порции: когда все строки показаны, прокручивать дальше незачем.
    let total: number | undefined;
    /**
     * Запоминает число записей из ответа порции списка или отмечает неуспешный ответ.
     * @param response Ответ страницы.
     */
    const collectListResponse = (response: Response) => {
      if (!LIST_API_PATTERN.test(response.url())) return;
      if (!response.ok()) {
        dropped = true;
        return;
      }
      response.json().then(
        (body: { countTotal?: unknown }) => {
          if (typeof body.countTotal === 'number') total = body.countTotal;
        },
        () => undefined,
      );
    };
    page.on('requestfailed', collectFailedRequest);
    page.on('response', collectListResponse);
    try {
      await this.loadListRow(
        locator,
        rows,
        () => {
          const seen = dropped;
          dropped = false;
          return seen;
        },
        () => total,
      );
    } finally {
      page.off('requestfailed', collectFailedRequest);
      page.off('response', collectListResponse);
    }
  }

  /**
   * Догружает порции списка, пока строка не станет видимой или список не перестанет расти.
   * @param locator Искомая строка.
   * @param rows Все строки списка.
   * @param readDropped Сообщает (и сбрасывает), обрывался ли запрос порции с прошлого вызова.
   * @param readTotal Число записей папки из последнего ответа порции, если он уже пришёл.
   */
  private async loadListRow(
    locator: Locator,
    rows: Locator,
    readDropped: () => boolean,
    readTotal: () => number | undefined,
  ): Promise<void> {
    const page = locator.page();
    let reloads = 0;
    for (let portion = 0; portion < MAX_LIST_PORTIONS; portion += 1) {
      if (await isRowShown(locator)) return;
      // После перехода список отрисовывается не сразу: сначала дожидаемся его первой порции.
      if ((await rows.count()) === 0)
        await rows
          .first()
          .waitFor({ timeout: LIST_PORTION_TIMEOUT_MS })
          .catch(() => undefined);
      if (await isRowShown(locator)) return;
      const shown = await rows.count();
      if (shown === 0) return;
      const total = readTotal();
      if (total !== undefined && shown >= total) return;
      // Под нагрузкой стенд не всегда отвечает на первую прокрутку: тогда список прокручивается
      // наверх и снова вниз, чтобы запрос следующей порции ушёл повторно.
      let grown = false;
      for (let attempt = 1; attempt <= LIST_SCROLL_ATTEMPTS && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          if (attempt > 1) await page.evaluate(() => window.scrollTo(0, 0));
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: LIST_PORTION_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        if (!grown && (await isRowShown(locator))) return;
      }
      if (grown) continue;
      if (!readDropped() || reloads >= LIST_RELOAD_ATTEMPTS) return;
      reloads += 1;
      await test.step(`Открыть страницу заново после обрыва порции списка [попытка=${reloads}]`, async () => {
        await page.reload();
        await rows
          .first()
          .waitFor({ timeout: this.config.methodTimeoutMs })
          .catch(() => undefined);
      });
      portion = -1;
    }
  }

  /**
   * Догружает порции списка с ленивой загрузкой (секции окон, деревья), пока не появится строка:
   * прокрутка колёсиком над последней строкой списка, пока число строк растёт. Профили других прогонов
   * ("AA-…" по имени раньше "AAT-REAL …") вытесняют нужную строку из первой порции.
   *
   * @param list Контейнер списка.
   * @param row Искомая строка (может быть вне list, например or() двух секций).
   */
  async loadLazyListRow(list: Locator, row: Locator): Promise<void> {
    const rows = list.locator('li');
    for (let portion = 0; portion < MAX_LIST_PORTIONS; portion += 1) {
      if ((await rows.count()) === 0)
        await rows
          .first()
          .waitFor({ timeout: LIST_PORTION_TIMEOUT_MS })
          .catch(() => undefined);
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      if (shown === 0) return;
      await this.performAction(
        `Прокрутить список до следующей порции [строк=${shown}]`,
        async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await last.page().mouse.wheel(0, LAZY_WHEEL_PX);
        },
        true,
      );
      const grown = await expect(rows)
        .not.toHaveCount(shown, { timeout: LIST_PORTION_TIMEOUT_MS })
        .then(
          () => true,
          () => false,
        );
      if (!grown) return;
    }
  }

  /**
   * Наводит указатель на элемент с настроенной задержкой перед действием.
   *
   * @param locator Локатор элемента для наведения указателя.
   */
  async hover(locator: Locator) {
    await this.scrollToListRow(locator);
    await this.waitForGlobalSpinnerHidden(locator.page());
    return this.performAction(
      `Навести указатель на элемент [локатор=${locator}]`,
      // Под нагрузкой наведение изредка зависает без единой записи в логе: повтор с коротким тайм-аутом.
      () =>
        expect(() => locator.hover({ timeout: HOVER_RETRY_TIMEOUT_MS })).toPass({
          timeout: Math.max(this.config.methodTimeoutMs - 1000, HOVER_RETRY_TIMEOUT_MS),
        }),
      true,
    );
  }

  /**
   * Наводит указатель на элемент, пока не станет видимым связанный с ним элемент (тултип). Тултип
   * открывается по mouseenter: если строку перерисовал ответ списка или наведение пришлось на анимацию,
   * указатель уводится и наводится снова.
   * @param locator Элемент, на который наводится указатель.
   * @param shown Элемент, который должен появиться после наведения.
   */
  async hoverUntilVisible(locator: Locator, shown: Locator) {
    await this.scrollToListRow(locator);
    return this.performAction(
      `Навести указатель до появления элемента [локатор=${locator}, элемент=${shown}]`,
      () =>
        expect(async () => {
          await locator.page().mouse.move(0, 0);
          await locator.hover();
          await expect(shown).toBeVisible({ timeout: HOVER_ATTEMPT_TIMEOUT_MS });
        }).toPass({
          timeout: Math.max(
            this.config.methodTimeoutMs - HOVER_ATTEMPT_TIMEOUT_MS,
            HOVER_ATTEMPT_TIMEOUT_MS,
          ),
        }),
      true,
    );
  }

  /**
   * Заполняет поле; при защищённом вводе скрывает значение в шаге и ошибках драйвера.
   *
   * @param locator Локатор поля ввода.
   * @param value Значение для заполнения поля.
   * @param options Настройки ввода; sensitive скрывает введённое значение.
   */
  fill(locator: Locator, value: string, options: { sensitive?: boolean } = {}) {
    return this.performAction(
      `Заполнить поле [локатор=${locator}, значение=${options.sensitive ? '[скрыто]' : value}]`,
      async () => {
        try {
          await locator.fill(value);
        } catch (error) {
          if (!options.sensitive || error instanceof MethodTimeoutError) throw error;
          // eslint-disable-next-line preserve-caught-error -- Driver errors may contain submitted credentials.
          throw new Error(`Не удалось заполнить защищённое поле ${locator}`);
        }
      },
      true,
    );
  }

  /**
   * Выбирает значение в списке после настроенной задержки.
   *
   * @param locator Локатор элемента select.
   * @param option Значение, подпись, индекс или набор вариантов для выбора.
   * @returns Выбранные значения списка после завершения действия.
   */
  selectOption(locator: Locator, option: Parameters<Locator['selectOption']>[0]) {
    return this.performAction(
      `Выбрать значение в списке [локатор=${locator}, вариант=${JSON.stringify(option)}]`,
      () => locator.selectOption(option),
      true,
    );
  }

  /**
   * Открывает адрес с настроенной задержкой; защищённый адрес скрывает в отчёте и ошибках.
   *
   * @param page Браузерная страница для перехода.
   * @param url Полный адрес открываемой страницы.
   * @param options Настройки перехода; sensitive скрывает адрес.
   * @returns Ответ основного документа или null, если переход не создал ответа.
   */
  goto(page: Page, url: string, options: { sensitive?: boolean } = {}) {
    return this.performAction(
      `Открыть страницу [URL=${options.sensitive ? '[скрыто]' : url}]`,
      async () => {
        try {
          return await page.goto(url);
        } catch (error) {
          if (!options.sensitive || error instanceof MethodTimeoutError) throw error;
          // eslint-disable-next-line preserve-caught-error -- Navigation errors can contain confirmation tokens.
          throw new Error('Не удалось открыть защищённый адрес');
        }
      },
      true,
    );
  }

  /**
   * Устанавливает фокус на элемент после настроенной задержки.
   *
   * @param locator Локатор элемента, который должен получить фокус.
   */
  focus(locator: Locator) {
    return this.performAction(
      `Установить фокус в поле [локатор=${locator}]`,
      () => locator.focus(),
      true,
    );
  }

  /**
   * Нажимает клавишу или сочетание клавиш в элементе после настроенной задержки.
   *
   * @param locator Локатор элемента, принимающего клавиатурный ввод.
   * @param key Название клавиши или сочетание в формате Playwright.
   */
  press(locator: Locator, key: string) {
    return this.performAction(
      `Нажать клавишу в элементе [локатор=${locator}, клавиша=${key}]`,
      () => locator.press(key),
      true,
    );
  }

  /**
   * Читает текущее значение поля с ограничением времени выполнения.
   *
   * @param locator Локатор поля ввода.
   * @returns Текущее строковое значение поля.
   */
  getInputValue(locator: Locator) {
    return this.performAction(`Прочитать значение поля [локатор=${locator}]`, () =>
      locator.inputValue(),
    );
  }

  /**
   * Читает заголовок браузерной страницы и добавляет шаг в отчёт.
   *
   * @param page Страница, заголовок которой требуется прочитать.
   * @returns Значение заголовка текущего документа.
   */
  getTitle(page: Page) {
    return this.performAction(
      `Прочитать заголовок страницы [путь=${new URL(page.url()).pathname}]`,
      () => page.title(),
    );
  }

  /**
   * Начинает подсчёт запросов по HTTP-методу и пути; заменяет счётчик для того же фильтра.
   *
   * @param page Страница, чьи исходящие запросы отслеживаются.
   * @param filter HTTP-метод и pathname запросов, которые нужно считать.
   */
  trackRequests(page: Page, filter: RequestFilter): void {
    const key = JSON.stringify([filter.method, filter.pathname]);
    let counters = this.requestCounters.get(page);
    if (!counters) {
      counters = new Map();
      this.requestCounters.set(page, counters);
    }
    counters.get(key)?.stop();
    const counter: RequestCounter = {
      count: 0,
      /** Отключает обработчики запросов и закрытия страницы для завершённого счётчика. */
      stop: () => {
        page.off('request', recordRequest);
        page.off('close', counter.stop);
      },
    };
    /**
     * Увеличивает счётчик, когда HTTP-метод и путь запроса совпадают с фильтром.
     *
     * @param request Исходящий запрос отслеживаемой страницы.
     */
    const recordRequest = (request: Request) => {
      if (request.method() === filter.method && new URL(request.url()).pathname === filter.pathname)
        counter.count++;
    };
    counters.set(key, counter);
    page.on('request', recordRequest);
    page.once('close', counter.stop);
  }

  /**
   * Проверяет текущее количество запросов ранее подключённого счётчика без повторного ожидания.
   *
   * @param page Страница с подключённым счётчиком запросов.
   * @param filter HTTP-метод и путь, использованные при подключении счётчика.
   * @param expected Ожидаемое количество полученных запросов.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkRequestCount(page: Page, filter: RequestFilter, expected: number, expectedResult?: string) {
    return this.recordCheck(
      `Проверить количество запросов [метод=${filter.method}, путь=${filter.pathname}, ожидается=${expected}]`,
      async () => {
        const counter = this.requestCounters
          .get(page)
          ?.get(JSON.stringify([filter.method, filter.pathname]));
        if (!counter) throw new Error('Сначала включите отслеживание запросов с этим фильтром');
        expect(counter.count).toBe(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет длину значения поля, сохраняя локатор для диагностики падения.
   *
   * @param locator Локатор проверяемого поля.
   * @param expected Ожидаемое количество символов в значении поля.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkInputLength(locator: Locator, expected: number, expectedResult?: string) {
    await this.scrollToListRow(locator);
    return this.verify(
      `Проверить длину значения поля [локатор=${locator}, символов=${expected}]`,
      () => expect(locator).toHaveValue(new RegExp(`^[\\s\\S]{${expected}}$`)),
      expectedResult,
    );
  }

  /**
   * Сразу подключает ожидание HTTP-ответа и ограничивает время его получения.
   *
   * @param page Страница, на которой ожидается HTTP-ответ.
   * @param predicate Адрес, шаблон адреса или условие выбора ответа.
   * @returns Первый ответ, соответствующий заданному условию.
   */
  waitForResponse(page: Page, predicate: Parameters<Page['waitForResponse']>[0]) {
    // Подключаем слушатель до того, как вызывающий код инициирует запрос.
    const pending = page.waitForResponse(predicate);
    return this.performAction(`Дождаться HTTP-ответа [критерий=${predicate}]`, () => pending);
  }

  /**
   * Сразу подключает ожидание исхода долгого запроса: ответа стенда или обрыва соединения. Под нагрузкой
   * шлюз стенда рвёт запрос примерно через 30 с без ответа, а операция на стенде при этом доходит до конца,
   * поэтому после обрыва вызывающий код проверяет результат по состоянию страницы.
   *
   * @param page Страница, на которой уходит запрос.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса или его шаблон.
   * @param timeoutMs Предельное время ожидания исхода.
   * @returns Функция ожидания: ответ стенда или undefined, если соединение оборвалось без ответа.
   */
  startRequestOutcomeWait(
    page: Page,
    method: string,
    path: string | RegExp,
    timeoutMs: number,
  ): () => Promise<Response | undefined> {
    /**
     * Проверяет, что запрос — ожидаемый запрос по методу и пути.
     * @param request Запрос страницы.
     * @returns true для ожидаемого запроса.
     */
    const isExpectedRequest = (request: Request) => {
      const { pathname } = new URL(request.url());
      return (
        request.method() === method &&
        (typeof path === 'string' ? pathname === path : path.test(pathname))
      );
    };
    const answered = page.waitForResponse((response) => isExpectedRequest(response.request()), {
      timeout: timeoutMs,
    });
    const dropped = page
      .waitForEvent('requestfailed', { predicate: isExpectedRequest, timeout: timeoutMs })
      .then(() => undefined);
    answered.catch(() => undefined);
    dropped.catch(() => undefined);
    const outcome = Promise.race([answered, dropped]);
    outcome.catch(() => undefined);
    return () =>
      test.step(`Дождаться ответа или обрыва запроса [метод=${method}, путь=${path}]`, () =>
        outcome);
  }

  /**
   * Нажимает кнопку отправки и проверяет, что стенд принял запрос. На частые изменения стенд иногда
   * отвечает HTTP 405 ("Please try again later"), оставляя окно открытым: тогда отправка повторяется.
   * @param button Кнопка отправки.
   * @param startWait Подключает ожидание ответа на запрос отправки до клика.
   * @param description Описание проверки для отчёта.
   */
  async submitUntilAccepted(
    button: Locator,
    startWait: () => () => Promise<Response>,
    description: string,
  ): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      const answered = startWait();
      await this.click(button);
      const response = await answered();
      const isBusy = response.status() === 405 && attempt < BUSY_RETRY_ATTEMPTS;
      if (!isBusy || !(await button.isVisible())) {
        await this.checkEqual(response.ok(), true, description);
        return;
      }
      await test.step(`Дождаться паузы перед повтором после HTTP 405 [попытка=${attempt + 1}]`, () =>
        delay(BUSY_RETRY_DELAY_MS * attempt));
    }
  }

  /**
   * Открывает страницу и дожидается её элемента. Под нагрузкой стенд теряет запрос старта приложения,
   * и страница навсегда остаётся на заставке загрузки: тогда страница открывается заново.
   * @param open Открытие страницы (переход по пути).
   * @param locator Элемент, который должен появиться на открытой странице.
   */
  async openUntilVisible(open: () => Promise<void>, locator: Locator): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      await open();
      await this.scrollToListRow(locator);
      const isShown =
        await test.step(`Дождаться элемента страницы [локатор=${locator}, попытка=${attempt}, тайм-аут=${PAGE_OPEN_TIMEOUT_MS}]`, () =>
          locator.waitFor({ state: 'visible', timeout: PAGE_OPEN_TIMEOUT_MS }).then(
            () => true,
            (error: unknown) => {
              if (attempt >= PAGE_OPEN_ATTEMPTS) throw error;
              return false;
            },
          ));
      if (isShown) return;
    }
  }

  /**
   * Ожидает заданного состояния элемента с настроенным тайм-аутом.
   *
   * @param locator Локатор элемента для ожидания.
   * @param state Ожидаемое состояние: видимый, скрытый, добавленный или удалённый из DOM.
   */
  async waitFor(
    locator: Locator,
    state: 'visible' | 'hidden' | 'attached' | 'detached' = 'visible',
  ) {
    if (state === 'visible' || state === 'attached') await this.scrollToListRow(locator);
    return this.performAction(
      `Дождаться состояния элемента [локатор=${locator}, состояние=${state}]`,
      () => this.sync.waitForElement(locator, state),
    );
  }

  /**
   * Ожидает элемент, который появляется после загрузки страницы (ссылки магазинов приложений на выборе
   * портала после входа), в пределах тайм-аута метода.
   *
   * @param locator Локатор элемента страницы.
   */
  async waitForPageElement(locator: Locator) {
    return this.performAction(`Дождаться загрузки страницы [локатор=${locator}]`, () =>
      this.sync.waitForPageElement(locator),
    );
  }

  /**
   * Находит id папки по имени в открытом списке ECU Profiles: догружает порции прокруткой, пока не
   * появится строка папки (после создания папки приложение перезапрашивает только первую порцию).
   * @param page Страница со списком.
   * @param name Имя папки.
   * @returns Идентификатор папки или undefined, если строки нет.
   */
  async readListedFolderId(page: Page, name: string): Promise<number | undefined> {
    const row = page
      .locator('app-table-body-row[test-id^="ecu_folder_id_"]')
      .filter({ has: page.locator(`.profile-name-link[title="${name}"]`) })
      .first();
    await this.scrollToListRow(row);
    if ((await row.count()) === 0) return undefined;
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    return Number(testId.replace('ecu_folder_id_', '')) || undefined;
  }

  /**
   * Открывает портал в отдельной вкладке той же сессии и читает ответ запроса, который приложение
   * отправляет само при загрузке (например, GET operation/info с аккаунтами пользователя); основная
   * вкладка не меняется.
   * @param page Страница сессии пользователя.
   * @param pathname Путь запроса приложения.
   * @param baseUrl Адрес стенда.
   * @returns Статус и тело ответа.
   */
  async readAppLoadResponse(
    page: Page,
    pathname: string,
    baseUrl: string,
  ): Promise<AppLoadResponse> {
    const view = await page.context().newPage();
    try {
      const loaded = view.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === pathname && response.request().method() === 'GET',
        { timeout: APP_LOAD_TIMEOUT_MS },
      );
      loaded.catch(() => undefined);
      await test.step(`Открыть портал в новой вкладке [запрос=${pathname}]`, () =>
        view.goto(new URL('/wp/', baseUrl).href, {
          timeout: APP_LOAD_TIMEOUT_MS,
          waitUntil: 'commit',
        }));
      const response = await test.step(`Дождаться ответа приложения [запрос=${pathname}]`, () =>
        loaded);
      const body: unknown = await response.json().catch(() => undefined);
      return { isOk: response.ok(), status: response.status(), body };
    } finally {
      await view.close();
    }
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT (тест мог перенести его); если его нет ни там, ни там, ничего не делает.
   * @param page Страница сессии владельца.
   * @param id Идентификатор профиля, созданного тестом.
   */
  async deleteOwnProfileById(page: Page, id: number): Promise<void> {
    const menuButton = page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['public', 'draft'] as const) {
      const path = `/wp/ecuProfile/list/${folder}/${CASE_CAL_ID}/profile/${id}/info`;
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        page.goto(new URL(path, page.url()).href, { timeout: APP_LOAD_TIMEOUT_MS }));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: APP_LOAD_TIMEOUT_MS }).then(() => true),
        page.waitForURL(/\/wp\/notFound/, { timeout: APP_LOAD_TIMEOUT_MS }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(page.locator('app-context-menu-item').filter({ hasText: /^\s*Delete\s*$/ }));
      const deleted = page.waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === DELETE_ITEMS_PATH,
        { timeout: APP_LOAD_TIMEOUT_MS },
      );
      deleted.catch(() => undefined);
      await this.click(
        page.locator('app-delete-ecu-item-modal app-button').filter({ hasText: /^\s*Delete\s*$/ }),
      );
      const response = await test.step(`Дождаться удаления профиля [id=${id}]`, () => deleted);
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Дожидается выбора портала после входа: ссылки магазинов приложений появляются после загрузки
   * пользователя. Если запрос загрузки оборвался (окно ошибки стенда), страница открывается заново.
   * @param page Страница выбора портала.
   */
  async waitForPortalChooser(page: Page): Promise<void> {
    const storeLink = page.locator('a[href*="play.google.com"]').first();
    for (let attempt = 1; ; attempt += 1) {
      const shown = await storeLink
        .waitFor({ timeout: this.config.methodTimeoutMs })
        .then(() => true)
        .catch((error: unknown) => {
          if (attempt >= PORTAL_CHOOSER_ATTEMPTS) throw error;
          return false;
        });
      if (shown) return;
      await test.step(`Открыть выбор портала заново [попытка=${attempt + 1}]`, () => page.reload());
    }
  }

  /**
   * Прокручивает содержимое элемента до конца после настроенной задержки.
   *
   * @param locator Локатор прокручиваемого контейнера.
   */
  scrollToBottom(locator: Locator) {
    return this.performAction(
      `Прокрутить содержимое элемента до конца [локатор=${locator}]`,
      () =>
        locator.evaluate((element) => {
          element.scrollTop = element.scrollHeight;
        }),
      true,
    );
  }

  /**
   * Читает атрибут элемента; при required сообщает об ошибке, если атрибут отсутствует.
   *
   * @param locator Локатор элемента, содержащего атрибут.
   * @param attribute Имя читаемого HTML-атрибута.
   * @returns Значение атрибута; без required при отсутствии возвращается null.
   */
  getAttribute(locator: Locator, attribute: string): Promise<string | null>;

  /**
   * Читает атрибут элемента; при required сообщает об ошибке, если атрибут отсутствует.
   *
   * @param locator Локатор элемента, содержащего атрибут.
   * @param attribute Имя читаемого HTML-атрибута.
   * @param options Настройка required запрещает отсутствие атрибута.
   * @returns Значение атрибута; без required при отсутствии возвращается null.
   */
  getAttribute(locator: Locator, attribute: string, options: { required: true }): Promise<string>;

  /**
   * Читает атрибут элемента; при required сообщает об ошибке, если атрибут отсутствует.
   *
   * @param locator Локатор элемента, содержащего атрибут.
   * @param attribute Имя читаемого HTML-атрибута.
   * @param options Настройка required запрещает отсутствие атрибута.
   * @returns Значение атрибута; без required при отсутствии возвращается null.
   */
  getAttribute(locator: Locator, attribute: string, options?: { required: true }) {
    return this.performAction(
      `Прочитать атрибут элемента [локатор=${locator}, атрибут=${attribute}]`,
      async () => {
        const value = await locator.getAttribute(attribute);
        if (options?.required && value === null)
          throw new Error(`У элемента ${locator} отсутствует атрибут ${attribute}`);
        return value;
      },
    );
  }

  /**
   * Проверяет видимость одного или нескольких элементов с настроенными повторами.
   *
   * @param locator Локатор элемента либо массив локаторов для проверки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkVisibility(locator: Locator | Locator[], expectedResult?: string) {
    for (const target of [locator].flat()) await this.scrollToListRow(target);
    return this.verify(
      `Проверить видимость элемента [локатор=${locator}]`,
      () => this.checkVisibilityTargets(locator),
      expectedResult,
    );
  }

  /**
   * Последовательно проверяет видимость каждого переданного элемента.
   *
   * @param locator Локатор элемента либо массив локаторов для проверки.
   */
  private async checkVisibilityTargets(locator: Locator | Locator[]): Promise<void> {
    for (const element of Array.isArray(locator) ? locator : [locator])
      await expect(element).toBeVisible();
  }

  /**
   * Проверяет полный текст элемента с настроенными повторами.
   *
   * @param locator Локатор проверяемого элемента.
   * @param expected Ожидаемый текст либо регулярное выражение для полного текста.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkText(locator: Locator, expected: string | RegExp, expectedResult?: string) {
    await this.scrollToListRow(locator);
    return this.verify(
      `Проверить текст элемента [локатор=${locator}, ожидается=${expected}]`,
      () => expect(locator).toHaveText(expected),
      expectedResult,
    );
  }

  /**
   * Проверяет наличие ожидаемого текста в элементе с настроенными повторами.
   *
   * @param locator Локатор проверяемого элемента.
   * @param expected Ожидаемый фрагмент текста либо регулярное выражение.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkTextContains(locator: Locator, expected: string | RegExp, expectedResult?: string) {
    await this.scrollToListRow(locator);
    return this.verify(
      `Проверить фрагмент текста элемента [локатор=${locator}, ожидается=${expected}]`,
      () => expect(locator).toContainText(expected),
      expectedResult,
    );
  }

  /**
   * Проверяет значение поля ввода с настроенными повторами.
   *
   * @param locator Локатор проверяемого поля.
   * @param expected Ожидаемое значение либо регулярное выражение.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkValue(locator: Locator, expected: string | RegExp, expectedResult?: string) {
    await this.scrollToListRow(locator);
    return this.verify(
      `Проверить значение поля [локатор=${locator}, ожидается=${expected}]`,
      () => expect(locator).toHaveValue(expected),
      expectedResult,
    );
  }

  /**
   * Проверяет совпадение или отличие значения HTML-атрибута с настроенными повторами.
   *
   * @param locator Локатор проверяемого элемента.
   * @param attribute Имя проверяемого HTML-атрибута.
   * @param expected Ожидаемое значение атрибута либо регулярное выражение.
   * @param options Настройка not включает проверку отличия значения.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkAttribute(
    locator: Locator,
    attribute: string,
    expected: string | RegExp,
    options: { not?: boolean } = {},
    expectedResult?: string,
  ) {
    await this.scrollToListRow(locator);
    return this.verify(
      `Проверить атрибут элемента [локатор=${locator}, атрибут=${attribute}, условие=${options.not ? 'не совпадает' : 'совпадает'}, ожидается=${expected}]`,
      () => {
        const assertion = expect(locator);
        return (options.not ? assertion.not : assertion).toHaveAttribute(attribute, expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет заголовок страницы с настроенными повторами.
   *
   * @param page Проверяемая браузерная страница.
   * @param expected Ожидаемый заголовок либо регулярное выражение.
   * @param message Дополнительное пояснение к ошибке проверки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkTitle(page: Page, expected: string | RegExp, message?: string, expectedResult?: string) {
    return this.verify(
      `Проверить заголовок страницы [путь=${new URL(page.url()).pathname}, ожидается=${expected}]`,
      () => expect(page, message).toHaveTitle(expected),
      expectedResult,
    );
  }

  /**
   * Проверяет значение CSS-класса элемента с настроенными повторами.
   *
   * @param locator Локатор проверяемого элемента.
   * @param expected Ожидаемый класс либо регулярное выражение.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkClass(locator: Locator, expected: string | RegExp, expectedResult?: string) {
    await this.scrollToListRow(locator);
    return this.verify(
      `Проверить CSS-класс элемента [локатор=${locator}, ожидается=${expected}]`,
      () => expect(locator).toHaveClass(expected),
      expectedResult,
    );
  }

  /**
   * Проверяет, доступно ли поле для редактирования, с настроенными повторами.
   *
   * @param locator Локатор проверяемого поля.
   * @param options Настройка not требует недоступного для редактирования поля.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkEditable(locator: Locator, options: { not?: boolean } = {}, expectedResult?: string) {
    await this.scrollToListRow(locator);
    return this.verify(
      `Проверить редактируемость поля [локатор=${locator}, состояние=${options.not ? 'недоступно' : 'доступно'}]`,
      () => {
        const assertion = expect(locator);
        return (options.not ? assertion.not : assertion).toBeEditable();
      },
      expectedResult,
    );
  }

  /**
   * Проверяет установленное или снятое состояние флажка с настроенными повторами.
   *
   * @param locator Локатор проверяемого флажка.
   * @param options Настройка not требует снятого флажка.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkCheckbox(locator: Locator, options: { not?: boolean } = {}, expectedResult?: string) {
    await this.scrollToListRow(locator);
    return this.verify(
      `Проверить состояние флажка [локатор=${locator}, состояние=${options.not ? 'снят' : 'установлен'}]`,
      () => {
        const assertion = expect(locator);
        return (options.not ? assertion.not : assertion).toBeChecked();
      },
      expectedResult,
    );
  }

  /**
   * Проверяет количество элементов, соответствующих локатору, с настроенными повторами.
   *
   * @param locator Локатор группы проверяемых элементов.
   * @param expected Ожидаемое количество элементов.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  async checkElementCount(locator: Locator, expected: number, expectedResult?: string) {
    await this.scrollToListRow(locator);
    return this.verify(
      `Проверить количество элементов [локатор=${locator}, ожидается=${expected}]`,
      () => expect(locator).toHaveCount(expected),
      expectedResult,
    );
  }

  /**
   * Проверяет совпадение или отличие адреса страницы с настроенными повторами.
   *
   * @param page Проверяемая браузерная страница.
   * @param expected Ожидаемый адрес либо регулярное выражение.
   * @param options Настройка not включает проверку отличия адреса.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkUrl(
    page: Page,
    expected: string | RegExp,
    options: { not?: boolean } = {},
    expectedResult?: string,
  ) {
    return this.verify(
      `Проверить адрес страницы [условие=${options.not ? 'не совпадает' : 'совпадает'}, ожидается=${expected}]`,
      () => {
        const assertion = expect(page);
        return (options.not ? assertion.not : assertion).toHaveURL(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет равенство значений через Object.is и записывает результат в отчёт.
   *
   * @param actual Фактически полученное значение.
   * @param expected Ожидаемое значение.
   * @param message Описание проверяемого объекта для названия шага и ошибки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkEqual(actual: unknown, expected: unknown, message: string, expectedResult?: string) {
    return this.recordCheck(
      `Проверить равенство значений [объект=${message}, ожидается=${String(expected)}]`,
      async () => {
        expect(actual, message).toBe(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет структурное равенство значений и записывает результат в отчёт.
   *
   * @param actual Фактически полученная структура.
   * @param expected Ожидаемая структура.
   * @param message Описание проверяемого объекта для названия шага и ошибки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkDeepEqual(actual: unknown, expected: unknown, message: string, expectedResult?: string) {
    return this.recordCheck(
      `Проверить структуру данных [объект=${message}, ожидается=${JSON.stringify(expected)}]`,
      async () => {
        expect(actual, message).toEqual(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет соответствие полученного текста регулярному выражению.
   *
   * @param actual Фактически полученный текст.
   * @param expected Регулярное выражение, которому должен соответствовать текст.
   * @param message Описание проверяемого объекта для названия шага и ошибки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkPattern(actual: unknown, expected: RegExp, message: string, expectedResult?: string) {
    return this.recordCheck(
      `Проверить формат текста [объект=${message}, шаблон=${expected}]`,
      async () => {
        expect(actual, message).toMatch(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет, что текст не содержит фрагментов, подходящих под регулярное выражение.
   *
   * @param actual Фактически полученный текст.
   * @param unexpected Регулярное выражение запрещённого фрагмента.
   * @param message Описание проверяемого объекта для названия шага и ошибки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkPatternAbsent(
    actual: unknown,
    unexpected: RegExp,
    message: string,
    expectedResult?: string,
  ) {
    return this.recordCheck(
      `Проверить отсутствие фрагмента текста [объект=${message}, шаблон=${unexpected}]`,
      async () => {
        expect(actual, message).not.toMatch(unexpected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет, что полученное значение равно undefined.
   *
   * @param actual Проверяемое значение.
   * @param message Описание проверяемого объекта для названия шага и ошибки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkUndefined(actual: unknown, message: string, expectedResult?: string) {
    return this.recordCheck(
      `Проверить отсутствие значения [объект=${message}]`,
      async () => {
        expect(actual, message).toBeUndefined();
      },
      expectedResult,
    );
  }

  /**
   * Проверяет, что число не меньше указанной включительной нижней границы.
   *
   * @param actual Фактически полученное число.
   * @param expected Минимально допустимое значение включительно.
   * @param message Описание проверяемого объекта для названия шага и ошибки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkMinimum(actual: number, expected: number, message: string, expectedResult?: string) {
    return this.recordCheck(
      `Проверить нижнюю границу значения [объект=${message}, минимум=${expected}]`,
      async () => {
        expect(actual, message).toBeGreaterThanOrEqual(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет, что число строго меньше указанной верхней границы.
   *
   * @param actual Фактически полученное число.
   * @param expected Исключительная верхняя граница.
   * @param message Описание проверяемого объекта для названия шага и ошибки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkBelow(actual: number, expected: number, message: string, expectedResult?: string) {
    return this.recordCheck(
      `Проверить верхнюю границу значения [объект=${message}, меньше=${expected}]`,
      async () => {
        expect(actual, message).toBeLessThan(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет наличие элемента в коллекции или подстроки в строке.
   *
   * @param actual Проверяемая коллекция либо строка.
   * @param expected Ожидаемый элемент либо подстрока.
   * @param message Описание проверяемого объекта для названия шага и ошибки.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkContains(actual: unknown, expected: unknown, message: string, expectedResult?: string) {
    return this.recordCheck(
      `Проверить наличие значения [объект=${message}, ожидается=${String(expected)}]`,
      async () => {
        expect(actual, message).toContain(expected);
      },
      expectedResult,
    );
  }

  /**
   * Выполняет операцию один раз в шаге отчёта; отсчитывает тайм-аут после необязательной задержки.
   *
   * @param name Описание выполняемого действия в отчёте.
   * @param operation Асинхронная операция для однократного выполнения.
   * @param delayBefore Нужно ли выдержать настроенную задержку до запуска операции.
   * @returns Результат операции, завершившейся в пределах тайм-аута.
   */
  protected performAction<T>(
    name: string,
    operation: () => Promise<T>,
    delayBefore = false,
  ): Promise<T> {
    return test.step(name, async () => {
      // Отсчитываем тайм-аут операции после необязательной задержки перед действием.
      if (delayBefore && this.config.actionDelayMs > 0) await delay(this.config.actionDelayMs);
      return this.sync.waitForValue(operation);
    });
  }

  /**
   * Выполняет проверку в шаге отчёта с разрешёнными повторами завершившихся ошибок.
   *
   * @param name Описание выполняемой проверки в отчёте.
   * @param assertion Асинхронная проверка, допускающая повторное выполнение.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  protected verify(
    name: string,
    assertion: () => Promise<void>,
    expectedResult?: string,
  ): Promise<void> {
    return this.recordCheck(
      name,
      () => this.sync.retry(assertion, (value) => value === undefined),
      expectedResult,
    );
  }

  /**
   * Записывает проверку в отчёт, используя поле expected для итогового шага сценария.
   * @param name Описание промежуточной проверки с атрибутами проверяемого объекта.
   * @param operation Проверка, результат которой определяет состояние шага.
   * @param expectedResult Непустой текст поля expected для итогового шага сценария.
   * @returns Результат проверки внутри соответствующего шага отчёта.
   */
  protected recordCheck<T>(
    name: string,
    operation: () => Promise<T>,
    expectedResult?: string,
  ): Promise<T> {
    if (expectedResult !== undefined) {
      if (!expectedResult.trim())
        throw new Error('Поле expected итогового шага не должно быть пустым');
      return test.step(`Проверить ожидаемый результат [expected=${expectedResult}]`, operation);
    }
    return test.step(name, operation);
  }
}
