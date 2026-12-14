import { stat } from 'node:fs/promises';
import { test, type Download, type Locator, type Page } from '@playwright/test';
import { DTC_DEFINITIONS_DOWNLOAD as data } from '../testdata/dtcDefinitionsDownload.js';
import { WebPageObject } from './WebPageObject.js';

type DtcDefinitionsDownloadFixtures = Parameters<
  Parameters<typeof import('../testdata/dtcDefinitionsDownloadFixtures.js').test>[2]
>[0];

/** Результат скачивания в сравниваемом виде (пункт 1.1). */
type DownloadResult = {
  started: boolean;
  failure: string | null;
  fileName: string;
  hasContent: boolean;
};

/**
 * Страница администратора "DTC Definitions" (меню "Vehicle Configuration"): имя и версия текущего
 * файла и его скачивание нажатием на имя.
 */
export class DtcDefinitionsDownloadPage extends WebPageObject {
  /** Файлы, скачанные в ходе теста. */
  private readonly downloads: Download[] = [];

  /** Имя текущего файла, как оно записано на странице (без оформления заглавными буквами). */
  displayedName = '';

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит заголовок страницы "DTC Definitions".
   * @returns Локатор заголовка.
   */
  get pageTitle(): Locator {
    return this.page.locator('app-dtc-definitions .top-bar-container__title');
  }

  /**
   * Находит имя текущего файла (ссылка скачивания).
   * @returns Локатор имени файла.
   */
  get fileNameLink(): Locator {
    return this.page.locator('app-dtc-definitions .admin-config-subtitle__link');
  }

  /**
   * Находит подпись "File version" текущего файла.
   * @returns Локатор подписи версии.
   */
  get fileVersionInfo(): Locator {
    return this.page.locator('app-dtc-definitions .admin-config-subtitle__info');
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${data.accountName}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(
      this.page.locator('form app-button').filter({ hasText: data.loginButtonText }),
    );
    await test.step(`Дождаться входа в портал [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает "DTC Definitions" по адресу раздела (при размере окна теста боковое меню свёрнуто),
   * дожидается данных текущего файла, его имени и "File version", запоминает имя.
   */
  async openDtcDefinitions(): Promise<void> {
    const { baseUrl } = data.adminCredentials;
    const fileInfo = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.fileInfo && response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    await test.step(`Открыть раздел [путь=${data.routes.dtcDefinitions}]`, async () => {
      await this.page.goto(new URL(data.routes.dtcDefinitions, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await test.step(`Дождаться данных текущего файла [api=${data.api.fileInfo}]`, () => fileInfo);
    await this.checkText(this.pageTitle, data.pageTitle);
    await this.checkText(this.fileNameLink, /\S/);
    await this.checkText(this.fileVersionInfo, data.fileVersionPattern);
    this.displayedName = ((await this.fileNameLink.textContent()) ?? '').trim();
  }

  /**
   * Выполняет Preconditions: администратор вошёл, открыт раздел "DTC Definitions", на странице
   * показан файл текущей конфигурации (имя и "File version").
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openDtcDefinitions();
  }

  /**
   * Нажимает имя текущего файла и дожидается начала скачивания.
   * @returns Скачивание файла или undefined, если скачивание не началось.
   */
  async saveCurrentFile(): Promise<Download | undefined> {
    const pendingDownload = this.page
      .waitForEvent('download', { timeout: data.loginTimeoutMs })
      .catch(() => undefined);
    await this.click(this.fileNameLink);
    const download =
      await test.step(`Дождаться скачивания файла [файл=${this.displayedName}]`, () =>
        pendingDownload);
    if (download) this.downloads.push(download);
    return download;
  }

  /**
   * Читает результат скачивания: ошибку, имя файла (в нижнем регистре) и наличие содержимого.
   * @param download Скачивание файла или undefined, если оно не началось.
   * @returns Результат скачивания в сравниваемом виде.
   */
  readDownloadResult(download: Download | undefined): Promise<DownloadResult> {
    return test.step(`Прочитать результат скачивания [файл=${download?.suggestedFilename() ?? '—'}]`, async () => {
      if (!download) return { started: false, failure: null, fileName: '', hasContent: false };
      const failure = await download.failure();
      const size = failure ? 0 : (await stat(await download.path())).size;
      return {
        started: true,
        failure,
        fileName: download.suggestedFilename().toLowerCase(),
        hasContent: size > 0,
      };
    });
  }

  /**
   * Cleanup: удаляет файлы, скачанные в ходе теста.
   */
  async deleteDownloadedFiles(): Promise<void> {
    for (const download of this.downloads.splice(0)) await download.delete();
  }

  /**
   * Сценарий AA-901217-001: нажатие имени текущего файла "DTC Definitions" начинает скачивание,
   * имя скачанного файла совпадает с отображаемым без учёта регистра.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDownloadedFileName({
    dtcDefinitionsDownloadPage: page,
    expectedResult,
  }: DtcDefinitionsDownloadFixtures): Promise<void> {
    // Шаг 1: нажатие имени текущего файла.
    const download = await page.saveCurrentFile();
    const result = await page.readDownloadResult(download);
    // 1.1: скачивание началось и завершилось без ошибки, имя файла совпадает с отображаемым
    // (регистр не сравнивается).
    await page.checkDeepEqual(
      result,
      {
        started: true,
        failure: null,
        fileName: page.displayedName.toLowerCase(),
        hasContent: true,
      },
      data.expected.downloadedName,
      expectedResult,
    );
  }
}
