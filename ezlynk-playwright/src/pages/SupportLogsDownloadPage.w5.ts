import { test, type Download, type Locator, type Page, type Response } from '@playwright/test';
import { stat } from 'node:fs/promises';
import { SUPPORT_LOGS_DOWNLOAD as data } from '../testdata/supportLogsDownload.js';
import { WebPageObject } from './WebPageObject.w5.js';

type SupportLogsDownloadFixtures = Parameters<
  Parameters<typeof import('../testdata/supportLogsDownloadFixtures.w5.js').test>[2]
>[0];

/** Итог скачивания файла одного типа лога. */
type LogTypeDownload = {
  type: string;
  fileName: string;
  downloaded: boolean;
  hasContent: boolean;
};

/**
 * Экранирует строку для точного совпадения в регулярном выражении.
 * @param value Исходная строка.
 * @returns Строка, безопасная для RegExp.
 */
function formatRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Строит выражение имени файла лога заданного типа ("685_allLogs 2026-10-20 16:46:57.zip").
 * @param type Тип лога.
 * @returns Регулярное выражение имени файла.
 */
function formatLogFilePattern(type: string): RegExp {
  return new RegExp(`^\\s*\\d+_${formatRegExpLiteral(type)}\\s`);
}

/**
 * Строит имя, под которым браузер сохраняет файл: ":" в отображаемом имени заменяется на "_".
 * @param displayedName Имя файла в столбце "Log Files".
 * @returns Ожидаемое имя скачанного файла.
 */
function formatSavedFileName(displayedName: string): string {
  return displayedName.replace(/:/g, '_');
}

/** Страница администратора "Mobile and AA Logs" (меню "Support Logs") и скачивание файлов логов. */
export class SupportLogsDownloadPage extends WebPageObject {
  /** Скачивания, начатые в этом тесте (удаляются в Cleanup). */
  private readonly downloads: Download[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки списка логов.
   * @returns Локатор строк.
   */
  get logRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит файлы заданного типа в столбце "Log Files".
   * @param scope Область поиска (страница или строка).
   * @param type Тип лога.
   * @returns Локатор файлов.
   */
  getLogFiles(scope: Page | Locator, type: string): Locator {
    return scope.locator('.log-file-view', { hasText: formatLogFilePattern(type) });
  }

  /**
   * Находит первую сверху строку, где в столбце "Log Files" есть файл заданного типа.
   * @param type Тип лога.
   * @returns Локатор строки.
   */
  getFirstRowWithType(type: string): Locator {
    return this.logRows.filter({ has: this.getLogFiles(this.page, type) }).first();
  }

  /**
   * Сопоставляет ответ стенда с запросом списка логов.
   * @param response Ответ стенда.
   * @returns Признак успешного GET списка логов.
   */
  isListResponse(response: Response): boolean {
    return (
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === data.api.list &&
      response.ok()
    );
  }

  /**
   * Выполняет вход администратором.
   */
  async logIn(): Promise<void> {
    const { baseUrl, adminEmail, adminPassword } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), adminEmail, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), adminPassword, {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает "Mobile and AA Logs" через меню "Support Logs" и дожидается списка.
   */
  async openSupportLogs(): Promise<void> {
    const listed = this.page.waitForResponse((response) => this.isListResponse(response), {
      timeout: data.loginTimeoutMs,
    });
    listed.catch(() => undefined);
    await this.click(this.page.locator(`a.sidebar-item[href="${data.routes.list}"]`));
    await test.step(`Дождаться списка логов [api=${data.api.list}]`, () => listed);
    await this.checkUrl(this.page, new RegExp(`${data.routes.list}(\\?|$)`));
    await this.checkTitle(this.page, data.pageTitle);
    await this.waitFor(this.logRows.first());
  }

  /**
   * Шаг 1: находит первую сверху строку с файлом типа и читает имя этого файла.
   * @param type Тип лога.
   * @returns Локатор файла в найденной строке и его отображаемое имя.
   */
  async findFirstLogFile(type: string): Promise<{ file: Locator; displayedName: string }> {
    const file = this.getLogFiles(this.getFirstRowWithType(type), type).first();
    await this.waitFor(file);
    const displayedName = (
      await test.step(`Прочитать имя файла лога [тип=${type}]`, () => file.innerText())
    ).trim();
    return { file, displayedName };
  }

  /**
   * Шаг 2: нажимает файл и дожидается его скачивания.
   * @param type Тип лога.
   * @param file Локатор файла в столбце "Log Files".
   * @returns Скачивание файла.
   */
  async saveLogFile(type: string, file: Locator): Promise<Download> {
    const pendingDownload = this.page.waitForEvent('download', {
      timeout: data.requestTimeoutMs,
    });
    pendingDownload.then((download) => this.downloads.push(download)).catch(() => undefined);
    const fetched = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        data.api.fileDownload.test(new URL(response.url()).pathname),
      { timeout: data.requestTimeoutMs },
    );
    fetched.catch(() => undefined);
    await this.click(file);
    await test.step(`Дождаться ответа скачивания файла [тип=${type}]`, () => fetched);
    return test.step(`Дождаться скачивания файла [тип=${type}]`, () => pendingDownload);
  }

  /**
   * Читает итог скачивания: файл сохранён без ошибки и не пуст.
   * @param type Тип лога.
   * @param download Скачивание файла.
   * @returns Итог скачивания файла.
   */
  async readDownloadResult(type: string, download: Download): Promise<LogTypeDownload> {
    return test.step(`Прочитать скачанный файл [тип=${type}]`, async () => {
      const failure = await download.failure();
      const size = failure ? 0 : (await stat(await download.path())).size;
      return {
        type,
        fileName: download.suggestedFilename(),
        downloaded: failure === null,
        hasContent: size > 0,
      };
    });
  }

  /**
   * Выполняет Preconditions: вход администратором, страница "Mobile and AA Logs".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openSupportLogs();
  }

  /**
   * Выполняет Cleanup: удаляет только файлы, скачанные в этом тесте.
   */
  async clearDownloadedFiles(): Promise<void> {
    for (const download of this.downloads.splice(0)) {
      await test.step(`Очистить скачанный файл [файл=${download.suggestedFilename()}]`, () =>
        download.delete());
    }
  }

  /**
   * Сценарий AA-901168-001: файл каждого доступного типа лога скачивается.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEveryLogTypeDownload({
    supportLogsDownloadPage: page,
    expectedResult,
  }: SupportLogsDownloadFixtures): Promise<void> {
    // Шаг 1: первая сверху строка с файлом каждого типа.
    const found: { type: string; file: Locator; displayedName: string }[] = [];
    for (const type of data.logTypes) {
      found.push({ type, ...(await page.findFirstLogFile(type)) });
    }
    // Шаг 2: нажать файл соответствующего типа в каждой найденной строке.
    const actual: LogTypeDownload[] = [];
    for (const { type, file } of found) {
      const download = await page.saveLogFile(type, file);
      actual.push(await page.readDownloadResult(type, download));
    }
    // 2.1 Для каждого типа скачивается файл выбранного тестового лога.
    await page.checkDeepEqual(
      actual,
      found.map(({ type, displayedName }) => ({
        type,
        fileName: formatSavedFileName(displayedName),
        downloaded: true,
        hasContent: true,
      })),
      `Скачанные файлы логов [типы=${data.logTypes.join(',')}]`,
      expectedResult,
    );
  }
}
