import { test, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { CONFIGURATION_ROW_CONTENT as data } from '../testdata/configurationRowContent.w8.js';
import { isRunName } from '../testdata/runData.w5.js';
import { SWITCH_CUSTOM_CONFIG as wizardData } from '../testdata/switchCustomConfig.w7.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w8.js';

/** Файл для поля загрузки конфигурации: имя, тип и содержимое. */
type UploadFile = { name: string; mimeType: string; buffer: Buffer };

/**
 * Страница "Configurations" техника A: Preconditions создают свою Custom ECM-конфигурацию с меткой
 * прогона через визард "Add configuration" и открывают список, Cleanup удаляет её по id через UI.
 */
export class ConfigurationRowContentPage extends ConfigurationCreationPage {
  /** Номер повтора и попытки теста (для имён данных кейса в подклассах). */
  protected readonly attempt: number;
  /** Имя своей Custom ECM-конфигурации кейса. */
  readonly customConfigName: string;
  /** Идентификатор созданной Custom ECM-конфигурации из ответа на "Create" (для Cleanup). */
  private customConfigId: number | undefined;
  /** Общее число конфигураций техника по ответу списка (граница догрузки). */
  protected totalCount = 0;
  /** Момент появления текущего шага визарда "Add configuration" по часам браузера. */
  private ownConfigStepShownAt = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   * @param customConfigName Имя своей конфигурации с меткой прогона.
   */
  constructor(page: Page, attempt: number, customConfigName: string) {
    super(page);
    this.attempt = attempt;
    this.customConfigName = customConfigName;
  }

  /**
   * Находит загруженные строки таблицы конфигураций.
   * @returns Локатор строк таблицы.
   */
  get rows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку таблицы конфигураций по точному имени.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  findRow(name: string): Locator {
    return this.rows.filter({
      has: this.page.locator('.name-cell-title', { hasText: data.buildExactPattern(name) }),
    });
  }

  /**
   * Находит отображаемый шаг визарда "Add configuration".
   * @returns Локатор шага.
   */
  get ownConfigStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок отображаемого шага визарда "Add configuration".
   * @returns Локатор заголовка.
   */
  get ownConfigStepTitle(): Locator {
    return this.ownConfigStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "Next" отображаемого шага визарда "Add configuration".
   * @returns Локатор кнопки.
   */
  get ownConfigNextButton(): Locator {
    return this.ownConfigStep.locator('app-modal-footer app-button[test-id$="_next"]');
  }

  /**
   * Находит переключатель шага "1. Select type and module" по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-custom", "module-ecm").
   * @returns Локатор метки переключателя.
   */
  getOwnConfigRadio(suffix: string): Locator {
    return this.ownConfigStep.locator(`app-radio[test-id$="_radio_${suffix}"] label`);
  }

  /**
   * Находит строку Cal ID кейса на шаге "4. Link Cal IDs".
   * @returns Локатор строки Cal ID.
   */
  get ownConfigCalIdItem(): Locator {
    return this.ownConfigStep.locator('.data-list-item').filter({
      has: this.page.locator('.calid-name-column', {
        hasText: wizardData.buildExactPattern(wizardData.calId),
      }),
    });
  }

  /**
   * Ставит ожидание ответа стенда на запрос, отправленный приложением (метод и точный путь).
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  waitForAppResponse(method: string, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase(),
      { timeout: wizardData.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться ответа стенда [путь=${path}]`, () => pending);
  }

  /**
   * Запоминает момент появления шага визарда по часам браузера.
   */
  private async recordOwnConfigStepShown(): Promise<void> {
    this.ownConfigStepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Дожидается задержки app-button после появления шага: более раннее нажатие стенд отбрасывает.
   */
  private async waitForOwnConfigClickDelay(): Promise<void> {
    const since = this.ownConfigStepShownAt;
    await test.step(`Дождаться задержки кнопки [мс=${wizardData.buttonClickDelayMs}]`, () =>
      this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: since, ms: wizardData.buttonClickDelayMs },
        { timeout: wizardData.slowResponseTimeoutMs },
      ));
  }

  /**
   * Нажимает "Next" шага визарда после задержки и дожидается следующего шага.
   * @param nextTitle Заголовок следующего шага.
   */
  private async submitOwnConfigStep(nextTitle: RegExp): Promise<void> {
    await this.waitForOwnConfigClickDelay();
    await this.click(this.ownConfigNextButton);
    await this.checkText(this.ownConfigStepTitle, nextTitle);
    await this.recordOwnConfigStepShown();
  }

  /**
   * Скачивает sample_config.csv ссылкой "Sample file" шага загрузки. Временный файл загрузки — без
   * расширения, а поле принимает только .csv, поэтому файл передаётся буфером с исходным именем.
   * @returns Файл для поля загрузки.
   */
  private async saveSampleFile(): Promise<UploadFile> {
    const { sampleFileName } = wizardData.configWizard;
    const pending = this.page.waitForEvent('download', {
      timeout: wizardData.slowResponseTimeoutMs,
    });
    pending.catch(() => undefined);
    await this.click(this.ownConfigStep.locator('.sample-config-link'));
    const download = await test.step(`Дождаться скачивания файла [файл=${sampleFileName}]`, () =>
      pending);
    await this.checkEqual(download.suggestedFilename(), sampleFileName, 'имя файла примера');
    const buffer = await readFile(await download.path());
    return { name: sampleFileName, mimeType: 'text/csv', buffer };
  }

  /**
   * Создаёт свою Custom ECM-конфигурацию через визард "Add configuration": тип и модуль →
   * sample_config.csv → имя → Cal ID → "Next" → "Create"; id берётся из ответа на "Create".
   */
  async createOwnCustomConfig(): Promise<void> {
    const listed = this.waitForAppResponse('GET', wizardData.api.configs);
    await this.openRoute(wizardData.routes.configurations);
    await listed();
    await this.visibleSpinner.first().waitFor({
      state: 'hidden',
      timeout: wizardData.slowResponseTimeoutMs,
    });
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.getOwnConfigRadio('type-custom'));
    await this.recordOwnConfigStepShown();
    await this.click(this.getOwnConfigRadio('type-custom'));
    await this.click(this.getOwnConfigRadio('module-ecm'));
    const { titles } = wizardData.configWizard;
    await this.submitOwnConfigStep(titles.upload);
    const file = await this.saveSampleFile();
    const validated = this.waitForAppResponse('POST', wizardData.api.validateConfigFile);
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.ownConfigStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    const validation = await validated();
    await this.checkEqual(validation.ok(), true, 'файл конфигурации принят стендом');
    await this.waitFor(this.ownConfigStep.locator('app-file-uploader app-single-file'));
    await this.submitOwnConfigStep(titles.name);
    await this.fill(
      this.ownConfigStep.locator('input[formcontrolname="name"]'),
      this.customConfigName,
    );
    await this.submitOwnConfigStep(titles.calIds);
    await this.click(this.ownConfigCalIdItem);
    await this.waitFor(this.ownConfigCalIdItem.locator('.calid-icon-column img[src*="blue-tick"]'));
    await this.submitOwnConfigStep(titles.comments);
    await this.submitOwnConfigStep(titles.notes);
    const created = this.waitForAppResponse('POST', wizardData.api.configs);
    await this.waitForOwnConfigClickDelay();
    await this.click(
      this.ownConfigStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: wizardData.buildExactPattern(wizardData.buttons.create) }),
    );
    const response = await created();
    await this.checkEqual(response.ok(), true, `конфигурация ${this.customConfigName} создана`);
    const id = ((await response.json()) as { id: number }).id;
    this.customConfigId = id;
    const path = wizardData.routes.buildConfigInfo(id);
    await test.step(`Дождаться страницы конфигурации [путь=${path}]`, () =>
      this.page.waitForURL((url) => url.pathname === path, {
        timeout: wizardData.slowResponseTimeoutMs,
      }));
  }

  /**
   * Подписывается на ответ GET списка конфигураций с заданным смещением.
   * @param skip Смещение страницы списка.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackConfigurationsPage(skip: number): Promise<Response> {
    return this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.configurations &&
          Number(url.searchParams.get('skip') ?? '0') === skip
        );
      },
      { timeout: data.loadTimeoutMs },
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, создание своей Custom ECM-конфигурации и открытие
   * списка "Configurations" с запоминанием общего числа конфигураций из ответа приложению.
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackListResponse(data.api.customers);
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    await this.createOwnCustomConfig();
    const firstPage = this.trackConfigurationsPage(0);
    await this.openRoute(data.routes.configurations);
    await this.waitForListLoaded(data.api.configurations, firstPage);
    const body = (await (await firstPage).json()) as { countTotal: number };
    this.totalCount = body.countTotal;
    await this.checkTitle(this.page, data.pageTitle);
  }

  /**
   * Догружает список прокруткой, пока строка с именем не появится или не загрузятся все записи.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  async scrollToConfiguration(name: string): Promise<Locator> {
    const row = this.findRow(name);
    await test.step(`Прокрутить список до конфигурации [имя=${name}]`, async () => {
      let loaded = await this.rows.count();
      while ((await row.count()) === 0 && loaded < this.totalCount) {
        const nextPage = this.trackConfigurationsPage(loaded);
        await this.rows.last().scrollIntoViewIfNeeded();
        await nextPage;
        await this.rows.nth(loaded).waitFor({ timeout: data.loadTimeoutMs });
        loaded = await this.rows.count();
      }
      await row.first().scrollIntoViewIfNeeded();
    });
    return row;
  }

  /**
   * Удаляет свою конфигурацию на её странице: 3dot → "Delete" → "Delete" в окне подтверждения.
   * @param id Идентификатор конфигурации из ответа на "Create".
   */
  async deleteOwnConfigById(id: number): Promise<void> {
    const loaded = this.waitForAppResponse('GET', wizardData.api.buildConfig(id));
    await this.openRoute(wizardData.routes.buildConfigInfo(id));
    await loaded();
    await this.visibleSpinner.first().waitFor({
      state: 'hidden',
      timeout: wizardData.slowResponseTimeoutMs,
    });
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(
      this.page
        .locator('app-context-menu-item')
        .filter({ hasText: wizardData.buildExactPattern(wizardData.menu.delete) }),
    );
    const deleted = this.waitForAppResponse('DELETE', wizardData.api.buildConfig(id));
    await this.click(
      this.page
        .locator('app-delete-modal app-button')
        .filter({ hasText: wizardData.buildExactPattern(wizardData.buttons.delete) }),
    );
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Cleanup: удаляет только свою Custom ECM-конфигурацию этого прогона (id из ответа на "Create",
   * имя с меткой прогона).
   */
  async deleteCustomConfig(): Promise<void> {
    const id = this.customConfigId;
    if (id === undefined || !isRunName(this.customConfigName)) return;
    await this.deleteOwnConfigById(id);
    this.customConfigId = undefined;
  }
}
