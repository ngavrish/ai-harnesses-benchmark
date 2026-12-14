import { expect, test } from '@playwright/test';
import { loadMobileUiConfig, type MobileUiConfig } from '../config/mobile.js';
import type { MobileDriver } from '../mobile/session.js';

export type MobileLocator = string | ReturnType<MobileDriver['$']>;

/** Shared driver operations and assertions; concrete screens provide locators. */
export abstract class ScreenObject {
  /**
   * Сохраняет драйвер Appium и настройки ожиданий мобильного UI.
   * @param driver — Драйвер текущей мобильной сессии.
   * @param config — Пакет приложения и тайм-ауты мобильных операций.
   */
  constructor(
    protected readonly driver: MobileDriver,
    protected readonly config: MobileUiConfig = loadMobileUiConfig(),
  ) {}

  /**
   * Преобразует строковый локатор в элемент; уже созданный элемент оставляет без изменений.
   * @param locator — Строковый селектор или элемент WebdriverIO.
   * @returns Элемент для выполнения операции.
   */
  protected resolveElement(locator: MobileLocator) {
    return typeof locator === 'string' ? this.driver.$(locator) : locator;
  }

  /**
   * Получает текст селектора для описания объекта в отчёте.
   * @param locator — Строковый локатор или элемент WebdriverIO.
   * @returns Описание фактического селектора.
   */
  protected getLocatorDescription(locator: MobileLocator) {
    return typeof locator === 'string' ? locator : String(locator.selector);
  }

  /**
   * Нажимает переданный элемент и записывает локатор в название шага.
   * @param locator — Локатор нажимаемого элемента.
   */
  click(locator: MobileLocator) {
    return test.step(`Нажать элемент Android [локатор=${this.getLocatorDescription(locator)}]`, () =>
      this.resolveElement(locator).click());
  }

  /**
   * Заполняет защищённое поле и скрывает клавиатуру; исключает введённые значения из сообщений ошибок.
   * @param locator — Локатор поля ввода.
   * @param value — Вводимое значение, скрываемое в отчёте.
   */
  fill(locator: MobileLocator, value: string) {
    return test.step(`Заполнить защищённое поле Android [локатор=${this.getLocatorDescription(locator)}]`, async () => {
      try {
        await this.resolveElement(locator).setValue(value);
        if (await this.driver.isKeyboardShown()) await this.driver.hideKeyboard();
      } catch {
        // Appium error text can include credentials; preserve neither the text nor its cause.
        throw new Error('Could not enter Android login credentials');
      }
    });
  }

  /**
   * Очищает поле ввода и записывает его локатор в шаг отчёта.
   * @param locator — Локатор очищаемого поля.
   */
  clearValue(locator: MobileLocator) {
    return test.step(`Очистить поле Android [локатор=${this.getLocatorDescription(locator)}]`, () =>
      this.resolveElement(locator).clearValue());
  }

  /**
   * Ожидает видимости мобильного элемента с настроенным тайм-аутом.
   * @param locator — Локатор ожидаемого элемента.
   */
  waitFor(locator: MobileLocator) {
    return test.step(`Дождаться видимости элемента Android [локатор=${this.getLocatorDescription(locator)}]`, () =>
      this.resolveElement(locator).waitForDisplayed({ timeout: this.config.timeoutMs }));
  }

  /**
   * Нажимает системную кнопку Android Back в текущей сессии.
   */
  goBack() {
    return test.step(`Нажать системную кнопку Android Back [сессия=${this.driver.sessionId}]`, () =>
      this.driver.back());
  }

  /**
   * Выполняет переданную команду Appium в именованном шаге.
   * @param command — Имя команды Appium.
   * @param parameters — Параметры выполнения команды.
   * @returns Результат выполнения команды драйвера.
   */
  execute(command: string, parameters: Record<string, unknown>) {
    return test.step(`Выполнить команду Android [команда=${command}]`, () =>
      this.driver.execute(command, parameters));
  }

