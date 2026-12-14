import { test, type Download, type Locator } from '@playwright/test';
import {
  ADMIN_CUSTOMER_HISTORY_CSV as data,
  type DownloadedReport,
} from '../testdata/adminCustomerHistoryCsv.js';
import { AdminCustomerHistoryRangePage } from './AdminCustomerHistoryRangePage.js';

type AdminCustomerHistoryCsvFixtures = Parameters<
  Parameters<typeof import('../testdata/adminCustomerHistoryCsvFixtures.js').test>[2]
>[0];

/**
 * Страница "Balance history report" кастомера {{TECH_B_EMAIL}} администратора AA (AA-901249-001):
 * кнопка "Download CSV" в панели "REPORT SUMMARY". Подготовка — общая с кейсом AA-901248-001.
 */
export class AdminCustomerHistoryCsvPage extends AdminCustomerHistoryRangePage {
  /** Скачивания этого теста — их удаляет Cleanup. */
  protected readonly downloads: Download[] = [];

  /**
   * Находит кнопку "Download CSV" в панели "REPORT SUMMARY".
   * @returns Локатор кнопки.
   */
  get downloadCsvButton(): Locator {
    return this.historyRoot
      .locator('app-panel')
      .filter({
        has: this.page.locator('app-panel-header', { hasText: data.texts.reportSummary }),
      })
      .locator('app-button-icon')
      .filter({ hasText: data.texts.downloadCsv });
  }

  /**
   * Шаг 1: нажимает "Download CSV" и читает скачанный файл.
   * @returns Расширение, префикс имени и ключевые строки скачанного файла.
   */
  async saveReport(): Promise<DownloadedReport> {
    const pendingDownload = this.page.waitForEvent('download', {
      timeout: data.downloadTimeoutMs,
    });
    await this.click(this.downloadCsvButton);
    const download =
      await test.step(`Дождаться скачивания файла [кнопка=${data.texts.downloadCsv}]`, () =>
        pendingDownload);
    this.downloads.push(download);
    const fileName = download.suggestedFilename();
    const content = await test.step(`Прочитать скачанный файл [файл=${fileName}]`, async () => {
      const chunks: Buffer[] = [];
      const stream = await download.createReadStream();
      for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
      return Buffer.concat(chunks).toString('utf8');
    });
    // trim() снимает и BOM в начале файла.
    const lines = content
      .trim()
      .split(/\r?\n/u)
      .map((line) => line.trim());
    const dot = fileName.lastIndexOf('.');
    return {
      extension: dot === -1 ? '' : fileName.slice(dot).toLowerCase(),
      fileNamePrefix: fileName.slice(0, data.expectedReport.fileNamePrefix.length),
      firstLine: lines[0] ?? '',
      hasTransactionsHeader: lines.includes(data.texts.transactionsHeader),
    };
  }

  /** Cleanup: удаляет скачанный в кейсе отчёт. */
  async cleanCase(): Promise<void> {
    for (const download of this.downloads.splice(0)) {
      await test.step(`Очистить скачанный файл [файл=${download.suggestedFilename()}]`, () =>
        download.delete());
    }
  }

  /**
   * Сценарий AA-901249-001: "Download CSV" в "REPORT SUMMARY" скачивает CSV-отчёт (1.1).
   * @param fixtures Открытый отчёт кастомера и текст ожидаемого результата.
   */
  static async checkCsvReportDownloaded({
    adminCustomerHistoryCsvPage: admin,
    expectedResult,
  }: AdminCustomerHistoryCsvFixtures): Promise<void> {
    // Шаг 1: нажать "Download CSV" в "REPORT SUMMARY".
    const report = await admin.saveReport();
    // 1.1: скачивается CSV-файл отчёта.
    await admin.checkDeepEqual(report, data.expectedReport, data.steps.downloaded, expectedResult);
  }
}
