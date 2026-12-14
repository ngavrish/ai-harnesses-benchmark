import { test, type Locator, type Response } from '@playwright/test';
import { CONFIGURATION_CREATION as data } from '../testdata/configurationCreation.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

/** Ожидание списка кастомеров, подписанное до входа: вход и первая загрузка портала. */
const LOGIN_LIST_TIMEOUT_MS = 180000;

type ConfigurationCreationFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationCreationFixtures.js').test>[2]
>[0];

type ConfigurationBlock = keyof typeof data.blocks;
type FooterButton = keyof typeof data.footerButtons;

/** Страница "Configurations" техника и первый шаг визарда создания конфигурации. */
export class ConfigurationCreationPage extends EcuProfileBinaryDownloadPage {
  /** Время открытия визарда в браузере (performance.now()); до задержки app-button клик теряется. */
  private wizardOpenedAt: number | undefined;

  /**
   * Находит ссылку "Configurations" в боковом меню портала техника.
   * @returns Локатор пункта меню.
   */
  get configurationsMenuLink(): Locator {
    return this.page.locator(`a[href="${data.routes.configurations}"]`);
  }

  /**
   * Находит видимый глобальный индикатор загрузки, который перехватывает клики.
   * @returns Локатор индикатора загрузки.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible');
  }

  /**
   * Находит кнопку "Add configuration" в правой части панели над таблицей.
   * @returns Локатор кнопки создания конфигурации.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__button-add');
  }

  /**
   * Находит видимый шаг визарда создания конфигурации.
   * @returns Локатор текущего шага визарда.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит все шаги визарда, включая скрытые, чтобы проверить его закрытие.
   * @returns Локатор шагов визарда.
   */
  get anyWizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step');
  }

  /**
   * Находит заголовок текущего шага визарда.
   * @returns Локатор заголовка окна.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит блок выбора визарда по его заголовку.
   * @param block Блок из данных кейса (тип или модуль конфигурации).
   * @returns Локатор блока выбора.
   */
  getBlock(block: ConfigurationBlock): Locator {
    const title = data.blocks[block].title;
    return this.wizardStep.locator('.type-module-block').filter({
      has: this.page.locator('.type-module-block__title', {
        hasText: new RegExp(`^\\s*${title}\\s*$`, 'i'),
      }),
    });
  }

  /**
   * Находит заголовок блока выбора визарда.
   * @param block Блок из данных кейса.
   * @returns Локатор заголовка блока.
   */
  getBlockTitle(block: ConfigurationBlock): Locator {
    return this.getBlock(block).locator('.type-module-block__title');
  }

  /**
   * Находит подпись варианта внутри блока выбора по суффиксу test-id.
   * @param block Блок из данных кейса.
   * @param option Суффикс test-id варианта (например "type-extended").
   * @returns Локатор подписи варианта.
   */
  getBlockOption(block: ConfigurationBlock, option: string): Locator {
    return this.getBlock(block).locator(`app-radio[test-id$="_radio_${option}"] label .text`);
  }

  /**
   * Находит кнопку подвала текущего шага визарда по суффиксу test-id.
   * @param button Суффикс test-id кнопки ("_back" — Cancel, "_next" — Next).
   * @returns Локатор кнопки.
   */
  getFooterButton(button: FooterButton): Locator {
    return this.wizardStep.locator(`app-modal-footer app-button[test-id$="${button}"]`);
  }

  /**
   * Ожидает HTTP-ответ GET по пути API с тайм-аутом загрузки стенда.
   * @param pathname Путь API.
   * @param timeoutMs Тайм-аут ожидания; по умолчанию — загрузка страницы стенда.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackListResponse(pathname: string, timeoutMs = data.loadTimeoutMs): Promise<Response> {
    return this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === pathname,
      { timeout: timeoutMs },
    );
  }

  /**
   * Ожидает список кастомеров, который портал грузит после входа; подписка охватывает весь вход,
   * а на медленном стенде он сам по себе бывает дольше минуты.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackLoginCustomers(): Promise<Response> {
    return this.trackListResponse(data.api.customers, LOGIN_LIST_TIMEOUT_MS);
  }

  /**
   * Дожидается ответа списка и скрытия глобального индикатора загрузки.
   * @param pathname Путь API списка.
   * @param pending Ожидание ответа, подписанное до действия.
   */
  async waitForListLoaded(pathname: string, pending: Promise<Response>): Promise<void> {
    await test.step(`Дождаться загрузки списка [путь=${pathname}]`, async () => {
      await pending;
      await this.visibleSpinner.first().waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие страницы "Configurations".
   */
  async prepareCase(): Promise<void> {
    const customers = this.trackLoginCustomers();
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    const configurations = this.trackListResponse(data.api.configurations);
    await this.click(this.configurationsMenuLink);
    await this.waitForListLoaded(data.api.configurations, configurations);
    await this.checkTitle(this.page, data.pageTitle);
    await this.checkElementCount(this.anyWizardStep, 0);
  }

  /**
   * Нажимает "Add configuration" и дожидается первого шага визарда.
   */
  async openWizard(): Promise<void> {
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.wizardTitle);
    this.wizardOpenedAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Выполняет Cleanup: закрывает визард кнопкой "Cancel" без создания конфигурации.
   */
  async closeWizard(): Promise<void> {
    if ((await this.anyWizardStep.count()) === 0) return;
    const since = this.wizardOpenedAt;
    if (since !== undefined) {
      await test.step(`Дождаться готовности кнопки Cancel [мс=${data.buttonClickDelayMs}]`, () =>
        this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
          start: since,
          ms: data.buttonClickDelayMs,
        }));
    }
    await this.click(this.getFooterButton('_back'));
    await this.waitFor(this.anyWizardStep.first(), 'detached');
  }

  /**
   * Проверяет, что элемент один, видим и отображает ровно ожидаемый текст (с учётом CSS uppercase).
   * @param locator Проверяемый элемент.
   * @param expected Ожидаемый отображаемый текст.
   * @param description Что проверяется (для отчёта).
   * @param expectedResult Пункт Expected results с номером.
   */
  async checkShownText(
    locator: Locator,
    expected: string,
    description: string,
    expectedResult: string,
  ): Promise<void> {
    await this.checkElementCount(locator, 1, expectedResult);
    await this.checkVisibility(locator, expectedResult);
    const shown =
      await test.step(`Прочитать отображаемый текст [элемент=${description}]`, async () =>
        (await locator.innerText()).trim());
    await this.checkEqual(shown, expected, description, expectedResult);
  }

  /**
   * Сценарий AA-900631-001: "Add configuration" открывает окно "1. SELECT TYPE AND MODULE".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAddConfigurationWizard({
    configurationCreationPage: page,
    expectedResult,
  }: ConfigurationCreationFixtures): Promise<void> {
    // Шаг 1: "Add configuration" в правой части панели над таблицей.
    await page.openWizard();

    await page.checkShownText(
      page.wizardTitle,
      data.wizardTitle,
      'заголовок окна',
      `1.1 окно "${data.wizardTitle}"`,
    );
    for (const block of ['type', 'module'] as const) {
      const { title, options } = data.blocks[block];
      await page.checkShownText(
        page.getBlockTitle(block),
        title,
        `заголовок блока ${title}`,
        `1.1 блок "${title}"`,
      );
      for (const [option, label] of Object.entries(options)) {
        await page.checkShownText(
          page.getBlockOption(block, option),
          label,
          `вариант ${label}`,
          `1.1 вариант "${label}" в блоке "${title}"`,
        );
      }
    }
    await page.checkShownText(
      page.getFooterButton('_back'),
      data.footerButtons._back,
      'кнопка Cancel',
      `1.1 кнопка "${data.footerButtons._back}"`,
    );
    await page.checkShownText(
      page.getFooterButton('_next'),
      data.footerButtons._next,
      'кнопка Next',
      expectedResult,
    );
  }
}
