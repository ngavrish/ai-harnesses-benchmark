import { test, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  CONFIGURATIONS_LIST_CONTENT as data,
  type ExpectedConfiguration,
} from '../testdata/configurationsListContent.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w6-1.js';

type ConfigurationsListContentFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationsListContentFixtures.w6.js').test>[2]
>[0];

/**
 * Страница "Configurations" техника A (AA-900622-001): переход из бокового меню и строки списка
 * конфигураций; Preconditions создают свою Custom ECM-конфигурацию, Cleanup удаляет её.
 */
export class ConfigurationsListContentPage extends ConfigurationCreationPage {
  /** Время появления текущего шага визарда "Add configuration" по performance.now() браузера. */
  private configStepShownAt = 0;
  /** Имя своей Custom ECM-конфигурации кейса. */
  readonly customConfigName: string;
  /** Идентификатор созданной Custom ECM-конфигурации (для Cleanup). */
  private customConfigId: number | undefined;
  /** Общее число конфигураций техника по ответу списка (граница догрузки). */
  private totalCount = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.customConfigName = data.buildCustomConfigName(attempt);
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
   * Находит имя конфигурации в строке.
   * @param row Строка таблицы.
   * @returns Локатор имени.
   */
  getRowName(row: Locator): Locator {
    return row.locator('.name-cell-title');
  }

  /**
   * Находит бейдж типа конфигурации в строке (столбец "Type").
   * @param row Строка таблицы.
   * @returns Локатор бейджа типа.
   */
  getRowType(row: Locator): Locator {
    return row.locator('.type-cell app-badge');
  }

