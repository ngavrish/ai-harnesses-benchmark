import { stat } from 'node:fs/promises';
import { expect, test, type Download, type Locator } from '@playwright/test';
import { SUPPORT_EMPLOYEE_LOGS as data } from '../testdata/supportEmployeeLogs.js';
import { SupportLogsScrollPage } from './SupportLogsScrollPage.js';

type SupportEmployeeLogsFixtures = Parameters<
  Parameters<typeof import('../testdata/supportEmployeeLogsFixtures.js').test>[2]
>[0];

/** Сведения о логе в боковой панели. */
type LogDetails = {
  /** Заголовки разделов панели в верхнем регистре. */
  sections: string[];
  /** Email пользователя из раздела USER INFO. */
  email: string;
  /** Номер лога из раздела REF # / NOTES. */
  ref: string;
};

/** Скачанный файл лога. */
type DownloadedFile = {
  fileName: string;
  size: number;
};

/**
 * Страница "Mobile and AA Logs" (меню "Support Logs") под сотрудником поддержки:
 * просмотр сведений о логе и скачивание его файла.
 */
export class SupportEmployeeLogsPage extends SupportLogsScrollPage {
  /** Имя выбранного файла тестового лога, как оно показано в столбце "Log Files". */
  private testFileName = '';

  /** Файл, скачанный на шаге 2 (удаляется в Cleanup). */
  private download: Download | undefined;

  /**
   * Учётная запись входа — сотрудник поддержки.
   * @returns Адрес стенда, логин, пароль и имя переменной окружения с логином.
   */
  protected override get credentials(): {
    baseUrl: string;
    email: string;
    password: string;
    envName: string;
  } {
    return data.supportCredentials;
  }

  /**
   * Находит строку тестового лога по имени его выбранного файла.
   * @returns Локатор строки тестового лога.
   */
  get testLogRow(): Locator {
    return this.logRows.filter({
      has: this.page.locator(data.locators.fileName, { hasText: this.testFileName }),
    });
  }

  /**
   * Находит имя выбранного файла в столбце "Log Files" строки тестового лога.
   * @returns Локатор имени файла.
   */
  get testFileLink(): Locator {
    return this.testLogRow.locator(data.locators.fileName).first();
  }

  /**
   * Находит боковую панель сведений о логе.
   * @returns Локатор панели.
   */
  get logDetails(): Locator {
    return this.page.locator(data.locators.details);
  }

  /**
   * Выполняет Preconditions: вход сотрудником поддержки, страница "Mobile and AA Logs",
   * выбор тестового лога — первой записи списка с файлами.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    const fileNames = await this.openSupportLogs();
    const fileName = fileNames.find((name) => name !== '');
    if (!fileName) throw new Error('В списке "Mobile and AA Logs" нет лога с файлами');
    this.testFileName = fileName;
  }

  /**
   * Читает полный Email пользователя из строки тестового лога.
   * @returns Email из столбца пользователя (полный адрес из title, если текст урезан).
   */
  async readRowEmail(): Promise<string> {
    const cell = this.testLogRow.locator(data.locators.dateCell).nth(data.locators.emailCellIndex);
    const titled = cell.locator('[title]');
    if ((await titled.count()) > 0)
      return (await this.getAttribute(titled.first(), 'title', { required: true })).trim();
    return (await cell.innerText()).trim();
  }

  /**
   * Шаг 1: нажимает строку тестового лога (ячейку даты) и ждёт боковую панель.
   */
  async openLogDetails(): Promise<void> {
    await this.click(
      this.testLogRow.locator(data.locators.dateCell).nth(data.locators.dateCellIndex),
    );
    await test.step(`Дождаться боковой панели лога [файл=${this.testFileName}]`, async () => {
      await expect(this.logDetails).toBeVisible({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Читает разделы, Email и номер лога из боковой панели.
   * @returns Сведения о логе в панели.
   */
  readLogDetails(): Promise<LogDetails> {
    const { locators: l, emailKey, refSection } = data;
    return this.logDetails.evaluate(
      (panel, args) => {
        const bodies = [...panel.querySelectorAll(args.l.panelBody)];
        /**
         * Читает заголовок раздела панели в верхнем регистре (как его показывает CSS).
         * @param body Раздел панели.
         * @returns Заголовок раздела.
         */
        const readHeader = (body: Element) =>
          (body.querySelector(args.l.panelHeader)?.textContent ?? '').trim().toUpperCase();
        const email = [...panel.querySelectorAll(args.l.pair)]
          .filter(
            (pair) => pair.querySelector(args.l.pairKey)?.textContent?.trim() === args.emailKey,
          )
          .map((pair) => pair.querySelector(args.l.pairContent)?.textContent?.trim() ?? '');
        const ref = bodies
          .filter((body) => readHeader(body) === args.refSection)
          .map((body) => body.querySelector(args.l.panelText)?.textContent?.trim() ?? '');
        return { sections: bodies.map(readHeader), email: email[0] ?? '', ref: ref[0] ?? '' };
      },
      { l, emailKey, refSection },
    );
  }

  /**
   * Шаг 2: нажимает имя файла в столбце "Log Files" и сохраняет скачанный файл.
   * @returns Имя и размер скачанного файла.
   */
  async saveLogFile(): Promise<DownloadedFile> {
    const downloadEvent = this.page.waitForEvent('download', { timeout: data.pageLoadTimeoutMs });
    downloadEvent.catch(() => undefined);
    await this.click(this.testFileLink);
    const download =
      await test.step(`Дождаться скачивания файла лога [файл=${this.testFileName}]`, () =>
        downloadEvent);
    this.download = download;
    const { size } = await stat(await download.path());
    return { fileName: download.suggestedFilename(), size };
  }

  /** Cleanup: удаляет скачанный файл лога из папки загрузок браузера. */
  async deleteDownloadedFile(): Promise<void> {
    const download = this.download;
    if (!download) return;
    await test.step(`Очистить папку загрузок от файла лога [файл=${download.suggestedFilename()}]`, () =>
      download.delete());
    this.download = undefined;
  }

  /**
   * Сценарий AA-901370-001: сведения о логе в боковой панели и скачивание файла лога.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkLogDetailsAndDownload({
    supportEmployeeLogsPage: page,
    expectedResult,
  }: SupportEmployeeLogsFixtures): Promise<void> {
    const shownName = page.testFileName;
    const rowEmail = await page.readRowEmail();
    // Шаг 1: нажать строку тестового лога.
    await page.openLogDetails();
    // 1.1: в боковой панели — сведения о выбранном логе.
    await page.checkDeepEqual(
      await page.readLogDetails(),
      { sections: data.sections, email: rowEmail, ref: data.refPattern.exec(shownName)?.[1] ?? '' },
      'Сведения о логе в боковой панели',
      data.expected.details,
    );
    // Шаг 2: нажать имя файла в столбце "Log Files".
    const file = await page.saveLogFile();
    // 2.1: скачивание началось — файл получен и не пустой.
    await page.checkMinimum(file.size, 1, 'Размер скачанного файла лога', data.expected.download);
    // 2.1: имя скачанного файла — имя выбранного файла (двоеточия могут стать "_").
    await page.checkContains(
      [shownName, shownName.replaceAll(':', '_')],
      file.fileName,
      'Допустимые имена скачанного файла лога',
      expectedResult,
    );
  }
}
