import { test, type Download, type Locator, type Page } from '@playwright/test';
import { BALANCE_HISTORY_CSV as data } from '../testdata/balanceHistoryCsv.js';
import { WebPageObject } from './WebPageObject.js';

type BalanceHistoryCsvFixtures = Parameters<
  Parameters<typeof import('../testdata/balanceHistoryCsvFixtures.js').test>[2]
>[0];

/** Признаки скачанного отчёта: префикс имени, расширение и первая строка файла. */
type SavedReport = { fileNamePrefix: string; extension: string; firstLine: string };

/** Экран "Balance History" техника: отчёт об изменениях баланса токенов и кнопка "Download CSV". */
export class BalanceHistoryCsvPage extends WebPageObject {
  /** Скачивания этого теста — их удаляет Cleanup. */
  protected readonly downloads: Download[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит количество токенов в верхнем меню.
   * @returns Локатор баланса компании.
   */
  get balanceToggle(): Locator {
    return this.page.locator('[title^="Your company balance"]').first();
  }

  /**
   * Находит пункт "Balance history" выпадающего меню баланса.
   * @returns Локатор пункта меню.
   */
  get balanceHistoryMenuItem(): Locator {
    return this.page
      .locator('li a')
      .filter({ hasText: new RegExp(`^\\s*${data.menuItem}\\s*$`, 'u') });
  }

  /**
   * Находит заголовок экрана в верхней панели.
   * @returns Локатор заголовка.
   */
  get screenTitle(): Locator {
    return this.page.locator('.top-bar-container__title');
  }

  /**
   * Находит кнопку "Download CSV".
   * @returns Локатор кнопки.
   */
  get downloadCsvButton(): Locator {
    return this.page
      .locator('app-button-icon.download-button')
      .filter({ hasText: data.downloadButton });
  }

  /**
   * Находит глобальный спиннер загрузки, пока он виден.
   * @returns Локатор видимого спиннера.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Выполняет вход техником A и выбирает портал техника ("Access now"), если открылся выбор портала.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Выполняет Preconditions: вход техником A и экран "Balance History" через баланс в верхнем меню.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await test.step(`Дождаться загрузки портала [баланс=${'Your company balance'}]`, async () => {
      // До загрузки данных пользователя body держит класс global-loading, спиннер перехватывает клики.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
      await this.balanceToggle.waitFor({ timeout: data.loginTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
    });
    await this.click(this.balanceToggle);
    await this.click(this.balanceHistoryMenuItem);
    await test.step(`Дождаться экрана истории баланса [путь=${data.routes.balanceReport}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.balanceReport, {
        timeout: data.loginTimeoutMs,
      });
      await this.screenTitle
        .filter({ hasText: data.screenTitle })
        .waitFor({ timeout: data.loginTimeoutMs });
      await this.downloadCsvButton.waitFor({ timeout: data.loginTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Шаг 1: нажимает "Download CSV" и сохраняет скачанный файл.
   * @returns Префикс имени, расширение и первая строка скачанного файла.
   */
  async saveReport(): Promise<SavedReport> {
    const pendingDownload = this.page.waitForEvent('download', {
      timeout: data.downloadTimeoutMs,
    });
    await this.click(this.downloadCsvButton);
    const download =
      await test.step(`Дождаться скачивания файла [кнопка=${data.downloadButton}]`, () =>
        pendingDownload);
    this.downloads.push(download);
    const fileName = download.suggestedFilename();
    const content = await test.step(`Прочитать скачанный файл [файл=${fileName}]`, async () => {
      const chunks: Buffer[] = [];
      const stream = await download.createReadStream();
      for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
      return Buffer.concat(chunks).toString('utf8');
    });
    const dot = fileName.lastIndexOf('.');
    return {
      fileNamePrefix: fileName.slice(0, data.report.fileNamePrefix.length),
      extension: dot === -1 ? '' : fileName.slice(dot).toLowerCase(),
      // trim() снимает и BOM в начале файла.
      firstLine: (content.trim().split(/\r?\n/u)[0] ?? '').trim(),
    };
  }

  /**
   * Cleanup: удаляет только файлы, скачанные в этом тесте.
   */
  async clearDownloadedFiles(): Promise<void> {
    for (const download of this.downloads.splice(0)) await download.delete();
  }

  /**
   * Сценарий AA-901049-001: "Download CSV" скачивает CSV-отчёт истории баланса.
   * @param fixtures Подготовленный экран "Balance History" и текст ожидаемого результата 1.1.
   */
  static async checkBalanceHistoryCsvDownload({
    balanceHistoryCsvPage: page,
    expectedResult,
  }: BalanceHistoryCsvFixtures): Promise<void> {
    // Шаг 1: нажать "Download CSV".
    const saved = await page.saveReport();
    // 1.1: в загрузках CSV-отчёт истории баланса.
    await page.checkDeepEqual(
      saved,
      data.report,
      'Скачанный CSV-отчёт истории баланса',
      expectedResult,
    );
  }
}
