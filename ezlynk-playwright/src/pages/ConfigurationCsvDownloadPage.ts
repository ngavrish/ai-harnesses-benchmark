import { test, type Download, type Locator, type Page } from '@playwright/test';
import {
  CONFIGURATION_CSV_DOWNLOAD as data,
  type DownloadedCsv,
} from '../testdata/configurationCsvDownload.js';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.js';
import { ConfigurationMainInfoPage } from './ConfigurationMainInfoPage.js';

type ConfigurationCsvDownloadFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationCsvDownloadFixtures.js').test>[2]
>[0];

/**
 * Скачивание CSV-файла конфигурации на вкладке "MAIN INFO" (AA-900636-001): ссылка "Download" есть у
 * custom- и extended-конфигураций и отсутствует у default; Cleanup удаляет скачанные файлы.
 */
export class ConfigurationCsvDownloadPage extends ConfigurationMainInfoPage {
  /** Файлы, скачанные в шагах 1 и 3 (для Cleanup). */
  private readonly csvDownloads: Download[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
  }

  /**
   * Находит ссылку скачивания CSV-файла в блоке "CONFIGURATION INFO".
   * @returns Локатор ссылки.
   */
  get downloadLink(): Locator {
    return this.configurationInfoPanel.locator(data.selectors.downloadLink);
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
   * Открывает страницу конфигурации кликом по имени в списке "Configurations" (без выбора вкладки) и
   * дожидается блока "CONFIGURATION INFO".
   * @param name Имя конфигурации.
   */
  async openConfigurationPage(name: string): Promise<void> {
    await this.openConfigurationsList();
    const row = await this.scrollToConfiguration(name);
    await this.click(row.first().locator('.name-cell-title'));
    await test.step(`Дождаться страницы конфигурации [имя=${name}]`, () =>
      this.page.waitForURL(mainInfo.configPageUrl));
    await this.waitFor(
      this.page
        .locator(mainInfo.selectors.lastCrumb)
        .filter({ hasText: mainInfo.buildExactPattern(name) }),
    );
    await this.waitFor(this.configurationInfoPanel);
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
