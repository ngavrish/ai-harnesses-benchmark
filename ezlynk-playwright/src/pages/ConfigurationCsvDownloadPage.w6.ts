import { test, type Download, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  CONFIGURATION_CSV_DOWNLOAD as data,
  type DownloadedCsv,
} from '../testdata/configurationCsvDownload.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w6-1.js';

type ConfigurationCsvDownloadFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationCsvDownloadFixtures.w6.js').test>[2]
>[0];

/**
 * Скачивание CSV-файла конфигурации на вкладке "MAIN INFO" (AA-900636-001): ссылка "Download" есть у
 * custom- и extended-конфигураций и отсутствует у default. Preconditions создают свою Custom
 * ECM-конфигурацию визардом "Add configuration"; Cleanup удаляет скачанные файлы и её по id через UI.
 */
export class ConfigurationCsvDownloadPage extends ConfigurationCreationPage {
  /** Файлы, скачанные в шагах 1 и 3 (для Cleanup). */
  private readonly csvDownloads: Download[] = [];
  /** Время появления текущего шага визарда "Add configuration" по performance.now() браузера. */
  private configStepShownAt = 0;
  /** Имя своей Custom ECM-конфигурации кейса. */
  readonly customConfigName: string;
  /** Идентификатор созданной Custom ECM-конфигурации из ответа на "Create" (для Cleanup). */
  private customConfigId: number | undefined;
  /** Общее число конфигураций техника по ответу списка, который запросило приложение. */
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
   * Находит панель "CONFIGURATION INFO" страницы конфигурации.
   * @returns Локатор панели.
   */
  get configurationInfoPanel(): Locator {
    return this.page.locator(data.selectors.panel).filter({
      has: this.page.locator(data.selectors.panelHeader, {
        hasText: data.panelTitles.configurationInfo,
      }),
    });
  }

