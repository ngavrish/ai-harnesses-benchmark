import { test, type Locator, type Page, type Request } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { loadUiConfig, type UiConfig } from '../config/ui.js';
import { MethodTimeoutError, WebSynchronization } from '../ui/WebSynchronization.w6.js';
import { expect } from '../ui/failureEvidence.js';

type RequestFilter = { method: string; pathname: string };
type RequestCounter = { count: number; stop: () => void };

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
  click(locator: Locator) {
    return this.performAction(`Нажать элемент [локатор=${locator}]`, () => locator.click(), true);
  }

  /**
   * Наводит указатель на элемент с настроенной задержкой перед действием.
   *
   * @param locator Локатор элемента для наведения указателя.
   */
  hover(locator: Locator) {
    return this.performAction(
      `Навести указатель на элемент [локатор=${locator}]`,
      () => locator.hover(),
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
  checkInputLength(locator: Locator, expected: number, expectedResult?: string) {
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
   * Ожидает заданного состояния элемента с настроенным тайм-аутом.
   *
   * @param locator Локатор элемента для ожидания.
   * @param state Ожидаемое состояние: видимый, скрытый, добавленный или удалённый из DOM.
   */
  waitFor(locator: Locator, state: 'visible' | 'hidden' | 'attached' | 'detached' = 'visible') {
    return this.performAction(
      `Дождаться состояния элемента [локатор=${locator}, состояние=${state}]`,
      () => this.sync.waitForElement(locator, state),
    );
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
  checkVisibility(locator: Locator | Locator[], expectedResult?: string) {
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
  checkText(locator: Locator, expected: string | RegExp, expectedResult?: string) {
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
  checkTextContains(locator: Locator, expected: string | RegExp, expectedResult?: string) {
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
  checkValue(locator: Locator, expected: string | RegExp, expectedResult?: string) {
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
  checkAttribute(
    locator: Locator,
    attribute: string,
    expected: string | RegExp,
    options: { not?: boolean } = {},
    expectedResult?: string,
  ) {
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
  checkClass(locator: Locator, expected: string | RegExp, expectedResult?: string) {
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
  checkEditable(locator: Locator, options: { not?: boolean } = {}, expectedResult?: string) {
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
  checkCheckbox(locator: Locator, options: { not?: boolean } = {}, expectedResult?: string) {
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
  checkElementCount(locator: Locator, expected: number, expectedResult?: string) {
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
