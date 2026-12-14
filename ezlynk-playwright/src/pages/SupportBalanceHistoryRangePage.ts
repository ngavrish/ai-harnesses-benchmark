import { test, type Locator, type Response } from '@playwright/test';
import {
  SUPPORT_BALANCE_HISTORY_RANGE as data,
  type CalendarDate,
  type DateRange,
} from '../testdata/supportBalanceHistoryRange.js';
import { SupportBalanceHistoryPage } from './SupportBalanceHistoryPage.js';

type SupportBalanceHistoryRangeFixtures = Parameters<
  Parameters<typeof import('../testdata/supportBalanceHistoryRangeFixtures.js').test>[2]
>[0];

/**
 * История баланса техника "Test Only Tech 1" у сотрудника поддержки (AA-901364-001):
 * выбор дат с календарями "Start"/"End", кнопка "Apply" и "Date range" панели "REPORT SUMMARY".
 */
export class SupportBalanceHistoryRangePage extends SupportBalanceHistoryPage {
  /** Исходный интервал дат, зафиксированный в Preconditions (восстанавливается в Cleanup). */
  originalRange: DateRange | undefined;

  /** Текст поля выбора дат с исходным интервалом. */
  originalFieldText = '';

  /** Текст "Date range" сводки с исходным интервалом. */
  originalSummaryText = '';

  /**
   * Находит поле выбора дат страницы истории баланса.
   * @returns Локатор поля.
   */
  get dateRangeField(): Locator {
    return this.balanceHistoryRoot.locator(
      'app-range-dropdown-datepicker app-dropdown-match-static',
    );
  }

  /**
   * Находит текст интервала в поле выбора дат.
   * @returns Локатор текста.
   */
  get dateRangeFieldText(): Locator {
    return this.dateRangeField.locator('.content');
  }

  /**
   * Находит заголовки календарей выбора дат ("Start", "End").
   * @returns Локатор заголовков.
   */
  get calendarTitles(): Locator {
    return this.page.locator('app-range-datepicker .date-picker-holder .date-picker-title');
  }

  /**
   * Находит кнопку "Apply" выбора дат.
   * @returns Локатор кнопки.
   */
  get applyButton(): Locator {
    return this.page
      .locator('app-range-datepicker app-button.apply')
      .filter({ hasText: data.texts.apply });
  }