  /**
   * Находит ссылку скачивания CSV-файла в блоке "CONFIGURATION INFO".
   * @returns Локатор ссылки.
   */
  get downloadLink(): Locator {
    return this.configurationInfoPanel.locator(data.selectors.downloadLink);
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
   * Подписывается на ответ GET списка конфигураций с заданным смещением, который запросит приложение.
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
   * Сохраняет sample_config.csv по ссылке "Sample file" шага загрузки. Временный файл загрузки — без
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
  async deleteOwnConfigById(id: number): Promise<void> {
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
   * Открывает список "Configurations" и запоминает общее число записей из ответа, который запросило
   * само приложение.
   */
  async openConfigurationsList(): Promise<void> {
    const firstPage = this.trackConfigurationsPage(0);
    await this.openRoute(data.routes.configurations);
    await this.waitForListLoaded(data.api.configurations, firstPage);
    const body = (await (await firstPage).json()) as { countTotal: number };
    this.totalCount = body.countTotal;
  }

  /**
   * Выполняет Preconditions: вход техником A, создание своей Custom ECM-конфигурации и открытие
   * списка "Configurations".
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackListResponse(data.api.customers);
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    await this.createCustomConfig();
    await this.openConfigurationsList();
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
   * Находит строку конфигурации прокруткой списка и открывает её страницу кликом по имени.
   * @param name Имя конфигурации.
   */
  async clickConfigurationName(name: string): Promise<void> {
    const row = await this.scrollToConfiguration(name);
    await this.click(row.first().locator('.name-cell-title'));
    await test.step(`Дождаться страницы конфигурации [имя=${name}]`, () =>
      this.page.waitForURL(data.configPageUrl));
    await this.waitFor(
      this.page.locator(data.selectors.lastCrumb).filter({ hasText: data.buildExactPattern(name) }),
    );
  }

  /**
   * Preconditions: открывает вкладку "MAIN INFO" конфигурации — клик по имени в списке, затем вкладка.
   * @param name Имя конфигурации.
   */
  async openMainInfo(name: string): Promise<void> {
    await this.clickConfigurationName(name);
    await this.click(this.page.locator(data.selectors.tab).filter({ hasText: data.mainInfoTab }));
    await test.step(`Дождаться вкладки MAIN INFO [имя=${name}]`, () =>
      this.page.waitForURL(data.mainInfoUrl));
    await this.waitFor(this.configurationInfoPanel);
  }

  /**
   * Открывает страницу конфигурации кликом по имени в списке "Configurations" (без выбора вкладки) и
   * дожидается блока "CONFIGURATION INFO".
   * @param name Имя конфигурации.
   */
  async openConfigurationPage(name: string): Promise<void> {
    await this.openConfigurationsList();
    await this.clickConfigurationName(name);
    await this.waitFor(this.configurationInfoPanel);
  }

  /**
   * Нажимает ссылку скачивания CSV-файла и читает скачанный файл.
   * @param name Имя конфигурации (для названия шага).
   * @returns Расширение, первая строка и признак непустого содержимого.
   */
  async saveCsv(name: string): Promise<DownloadedCsv> {
    const pendingDownload = this.page.waitForEvent('download', {
      timeout: data.downloadTimeoutMs,
    });
    pendingDownload.catch(() => undefined);
    await this.click(this.downloadLink);
    const download = await test.step(`Дождаться скачивания файла [конфигурация=${name}]`, () =>
      pendingDownload);
    this.csvDownloads.push(download);
    const fileName = download.suggestedFilename();
    const content = await test.step(`Прочитать скачанный файл [файл=${fileName}]`, async () => {
      const chunks: Buffer[] = [];
      const stream = await download.createReadStream();
      for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
      return Buffer.concat(chunks).toString('utf8');
    });
    const dot = fileName.lastIndexOf('.');
    return {
      extension: dot === -1 ? '' : fileName.slice(dot).toLowerCase(),
      // trim() снимает и BOM в начале файла.
      firstLine: content.trim().split(/\r?\n/u)[0]?.trim() ?? '',
      nonEmpty: content.trim().length > 0,
    };
  }

  /**
   * Cleanup: удаляет из папки загрузок файлы, скачанные в шагах 1 и 3.
   */
  async deleteDownloads(): Promise<void> {
    for (const download of this.csvDownloads.splice(0)) {
      await test.step(`Очистить скачанный файл [файл=${download.suggestedFilename()}]`, () =>
        download.delete());
    }
  }

  /**
   * Cleanup: удаляет свою Custom ECM-конфигурацию кейса (только имя с меткой прогона) по id через UI.
   */
  async deleteCustomConfig(): Promise<void> {
    const id = this.customConfigId;
    if (id === undefined || !isRunName(this.customConfigName)) return;
    await this.deleteOwnConfigById(id);
    this.customConfigId = undefined;
  }

  /**
   * Сценарий AA-900636-001: скачивание CSV custom (1.1) и extended (2.1, 3.1); у default ссылки нет (4.1).
   * @param fixtures Открытая "MAIN INFO" своей custom-конфигурации и текст пункта 4.1.
   */
  static async checkCsvDownloadOnlyCustomExtended({
    configurationCsvDownloadPage: page,
    expectedResult,
  }: ConfigurationCsvDownloadFixtures): Promise<void> {
    // Шаг 1: скачать CSV custom-конфигурации — 1.1.
    const customCsv = await page.saveCsv(page.customConfigName);
    await page.checkDeepEqual(
      customCsv,
      data.expectedCsv,
      `CSV-файл custom-конфигурации "${page.customConfigName}"`,
      data.steps.customDownloaded,
    );
    // Шаг 2: открыть страницу extended-конфигурации — 2.1.
    await page.openConfigurationPage(data.extendedName);
    await page.checkUrl(page.page, data.mainInfoUrl, {}, data.steps.extendedMainInfo);
    await page.checkText(
      page.page.locator(data.activeTab),
      data.mainInfoTab,
      data.steps.extendedMainInfo,
    );
    // Шаг 3: скачать CSV extended-конфигурации — 3.1.
    const extendedCsv = await page.saveCsv(data.extendedName);
    await page.checkDeepEqual(
      extendedCsv,
      data.expectedCsv,
      `CSV-файл extended-конфигурации "${data.extendedName}"`,
      data.steps.extendedDownloaded,
    );
    // Шаг 4: открыть страницу default-конфигурации — 4.1, ссылки скачивания нет.
    await page.openConfigurationPage(data.defaultName);
    await page.checkElementCount(page.downloadLink, 0, expectedResult);
  }
}