  /**
   * Проверяет видимость мобильного элемента.
   * @param locator — Локатор проверяемого элемента.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkVisibility(locator: MobileLocator, expectedResult?: string) {
    return this.recordCheck(
      `Проверить видимость элемента Android [локатор=${this.getLocatorDescription(locator)}]`,
      async () => {
        expect(await this.resolveElement(locator).isDisplayed()).toBe(true);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет доступность элемента для взаимодействия.
   * @param locator — Локатор проверяемого элемента.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkEnabled(locator: MobileLocator, expectedResult?: string) {
    return this.recordCheck(
      `Проверить доступность элемента Android [локатор=${this.getLocatorDescription(locator)}]`,
      async () => {
        expect(await this.resolveElement(locator).isEnabled()).toBe(true);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет значение атрибута мобильного элемента.
   * @param locator — Локатор проверяемого элемента.
   * @param attribute — Имя атрибута.
   * @param expected — Ожидаемое строковое значение атрибута.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkAttribute(
    locator: MobileLocator,
    attribute: string,
    expected: string,
    expectedResult?: string,
  ) {
    return this.recordCheck(
      `Проверить атрибут элемента Android [локатор=${this.getLocatorDescription(locator)}, атрибут=${attribute}, ожидается=${expected}]`,
      async () => {
        expect(await this.resolveElement(locator).getAttribute(attribute)).toBe(expected);
      },
      expectedResult,
    );
  }

  /**
   * Ожидает нужного текста элемента; при sensitive сравнивает булев результат, не раскрывая пароль.
   * @param locator — Локатор проверяемого элемента.
   * @param expected — Ожидаемый текст.
   * @param options — Флаг sensitive для сокрытия проверяемого значения.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkText(
    locator: MobileLocator,
    expected: string,
    options: { sensitive?: boolean } = {},
    expectedResult?: string,
  ) {
    return this.recordCheck(
      `Проверить текст элемента Android [локатор=${this.getLocatorDescription(locator)}, ожидается=${options.sensitive ? '[скрыто]' : expected}]`,
      async () => {
        if (options.sensitive) {
          // Poll booleans so assertion diagnostics never serialize a password.
          await expect
            .poll(async () => (await this.resolveElement(locator).getText()) === expected, {
              timeout: this.config.timeoutMs,
            })
            .toBe(true);
        } else {
          await expect
            .poll(() => this.resolveElement(locator).getText(), { timeout: this.config.timeoutMs })
            .toBe(expected);
        }
      },
      expectedResult,
    );
  }

  /**
   * Проверяет состояние экранной клавиатуры текущей сессии.
   * @param expected — Должна ли клавиатура быть видимой.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkKeyboardVisibility(expected: boolean, expectedResult?: string) {
    return this.recordCheck(
      `Проверить видимость клавиатуры Android [сессия=${this.driver.sessionId}, ожидается=${expected}]`,
      async () => {
        expect(await this.driver.isKeyboardShown()).toBe(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет, что дерево интерфейса мобильного приложения не пустое.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkSourceContent(expectedResult?: string) {
    return this.recordCheck(
      `Проверить непустое дерево интерфейса приложения [пакет=${this.config.appPackage}]`,
      async () => {
        expect((await this.driver.getPageSource()).trim()).not.toBe('');
      },
      expectedResult,
    );
  }

  /**
   * Ожидает соответствия XML-дерева интерфейса заданному шаблону.
   * @param expected — Регулярное выражение для XML интерфейса.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkSourcePattern(expected: RegExp, expectedResult?: string) {
    return this.recordCheck(
      `Проверить дерево интерфейса Android [пакет=${this.config.appPackage}, шаблон=${expected}]`,
      async () => {
        await expect
          .poll(() => this.driver.getPageSource(), { timeout: this.config.timeoutMs })
          .toMatch(expected);
      },
      expectedResult,
    );
  }

  /**
   * Получает снимок экрана Appium и преобразует base64 в PNG-буфер.
   * @returns Буфер изображения для вложения в отчёт.
   */
  async takeScreenshot() {
    return Buffer.from(await this.driver.takeScreenshot(), 'base64');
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