  /**
   * Находит значение "Date range" панели "REPORT SUMMARY".
   * @returns Локатор значения.
   */
  get summaryDateRangeValue(): Locator {
    const summary = this.page.locator('app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.texts.reportSummary }),
    });
    return this.findPairValue(summary, data.texts.dateRange);
  }

  /**
   * Находит календарь выбора дат по заголовку.
   * @param title Заголовок календаря: "Start" или "End".
   * @returns Локатор календаря.
   */
  findCalendar(title: string): Locator {
    return this.page.locator('app-range-datepicker .date-picker-holder').filter({
      has: this.page.locator('.date-picker-title', { hasText: new RegExp(`^\\s*${title}\\s*$`) }),
    });
  }

  /**
   * Preconditions: история баланса техника кейса открыта, исходный интервал зафиксирован.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openBalanceHistory();
    this.originalRange = await this.readUrlRange();
    this.originalFieldText = await this.readText(this.dateRangeFieldText);
    this.originalSummaryText = await this.readText(this.summaryDateRangeValue);
    test.info().annotations.push({
      type: 'prep',
      description: `Исходный интервал: ${data.formatRange(this.originalRange)}`,
    });
  }

  /**
   * Читает текст элемента без пробелов по краям.
   * @param locator Локатор элемента.
   * @returns Текст элемента.
   */
  async readText(locator: Locator): Promise<string> {
    await this.waitFor(locator);
    return test.step(`Прочитать текст элемента [локатор=${locator}]`, async () =>
      (await locator.innerText()).trim());
  }

  /**
   * Переводит границы from/to адреса страницы в календарные дни часового пояса браузера.
   * @returns Интервал дат из адреса страницы.
   */
  async readUrlRange(): Promise<DateRange> {
    const url = new URL(this.page.url());
    const from = url.searchParams.get(data.rangeParams.from);
    const to = url.searchParams.get(data.rangeParams.to);
    if (!from || !to)
      throw new Error(`В адресе истории баланса нет границ интервала: ${url.pathname}`);
    return test.step(`Прочитать интервал из адреса страницы [from=${from}, to=${to}]`, () =>
      this.page.evaluate(
        ([startIso, endIso]) => {
          const start = new Date(startIso);
          const end = new Date(endIso);
          return {
            start: { year: start.getFullYear(), month: start.getMonth() + 1, day: start.getDate() },
            end: { year: end.getFullYear(), month: end.getMonth() + 1, day: end.getDate() },
          };
        },
        [from, to] as const,
      ));
  }

  /**
   * Читает дату прогона по часам браузера.
   * @returns Календарный день прогона.
   */
  async readRunDate(): Promise<CalendarDate> {
    return test.step(`Прочитать дату прогона [источник=${'часы браузера'}]`, () =>
      this.page.evaluate(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
      }));
  }

  /** Шаг 1: открывает выбор дат и дожидается кнопки "Apply". */
  async openDatePicker(): Promise<void> {
    if (!(await this.applyButton.isVisible())) await this.click(this.dateRangeField);
    await this.waitFor(this.applyButton);
  }

  /**
   * Читает открытый выбор дат: заголовки календарей и видимость "Apply".
   * @returns Заголовки календарей и признак видимой кнопки "Apply".
   */
  async readDatePicker(): Promise<{ titles: string[]; applyVisible: boolean }> {
    return test.step(`Прочитать выбор дат [локатор=${this.calendarTitles}]`, async () => ({
      titles: (await this.calendarTitles.allInnerTexts()).map((text) => text.trim()),
      applyVisible: await this.applyButton.isVisible(),
    }));
  }

  /**
   * Выбирает день в календаре: год и месяц в скрытых списках навигации, затем ячейку дня.
   * @param title Заголовок календаря: "Start" или "End".
   * @param date Календарный день.
   */
  async selectDate(title: string, date: CalendarDate): Promise<void> {
    const calendar = this.findCalendar(title);
    for (const [selector, value] of [
      ['select[title="Select year"]', date.year],
      ['select[title="Select month"]', date.month],
    ] as const) {
      const list = calendar.locator(selector);
      // Списки навигации ngb-datepicker скрыты стилями стенда; выбор идёт без проверки видимости.
      await this.performAction(
        `Выбрать значение в списке [локатор=${list}, вариант=${value}]`,
        () => list.selectOption(String(value), { force: true }),
        true,
      );
    }
    await this.click(
      calendar.locator(`[role="gridcell"][aria-label="${date.month}-${date.day}-${date.year}"]`),
    );
  }

  /**
   * Шаги 2–3: выбирает Start и End и нажимает "Apply"; дожидается загрузки транзакций интервала
   * и обновления поля и сводки.
   * @param range Новый интервал дат.
   * @returns Тексты поля выбора дат и "Date range" сводки после "Apply".
   */
  async applyRange(range: DateRange): Promise<{ field: string; summary: string }> {
    await this.selectDate(data.texts.start, range.start);
    await this.selectDate(data.texts.end, range.end);
    const transactions = this.waitForResponse(this.page, (response: Response) =>
      data.api.transactions.test(new URL(response.url()).pathname),
    );
    await this.click(this.applyButton);
    await transactions;
    await this.waitFor(this.applyButton, 'hidden');
    // Сводка обновляется асинхронно: ждём смены исходного текста, значение проверяет вызывающий.
    await this.waitFor(this.dateRangeFieldText.filter({ hasNotText: this.originalFieldText }));
    await this.waitFor(this.summaryDateRangeValue.filter({ hasNotText: this.originalSummaryText }));
    return {
      field: await this.readText(this.dateRangeFieldText),
      summary: await this.readText(this.summaryDateRangeValue),
    };
  }

  /** Cleanup: возвращает исходный интервал через выбор дат и "Apply". */
  async cleanCase(): Promise<void> {
    if (!this.originalRange) return;
    if ((await this.readText(this.dateRangeFieldText)) === this.originalFieldText) return;
    await this.openDatePicker();
    await this.selectDate(data.texts.start, this.originalRange.start);
    await this.selectDate(data.texts.end, this.originalRange.end);
    await this.click(this.applyButton);
    await this.checkText(this.dateRangeFieldText, this.originalFieldText);
    await this.checkText(this.summaryDateRangeValue, this.originalSummaryText);
  }

  /**
   * Сценарий AA-901364-001: выбор дат открывает календари "Start"/"End" с "Apply" (1.1);
   * после выбора 01.01.2021 – дата прогона и "Apply" новый интервал показан в поле и в "Date range" сводки (3.1).
   * @param fixtures Открытая история баланса техника и текст ожидаемого результата 3.1.
   */
  static async checkNewRangeApplied({
    supportBalanceHistoryRangePage: support,
    expectedResult,
  }: SupportBalanceHistoryRangeFixtures): Promise<void> {
    // Шаг 1: нажать выбор дат.
    await support.openDatePicker();
    // 1.1: календари "Start" и "End" с кнопкой "Apply".
    await support.checkDeepEqual(
      await support.readDatePicker(),
      data.expectedPicker,
      '1.1 Календари "Start" и "End" с кнопкой "Apply"',
    );
    // Шаги 2–3: Start 01.01.2021, End — дата прогона, "Apply".
    const range = { start: data.newStart, end: await support.readRunDate() };
    const shown = await support.applyRange(range);
    // 3.1: новый интервал в выборе дат и в "REPORT SUMMARY" ("Date range").
    const expected = data.formatRange(range);
    await support.checkDeepEqual(
      shown,
      { field: expected, summary: expected },
      '3.1 Новый интервал в выборе дат и "Date range" REPORT SUMMARY',
      expectedResult,
    );
  }
}
