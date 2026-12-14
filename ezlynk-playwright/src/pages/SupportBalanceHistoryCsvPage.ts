import { test, type Download, type Locator } from '@playwright/test';
import { SUPPORT_BALANCE_HISTORY_CSV as data } from '../testdata/supportBalanceHistoryCsv.js';
import { SupportBalanceHistoryPage } from './SupportBalanceHistoryPage.js';

type SupportBalanceHistoryCsvFixtures = Parameters<
  Parameters<typeof import('../testdata/supportBalanceHistoryCsvFixtures.js').test>[2]
>[0];

/** Признаки скачанного отчёта (data-model.md DownloadedReport). */
type DownloadedReport = {
  extension: string;
  fileNamePrefix: string;
  firstLine: string;
  technician: string;
};

/**
 * Страница "balance history" техника "Test Only Tech 1" сотрудника поддержки (AA-901366-001).
 * Вход, глобальный поиск и "View balance history" — общие с кейсом AA-901363-001.
 */
export class SupportBalanceHistoryCsvPage extends SupportBalanceHistoryPage {
  /** Скачивания этого теста — их удаляет Cleanup. */
  protected readonly downloads: Download[] = [];

  /**
   * Находит кнопку "Download CSV" страницы истории баланса.
   * @returns Локатор кнопки.
   */
  get downloadCsvButton(): Locator {
    return this.balanceHistoryRoot
      .locator('app-button-icon.download-button')
      .filter({ hasText: data.texts.downloadCsv });
  }

  /**
   * Preconditions: вход сотрудником поддержки, глобальный поиск техника кейса, раздел "Technician",
   * "View balance history" и страница истории баланса с кнопкой "Download CSV".
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openBalanceHistory();
    await this.waitFor(this.downloadCsvButton);
  }

  /**
   * Шаг 1: нажимает "Download CSV" и читает скачанный файл.
   * @returns Расширение и префикс имени файла, первая строка и техник отчёта.
   */
  async saveReport(): Promise<DownloadedReport> {
    const pendingDownload = this.page.waitForEvent('download', {
      timeout: data.pageLoadTimeoutMs,
    });
    await this.click(this.downloadCsvButton);
    const download =
      await test.step(`Дождаться скачивания файла [кнопка=${data.texts.downloadCsv}]`, () =>
        pendingDownload);
    this.downloads.push(download);
    const fileName = download.suggestedFilename();
    const lines = await test.step(`Прочитать скачанный файл [файл=${fileName}]`, async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of await download.createReadStream()) {
        chunks.push(Buffer.from(chunk as Buffer));
      }
      // trim() снимает и BOM в начале файла.
      return Buffer.concat(chunks)
        .toString('utf8')
        .trim()
        .split(/\r?\n/u)
        .map((line) => line.trim());
    });
    const technicianLine = lines.find((line) => line.startsWith(data.technicianLinePrefix)) ?? '';
    const dot = fileName.lastIndexOf('.');
    return {
      extension: dot === -1 ? '' : fileName.slice(dot).toLowerCase(),
      fileNamePrefix: fileName.slice(0, data.expectedReport.fileNamePrefix.length),
      firstLine: lines[0] ?? '',
      technician: technicianLine.slice(data.technicianLinePrefix.length).replace(/^"|"$/gu, ''),
    };
  }

  /** Cleanup: удаляет только файлы, скачанные в этом тесте. */
  async clearDownloadedFiles(): Promise<void> {
    for (const download of this.downloads.splice(0)) await download.delete();
  }

  /**
   * Сценарий AA-901366-001: "Download CSV" на странице истории баланса скачивает CSV-отчёт.
   * @param fixtures Подготовленная страница истории баланса и текст ожидаемого результата 1.1.
   */
  static async checkCsvDownloaded({
    supportBalanceHistoryCsvPage: support,
    expectedResult,
  }: SupportBalanceHistoryCsvFixtures): Promise<void> {
    // Шаг 1: нажать "Download CSV".
    const report = await support.saveReport();
    // 1.1: скачивается CSV-файл отчёта истории баланса техника.
    await support.checkDeepEqual(
      report,
      data.expectedReport,
      '1.1 Скачанный CSV-отчёт истории баланса',
      expectedResult,
    );
  }
}
