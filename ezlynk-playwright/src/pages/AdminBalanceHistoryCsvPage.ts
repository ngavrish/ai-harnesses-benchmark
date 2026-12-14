import { test, type Download, type Locator, type Response } from '@playwright/test';
import { ADMIN_BALANCE_HISTORY_CSV as data } from '../testdata/adminBalanceHistoryCsv.js';
import { SUPPORT_BALANCE_HISTORY as history } from '../testdata/supportBalanceHistory.js';
import { AdminBalanceHistoryRangePage } from './AdminBalanceHistoryRangePage.js';
import { AdminViewBalanceHistoryPage } from './AdminViewBalanceHistoryPage.js';

type AdminBalanceHistoryCsvFixtures = Parameters<
  Parameters<typeof import('../testdata/adminBalanceHistoryCsvFixtures.js').test>[2]
>[0];

/** Признаки скачанного отчёта (data-model.md DownloadedReport). */
type DownloadedReport = {
  extension: string;
  fileNamePrefix: string;
  firstLine: string;
  technicianLine: string;
  transactionsLine: string;
};

/**
 * Администратор AA на странице "<имя> balance history" техника "Test Only Tech 1" с периодом
 * 01.01.2021 – дата прогона (AA-901151-001): кнопка "Download CSV".
 */
export class AdminBalanceHistoryCsvPage extends AdminBalanceHistoryRangePage {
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
   * Находит значение "Transactions" в панели "REPORT SUMMARY".
   * @returns Локатор значения.
   */
  get summaryTransactionsValue(): Locator {
    const summary = this.page.locator('app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: history.texts.reportSummary }),
    });
    return this.findPairValue(summary, data.texts.transactions);
  }

  /**
   * Preconditions: техник кейса найден глобальным поиском, ему начислено 8 раз по 1 токену (8 транзакций),
   * открыта его история баланса и выбран период 01.01.2021 – дата прогона.
   */
  override async prepareCase(): Promise<void> {
    await AdminViewBalanceHistoryPage.prototype.prepareCase.call(this);
    for (let index = 0; index < data.transactions; index += 1) {
      await this.click(this.addTokensButton);
      await this.waitFor(this.tokensToAddInput);
      await this.submitTokens(data.tokensPerTransaction);
    }
    await this.openBalanceHistory();
    await this.selectPeriodFromStart();
    await this.waitFor(
      this.summaryTransactionsValue.filter({
        hasText: new RegExp(`^\\s*${data.transactions}\\s*$`),
      }),
    );
  }

  /**
   * Выбирает начало периода 01.01.2021 в календаре "Start" (конец — дата прогона) и нажимает "Apply".
   */
  async selectPeriodFromStart(): Promise<void> {
    const { year, month, dayLabel } = data.periodStart;
    const start = this.findCalendar('Start');
    await this.click(this.dateRangeField);
    await this.waitFor(start);
    await test.step(`Выбрать месяц календаря Start [год=${year}, месяц=${month}]`, async () => {
      // Селекты ngb-datepicker скрыты стилями стенда; видимый заголовок месяца не кликабелен.
      await start.locator('select[title="Select year"]').selectOption(year, { force: true });
      await start.locator('select[title="Select month"]').selectOption(month, { force: true });
    });
    await this.click(start.locator(`[role="gridcell"][aria-label="${dayLabel}"]`));
    const transactions = this.waitForResponse(
      this.page,
      (response: Response) =>
        history.api.transactions.test(new URL(response.url()).pathname) &&
        (new URL(response.url()).searchParams.get('from') ?? '') < `${year}-01-02`,
    );
    await this.click(this.applyButton);
    await transactions;
    await this.waitFor(this.applyButton, 'hidden');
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
      technicianLine: lines.find((line) => line.startsWith(data.texts.technicianPrefix)) ?? '',
      transactionsLine: lines.find((line) => line.startsWith(data.texts.transactionsPrefix)) ?? '',
    };
  }

  /** Cleanup: удаляет скачанный в кейсе отчёт и возвращается к результатам поиска. */
  override async cleanCase(): Promise<void> {
    for (const download of this.downloads.splice(0)) {
      await test.step(`Очистить скачанный файл [файл=${download.suggestedFilename()}]`, () =>
        download.delete());
    }
    await super.cleanCase();
  }

  /**
   * Сценарий AA-901151-001: "Download CSV" скачивает CSV-отчёт истории баланса.
   * @param fixtures История баланса техника за период 01.01.2021 – сегодня и текст ожидаемого результата.
   */
  static async checkCsvReportDownloaded({
    adminBalanceHistoryCsvPage: admin,
    expectedResult,
  }: AdminBalanceHistoryCsvFixtures): Promise<void> {
    // Шаг 1: нажать "Download CSV".
    const report = await admin.saveReport();
    // 1.1: в загрузках CSV-отчёт истории баланса.
    await admin.checkDeepEqual(report, data.expectedReport, data.steps.downloaded, expectedResult);
  }
}
