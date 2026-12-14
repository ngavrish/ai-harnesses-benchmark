import { test, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { CONFIGURATION_ECU_PROFILES_PLACEHOLDER as data } from '../testdata/configurationEcuProfilesPlaceholder.w5.js';
import { GLOBAL_SEARCH_EXPAND as loginData } from '../testdata/globalSearchExpand.js';
import { GlobalSearchExpandPage } from './GlobalSearchExpandPage.w5-1.js';

type ConfigurationEcuProfilesPlaceholderFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationEcuProfilesPlaceholderFixtures.w5.js').test>[2]
>[0];

/** Файл для поля загрузки конфигурации. */
type SampleFile = { name: string; mimeType: string; buffer: Buffer };

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Страница своей custom-конфигурации техника A без профилей: вкладка "ECU PROFILES" и её плейсхолдер.
 * Preconditions — вход техником A и своя Custom ECM конфигурация кейса (визард "Add configuration"),
 * стартовая вкладка MAIN INFO; Cleanup — удаление своей конфигурации по id (3dot → "Delete").
 * Всё — только через UI; ответы стенда ждутся лишь на запросы, отправленные самим приложением.
 */
export class ConfigurationEcuProfilesPlaceholderPage extends GlobalSearchExpandPage {
  /** Имя своей конфигурации кейса с номером повтора и меткой прогона. */
  readonly configName: string;
  /** Идентификатор конфигурации, созданной этим прогоном (из URL её страницы). */
  private createdId: number | undefined;
  /** Время появления текущего шага визарда "Add configuration" по performance.now() браузера. */
  private stepShownAt = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page);
    this.configName = data.buildConfigName(repeatIndex);
  }

  /**
   * Возвращает идентификатор созданной конфигурации кейса.
   * @returns Идентификатор конфигурации.
   */
  get configId(): number {
    if (this.createdId === undefined) throw new Error('Конфигурация кейса не создана');
    return this.createdId;
  }

  /**
   * Находит последний элемент навигационной цепочки страницы.
   * @returns Локатор последнего элемента цепочки.
   */
  get breadcrumbLast(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title');
  }

  /**
   * Находит отображаемый шаг визарда "Add configuration".
   * @returns Локатор шага.
   */
  get configStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок отображаемого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get configStepTitle(): Locator {
    return this.configStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "Next" отображаемого шага визарда.
   * @returns Локатор кнопки.
   */
  get configNextButton(): Locator {
    return this.configStep.locator('app-modal-footer app-button[test-id$="_next"]');
  }

  /**
   * Находит переключатель шага "1. Select type and module" по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-custom", "module-ecm").
   * @returns Локатор метки переключателя.
   */
  getConfigRadio(suffix: string): Locator {
    return this.configStep.locator(`app-radio[test-id$="_radio_${suffix}"] label`);
  }

  /**
   * Находит строку Cal ID на шаге "4. Link Cal IDs".
   * @returns Локатор строки Cal ID.
   */
  get configCalIdItem(): Locator {
    return this.configStep.locator('.data-list-item').filter({
      has: this.page.locator('.calid-name-column', { hasText: formatExactPattern(data.calId) }),
    });
  }

  /**
   * Находит кнопку 3dot страницы конфигурации.
   * @returns Локатор кнопки меню.
   */
  get configMenuButton(): Locator {
    return this.page.locator('app-context-menu .dropdown-icon').first();
  }

  /**
   * Находит вкладку страницы конфигурации по названию.
   * @param title Шаблон названия вкладки.
   * @returns Локатор ссылки вкладки.
   */
  getConfigTab(title: RegExp): Locator {
    return this.page.locator('a.tab').filter({ hasText: title });
  }

  /**
   * Находит плейсхолдер пустого списка профилей.
   * @returns Локатор плейсхолдера.
   */
  get placeholder(): Locator {
    return this.page.locator('app-table-empty-placeholder');
  }

  /**
   * Находит заголовок плейсхолдера.
   * @returns Локатор заголовка.
   */
  get placeholderTitle(): Locator {
    return this.placeholder.locator('h4');
  }

  /**
   * Находит текст плейсхолдера.
   * @returns Локатор текста.
   */
  get placeholderMessage(): Locator {
    return this.placeholder.locator('.message');
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки страницы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, loginData.credentials.baseUrl).href, {
        timeout: data.pageTimeoutMs,
      });
    });
  }

  /**
   * Ставит ожидание ответа на запрос, который отправит само приложение после действия в UI.
   * @param method HTTP-метод.
   * @param path Точный путь запроса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(method: string, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase(),
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться ответа стенда [путь=${path}]`, () => pending);
  }

  /**
   * Запоминает момент появления шага визарда по часам браузера.
   */
  async recordStepShown(): Promise<void> {
    this.stepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Дожидается задержки app-button после появления шага: более раннее нажатие стенд отбрасывает.
   */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: this.stepShownAt, ms: data.buttonClickDelayMs },
        { timeout: data.slowResponseTimeoutMs },
      );
    });
  }

  /**
   * Нажимает "Next" шага визарда после задержки и дожидается следующего шага.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitWizardStep(nextTitle: RegExp): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.configNextButton);
    await this.checkText(this.configStepTitle, nextTitle);
    await this.recordStepShown();
  }

  /**
   * Скачивает sample_config.csv ссылкой "Sample file" шага загрузки, как пользователь.
   * Временный файл загрузки — без расширения, а поле принимает только .csv, поэтому файл
   * передаётся буфером с исходным именем.
   * @returns Файл для поля загрузки: имя, тип и содержимое.
   */
  async saveSampleFile(): Promise<SampleFile> {
    const { sampleFileName } = data.configWizard;
    const pending = this.page.waitForEvent('download', { timeout: data.slowResponseTimeoutMs });
    pending.catch(() => undefined);
    await this.click(this.configStep.locator('.sample-config-link'));
    const download = await test.step(`Дождаться скачивания файла [файл=${sampleFileName}]`, () =>
      pending);
    await this.checkEqual(
      download.suggestedFilename(),
      sampleFileName,
      'имя файла примера конфигурации',
    );
    const buffer = await readFile(await download.path());
    return { name: sampleFileName, mimeType: 'text/csv', buffer };
  }

  /**
   * Создаёт свою Custom ECM конфигурацию через визард "Add configuration": тип и модуль →
   * sample_config.csv → имя → Cal ID → "Next" → "Create"; id берётся из URL открывшейся страницы.
   */
  async createCaseConfig(): Promise<void> {
    await this.openRoute(data.configurationsPath);
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-button-icon.filters-bar__button-add'));
    await this.waitFor(this.getConfigRadio('type-custom'));
    await this.recordStepShown();
    await this.click(this.getConfigRadio('type-custom'));
    await this.click(this.getConfigRadio('module-ecm'));
    await this.submitWizardStep(data.configWizard.titles.upload);
    const file = await this.saveSampleFile();
    const validated = this.startAppResponseWait('POST', data.requests.validateFile);
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.configStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    await this.checkEqual((await validated()).ok(), true, 'файл конфигурации принят стендом');
    await this.waitFor(this.configStep.locator('app-file-uploader app-single-file'));
    await this.submitWizardStep(data.configWizard.titles.name);
    await this.fill(this.configStep.locator('input[formcontrolname="name"]'), this.configName);
    await this.submitWizardStep(data.configWizard.titles.calIds);
    await this.click(this.configCalIdItem);
    await this.waitFor(this.configCalIdItem.locator('.calid-icon-column img[src*="blue-tick"]'));
    await this.submitWizardStep(data.configWizard.titles.comments);
    await this.submitWizardStep(data.configWizard.titles.notes);
    const created = this.startAppResponseWait('POST', data.requests.create);
    await this.waitForClickDelay();
    await this.click(
      this.configStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.configWizard.createButton }),
    );
    await this.checkEqual((await created()).ok(), true, 'конфигурация кейса создана');
    await test.step(`Дождаться страницы созданной конфигурации [адрес=${data.configInfoUrl}]`, () =>
      this.page.waitForURL(data.configInfoUrl, { timeout: data.slowResponseTimeoutMs }));
    this.createdId = Number(data.configInfoUrl.exec(new URL(this.page.url()).pathname)?.[1]);
  }

  /**
   * Дожидается вкладки MAIN INFO своей конфигурации — стартовой страницы кейса.
   */
  async waitForMainInfo(): Promise<void> {
    const path = data.buildMainInfoPath(this.configId);
    await test.step(`Дождаться вкладки MAIN INFO конфигурации [путь=${path}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === path, { timeout: data.pageTimeoutMs });
      await this.getConfigTab(data.tabs.ecuProfiles).waitFor({ timeout: data.pageTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.pageTimeoutMs });
    });
    await this.checkText(this.breadcrumbLast, this.configName);
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM конфигурация кейса, вкладка MAIN INFO.
   */
  async prepareEcuProfilesPlaceholderCase(): Promise<void> {
    await this.prepareCase();
    await this.createCaseConfig();
    await this.waitForMainInfo();
  }

  /**
   * Выполняет Cleanup: удаляет только конфигурацию, созданную этим прогоном, на её странице:
   * 3dot → "Delete" → "Delete" в окне подтверждения. Если конфигурация не создана — ничего не делает.
   */
  async deleteOwnConfig(): Promise<void> {
    if (this.createdId === undefined) return;
    const id = this.createdId;
    await this.openRoute(data.buildMainInfoPath(id));
    await this.waitForMainInfo();
    await this.click(this.configMenuButton);
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: data.menu.delete }),
    );
    const deleted = this.startAppResponseWait('DELETE', data.requests.buildDelete(id));
    await this.click(
      this.page.locator('app-delete-modal app-button').filter({ hasText: data.menu.delete }),
    );
    await this.checkEqual((await deleted()).ok(), true, `конфигурация ${id} удалена`);
    this.createdId = undefined;
  }

  /**
   * Сценарий AA-900648-001: вкладка "ECU PROFILES" конфигурации без профилей показывает плейсхолдер.
   * @param fixtures Подготовленная страница конфигурации и текст ожидаемого результата 1.2.
   */
  static async checkEcuProfilesPlaceholder({
    configurationEcuProfilesPlaceholderPage: page,
    expectedResult,
  }: ConfigurationEcuProfilesPlaceholderFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "ECU PROFILES".
    await page.click(page.getConfigTab(data.tabs.ecuProfiles));
    await page.checkUrl(page.page, data.buildEcuProfilesUrl(page.configId));
    // 1.1: плейсхолдер с заголовком "No ECU Profiles to display".
    await page.checkVisibility(page.placeholder, data.expected.placeholderTitle);
    await page.checkText(
      page.placeholderTitle,
      data.texts.placeholderTitle,
      data.expected.placeholderTitle,
    );
    // 1.2: в плейсхолдере текст "No ECU Profile is currently using this configuration.".
    await page.checkText(page.placeholderMessage, data.texts.placeholderMessage, expectedResult);
  }
}