  /**
   * Находит бейдж модуля конфигурации в строке (столбец "Module").
   * @param row Строка таблицы.
   * @returns Локатор бейджа модуля.
   */
  getRowModule(row: Locator): Locator {
    return row.locator('.module-cell app-badge');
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
   * Находит переключатель шага "1. Select type and module" по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-custom", "module-ecm").
   * @returns Локатор метки переключателя.
   */
  getConfigRadio(suffix: string): Locator {
    return this.wizardStep.locator(`app-radio[test-id$="_radio_${suffix}"] label`);
  }

  /**
   * Находит строку Cal ID кейса на шаге "4. Link Cal IDs".
   * @returns Локатор строки Cal ID.
   */
  get configCalIdItem(): Locator {
    return this.wizardStep.locator('.data-list-item').filter({
      has: this.page.locator('.calid-name-column', {
        hasText: data.buildExactPattern(data.configWizard.calId),
      }),
    });
  }

  /**
   * Ставит ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод.
   * @param path Точный путь API.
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
  async recordConfigStepShown(): Promise<void> {
    this.configStepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Дожидается задержки app-button после появления шага: более раннее нажатие стенд отбрасывает.
   */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, () =>
      this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: this.configStepShownAt, ms: data.buttonClickDelayMs },
        { timeout: data.slowResponseTimeoutMs },
      ));
  }

  /**
   * Нажимает "Next" шага визарда после задержки и дожидается следующего шага.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitConfigStep(nextTitle: RegExp): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.getFooterButton('_next'));
    await this.checkText(this.wizardTitle, nextTitle);
    await this.recordConfigStepShown();
  }

  /**
   * Скачивает sample_config.csv ссылкой "Sample file" шага загрузки. Временный файл загрузки — без
   * расширения, а поле принимает только .csv, поэтому файл передаётся буфером с исходным именем.
   * @returns Файл для поля загрузки: имя, тип и содержимое.
   */
  async saveSampleFile(): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
    const { sampleFileName } = data.configWizard;
    const pending = this.page.waitForEvent('download', { timeout: data.slowResponseTimeoutMs });
    pending.catch(() => undefined);
    await this.click(this.wizardStep.locator('.sample-config-link'));
    const download = await test.step(`Дождаться файла [имя=${sampleFileName}]`, () => pending);
    await this.checkEqual(
      download.suggestedFilename(),
      sampleFileName,
      'имя файла примера конфигурации',
    );
    const buffer = await readFile(await download.path());
    return { name: sampleFileName, mimeType: 'text/csv', buffer };
  }

  /**
   * Создаёт свою Custom ECM-конфигурацию визардом "Add configuration": тип и модуль →
   * sample_config.csv → имя → Cal ID → "Next" → "Create"; id берётся из ответа на "Create".
   */
  async createCustomConfig(): Promise<void> {
    const { titles, buttons } = data.configWizard;
    const listed = this.startAppResponseWait('GET', data.api.configurations);
    await this.openRoute(data.routes.configurations);
    await listed();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.getConfigRadio('type-custom'));
    await this.recordConfigStepShown();
    await this.click(this.getConfigRadio('type-custom'));
    await this.click(this.getConfigRadio('module-ecm'));
    await this.submitConfigStep(titles.upload);
    const file = await this.saveSampleFile();
    const validated = this.startAppResponseWait('POST', data.api.validateConfigFile);
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    await this.checkEqual((await validated()).ok(), true, 'файл конфигурации принят стендом');
    await this.waitFor(this.wizardStep.locator('app-file-uploader app-single-file'));
    await this.submitConfigStep(titles.name);
    await this.fill(
      this.wizardStep.locator('input[formcontrolname="name"]'),
      this.customConfigName,
    );
    await this.submitConfigStep(titles.calIds);
    await this.click(this.configCalIdItem);
    await this.waitFor(this.configCalIdItem.locator('.calid-icon-column img[src*="blue-tick"]'));
    await this.submitConfigStep(titles.comments);
    await this.submitConfigStep(titles.notes);
    const created = this.startAppResponseWait('POST', data.api.configurations);
    await this.waitForClickDelay();
    await this.click(
      this.wizardStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(buttons.create) }),
    );
    const response = await created();
    await this.checkEqual(response.ok(), true, 'своя Custom ECM-конфигурация создана');
    const id = ((await response.json()) as { id: number }).id;
    this.customConfigId = id;
    const infoPath = data.routes.buildConfigInfo(id);
    await test.step(`Дождаться страницы конфигурации [путь=${infoPath}]`, () =>
      this.page.waitForURL((url) => url.pathname === infoPath, {
        timeout: data.slowResponseTimeoutMs,
      }));
  }

  /**
   * Удаляет конфигурацию на её странице: 3dot → "Delete" → "Delete" в окне подтверждения.
   * @param id Идентификатор конфигурации, созданной этим прогоном.
   */
  async deleteConfig(id: number): Promise<void> {
    const deleteText = data.buildExactPattern(data.configWizard.buttons.delete);
    const loaded = this.startAppResponseWait('GET', data.api.buildConfig(id));
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.page.locator('app-context-menu-item').filter({ hasText: deleteText }));
    const deleted = this.startAppResponseWait('DELETE', data.api.buildConfig(id));
    await this.click(
      this.page.locator('app-delete-modal app-button').filter({ hasText: deleteText }),
    );
    await this.checkEqual((await deleted()).ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Выполняет Preconditions: вход техником A ("Access now" → "Customers"), создание своей
   * Custom ECM-конфигурации и возврат на стартовую страницу "Customers".
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackListResponse(data.api.customers);
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    await this.createCustomConfig();
    const startPage = this.trackListResponse(data.api.customers);
    await this.openRoute(data.routes.customers);
    await this.waitForListLoaded(data.api.customers, startPage);
    await this.waitFor(this.configurationsMenuLink);
  }

  /**
   * Шаг 1: открывает "Configurations" в боковом меню и запоминает общее число конфигураций.
   */
  async openConfigurationsFromMenu(): Promise<void> {
    const firstPage = this.trackConfigurationsPage(0);
    await this.click(this.configurationsMenuLink);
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
    });
    return row;
  }

  /**
   * Проверяет пункт 1.1 для одной конфигурации: строка в списке, её тип и модуль.
   * @param expectedRow Ожидаемая строка.
   * @param expectedResult Текст шага проверки с номером пункта.
   */
  async checkConfigurationRow(
    expectedRow: ExpectedConfiguration,
    expectedResult: string,
  ): Promise<void> {
    const row = await this.scrollToConfiguration(expectedRow.name);
    await this.checkElementCount(row, 1, expectedResult);
    await this.checkVisibility(this.getRowName(row), expectedResult);
    await this.checkText(
      this.getRowType(row),
      data.buildExactPattern(expectedRow.type),
      expectedResult,
    );
    await this.checkText(
      this.getRowModule(row),
      data.buildExactPattern(expectedRow.module),
      expectedResult,
    );
  }

  /**
   * Cleanup: удаляет свою Custom ECM-конфигурацию кейса (только имя с меткой прогона).
   */
  async deleteCustomConfig(): Promise<void> {
    const id = this.customConfigId;
    if (id === undefined || !isRunName(this.customConfigName)) return;
    await this.deleteConfig(id);
    this.customConfigId = undefined;
  }

  /**
   * Сценарий AA-900622-001: "Configurations" в боковом меню показывает default-конфигурации и
   * custom/extended-конфигурации активного техника (1.1).
   * @param fixtures Стартовая страница "Customers" техника A и текст пункта 1.1.
   */
  static async checkConfigurationsListContent({
    configurationsListContentPage: page,
    expectedResult,
  }: ConfigurationsListContentFixtures): Promise<void> {
    // Шаг 1: открыть "Configurations" в боковом меню.
    await page.openConfigurationsFromMenu();
    const [defaultEcm, defaultTcm, custom, extended] = data.buildExpectedRows(
      page.customConfigName,
    );
    if (!defaultEcm || !defaultTcm || !custom || !extended)
      throw new Error('Не заданы ожидаемые конфигурации кейса');
    // 1.1: default-конфигурации ECM и TCM.
    await page.checkConfigurationRow(defaultEcm, data.buildRowStep(defaultEcm));
    await page.checkConfigurationRow(defaultTcm, data.buildRowStep(defaultTcm));
    // 1.1: custom-конфигурация активного техника.
    await page.checkConfigurationRow(custom, data.buildRowStep(custom));
    // 1.1: extended-конфигурация активного техника.
    await page.checkConfigurationRow(extended, data.buildRowStep(extended));
    await page.checkVisibility(page.findRow(extended.name), expectedResult);
  }
}
