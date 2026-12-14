import { test, type Locator, type Response } from '@playwright/test';
import {
  BALANCE_HISTORY_NEW_RANGE as data,
  type HistoryContext,
  type ReportSummaryData,
} from '../testdata/balanceHistoryNewRange.js';
import {
  BALANCE_HISTORY_RANGE as rangeData,
  type CalendarDate,
} from '../testdata/balanceHistoryRange.js';
import { BalanceHistoryRangePage } from './BalanceHistoryRangePage.js';

type BalanceHistoryNewRangeFixtures = Parameters<
  Parameters<typeof import('../testdata/balanceHistoryNewRangeFixtures.js').test>[2]
>[0];

/** Даты прогона по часам браузера: сегодня и начало недельного диапазона по умолчанию. */
type RunDates = { today: CalendarDate; weekStart: CalendarDate };

/** Ответы стенда за применённый интервал: сводка и число транзакций. */
type AppliedRange = { context: HistoryContext; countTotal: number };

/**
 * Экран "Balance History" техника A (AA-901047-001): выбор нового диапазона дат, "Apply"
 * и правая боковая панель "REPORT SUMMARY".
 */
export class BalanceHistoryNewRangePage extends BalanceHistoryRangePage {
  /** Признак изменённого диапазона: только тогда Cleanup возвращает недельный. */
  rangeChanged = false;

  /**
   * Находит правую боковую панель "REPORT SUMMARY".
   * @returns Локатор панели.
   */
  get reportSummary(): Locator {
    return this.page.locator('app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.texts.reportSummary }),
    });
  }

  /**
   * Находит диапазон дат в "REPORT SUMMARY".
   * @returns Локатор диапазона.
   */
  get summaryRange(): Locator {
    return this.reportSummary.locator('.summary-date');
  }

  /**
   * Находит число транзакций в "REPORT SUMMARY".
   * @returns Локатор строки "N transactions".
   */
  get summaryTransactions(): Locator {
    return this.reportSummary.locator('.summary-transaction');
  }

  /**
   * Находит значение строки "REPORT SUMMARY" по подписи.
   * @param key — Подпись строки, например "Tokens used".
   * @returns Локатор значения.
   */
  findSummaryValue(key: string): Locator {
    return this.reportSummary
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', { hasText: new RegExp(`^\\s*${key}\\s*$`, 'u') }),
      })
      .locator('app-pair-content');
  }

  /**
   * Читает даты прогона по часам браузера (по ним работает календарь).
   * @returns Сегодняшняя дата и дата на 7 дней раньше.
   */
  async readRunDates(): Promise<RunDates> {
    return test.step(`Прочитать дату прогона [источник=${'браузер'}]`, () =>
      this.page.evaluate((days) => {
        const now = new Date();
        const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
        return {
          today: { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() },
          weekStart: { year: from.getFullYear(), month: from.getMonth() + 1, day: from.getDate() },
        };
      }, data.defaultRangeDays));
  }

  /** Открывает календари нажатием поля с датами, если они ещё закрыты. */
  async openCalendars(): Promise<void> {
    if (!(await this.applyButton.isVisible())) await this.openDatePicker();
    await this.waitFor(this.applyButton);
  }

  /**
   * Выбирает дату в календаре: год и месяц в его списках, затем день.
   * @param title — Заголовок календаря ("Start" или "End").
   * @param date — Выбираемая дата.
   */
  async selectDate(title: string, date: CalendarDate): Promise<void> {
    const calendar = this.findCalendar(title);
    await test.step(`Выбрать месяц календаря [календарь=${title}, год=${date.year}, месяц=${date.month}]`, async () => {
      // Списки ngb-datepicker скрыты стилями стенда; видимый заголовок месяца не кликабелен.
      await calendar
        .locator('select[title="Select year"]')
        .selectOption(String(date.year), { force: true });
      await calendar
        .locator('select[title="Select month"]')
        .selectOption(String(date.month), { force: true });
    });
    await this.click(
      calendar.locator(`[role="gridcell"][aria-label="${data.formatCellLabel(date)}"]`),
    );
  }

  /**
   * Нажимает "Apply" и дожидается ответов стенда за интервал, начинающийся с даты start.
   * @param start — Начало выбранного интервала.
   * @returns Сводка и число транзакций за интервал.
   */
  async applySelectedRange(start: CalendarDate): Promise<AppliedRange> {
    const startTime = await this.page.evaluate(
      ({ year, month, day }) => new Date(year, month - 1, day).getTime(),
      start,
    );
    /**
     * Проверяет, что ответ относится к API api и интервалу с началом start (местная полночь браузера).
     * @param response — Ответ стенда.
     * @param api — Шаблон пути API.
     * @returns Признак нужного ответа.
     */
    const isRangeResponse = (response: Response, api: RegExp): boolean => {
      const url = new URL(response.url());
      return api.test(url.pathname) && Date.parse(url.searchParams.get('from') ?? '') === startTime;
    };
    const contextResponse = this.waitForResponse(this.page, (response) =>
      isRangeResponse(response, data.api.context),
    );
    const transactionsResponse = this.waitForResponse(this.page, (response) =>
      isRangeResponse(response, data.api.transactions),
    );
    await this.click(this.applyButton);
    const [context, transactions] = await Promise.all([contextResponse, transactionsResponse]);
    await this.checkEqual(
      context.ok() && transactions.ok(),
      true,
      `Успешность загрузки истории баланса [начало=${data.formatCellLabel(start)}]`,
    );
    await this.waitFor(this.applyButton, 'hidden');
    return {
      context: (await context.json()) as HistoryContext,
      countTotal: ((await transactions.json()) as { countTotal: number }).countTotal,
    };
  }

  /**
   * Читает значения строк "REPORT SUMMARY".
   * @returns Число транзакций и значения баланса, расхода и пополнения.
   */
  async readSummary(): Promise<ReportSummaryData> {
    return test.step(`Прочитать данные панели [панель=${'REPORT SUMMARY'}]`, async () => {
      /**
       * Читает текст значения строки панели.
       * @param key — Подпись строки.
       * @returns Текст без пробелов по краям.
       */
      const readValue = async (key: string): Promise<string> =>
        (await this.findSummaryValue(key).innerText()).trim();
      return {
        transactions: (await this.summaryTransactions.innerText()).trim(),
        balanceStart: await readValue(data.texts.balanceStart),
        tokensUsed: await readValue(data.texts.tokensUsed),
        tokensRefilled: await readValue(data.texts.tokensRefilled),
        balanceEnd: await readValue(data.texts.balanceEnd),
      };
    });
  }

  /** Cleanup: возвращает недельный диапазон (сегодня − 7 дней — сегодня) и нажимает "Apply". */
  async restoreDefaultRange(): Promise<void> {
    if (!this.rangeChanged) {
      await this.closeDatePicker();
      return;
    }
    const { today, weekStart } = await this.readRunDates();
    await this.openCalendars();
    await this.selectDate(rangeData.texts.start, weekStart);
    await this.selectDate(rangeData.texts.end, today);
    await this.applySelectedRange(weekStart);
    await this.checkText(this.dateRangeText, rangeData.buildExpectedRange(weekStart, today).text);
  }

  /**
   * Сценарий AA-901047-001: после выбора диапазона 01.01.2021 – дата прогона и "Apply" правая
   * боковая панель "REPORT SUMMARY" показывает этот диапазон и данные за него (2.1).
   * @param fixtures Экран "Balance History" техника A и текст ожидаемого результата 2.1.
   */
  static async checkNewRangeSummary({
    balanceHistoryNewRangePage: page,
    expectedResult,
  }: BalanceHistoryNewRangeFixtures): Promise<void> {
    const { today } = await page.readRunDates();
    // Шаг 1: нажать поле с датами и выбрать диапазон 01.01.2021 – дата прогона.
    await page.openCalendars();
    page.rangeChanged = true;
    await page.selectDate(rangeData.texts.start, data.newStart);
    await page.selectDate(rangeData.texts.end, today);
    // Шаг 2: нажать "Apply".
    const applied = await page.applySelectedRange(data.newStart);
    // 2.1: выбранный диапазон в "REPORT SUMMARY".
    await page.checkText(
      page.summaryRange,
      data.formatSummaryRange(data.newStart, today),
      data.steps.summaryRange,
    );
    const expected = data.buildExpectedSummary(applied.context, applied.countTotal);
    // 2.1: панель перерисована для нового интервала (число транзакций за интервал).
    await page.checkText(
      page.summaryTransactions,
      expected.transactions,
      data.steps.summaryTransactions,
    );
    // 2.1: данные "REPORT SUMMARY" — за выбранный интервал.
    await page.checkDeepEqual(
      await page.readSummary(),
      expected,
      'Данные "REPORT SUMMARY" за выбранный интервал',
      expectedResult,
    );
  }
}
