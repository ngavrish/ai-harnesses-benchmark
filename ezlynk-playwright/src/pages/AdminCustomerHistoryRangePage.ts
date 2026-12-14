import { test, type Locator, type Response } from '@playwright/test';
import {
  ADMIN_CUSTOMER_HISTORY_RANGE as data,
  type CalendarDate,
} from '../testdata/adminCustomerHistoryRange.js';
import { AdminAddCreditsPage } from './AdminAddCreditsPage.js';

type AdminCustomerHistoryRangeFixtures = Parameters<
  Parameters<typeof import('../testdata/adminCustomerHistoryRangeFixtures.js').test>[2]
>[0];

/**
 * Страница "Balance history report" кастомера {{TECH_B_EMAIL}} администратора AA (AA-901248-001):
 * выбор дат с календарями "Start"/"End", кнопка "Apply" и "Date range" в "REPORT SUMMARY".
 * Вход и раздел "Users Credit Balance" — общие со страницей кейса AA-901246-001.
 */
export class AdminCustomerHistoryRangePage extends AdminAddCreditsPage {
  /** Начало исходного интервала отчёта (из адреса страницы). */
  originalStart: CalendarDate | undefined;

  /** Конец исходного интервала отчёта (из адреса страницы). */
  originalEnd: CalendarDate | undefined;

  /** Текст исходного интервала в выборе дат. */
  originalText = '';

  /** Признак изменённого интервала: только тогда Cleanup возвращает исходный. */
  rangeChanged = false;

  /**
   * Находит страницу отчёта истории баланса кастомера.
   * @returns Локатор корня страницы.
   */
  get historyRoot(): Locator {
    return this.page.locator('app-users-credit-balance-history');
  }

  /**
   * Находит кнопку "Balance history report" в строке кастомера.
   * @returns Локатор кнопки.
   */
  get balanceHistoryReportButton(): Locator {
    return this.customerRow
      .locator('app-button')
      .filter({ hasText: data.texts.balanceHistoryReport });
  }

  /**
   * Находит поле выбора дат отчёта.
   * @returns Локатор поля.
   */
  get dateRangeField(): Locator {
    return this.historyRoot.locator('app-range-dropdown-datepicker app-dropdown-match-static');
  }

  /**
   * Находит текст интервала в поле выбора дат.
   * @returns Локатор текста.
   */
  get dateRangeText(): Locator {
    return this.dateRangeField.locator('.content');
  }

  /**
   * Находит значение "Date range" в панели "REPORT SUMMARY".
   * @returns Локатор значения.
   */
  get summaryDateRange(): Locator {
    const summary = this.historyRoot.locator('app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.texts.reportSummary }),
    });
    return this.tokensPage.findPairValue(summary, data.texts.dateRange);
  }

  /**
   * Находит кнопку "Apply" выбора дат.
   * @returns Локатор кнопки.
   */
  get applyButton(): Locator {
    return this.historyRoot
      .locator('app-range-datepicker app-button.apply')
      .filter({ hasText: data.texts.apply });
  }

  /**
   * Находит календарь с заголовком "Start" или "End".
   * @param title — Заголовок календаря.
   * @returns Локатор календаря.
   */
  findCalendar(title: string): Locator {
    return this.historyRoot.locator('.date-picker-holder').filter({
      has: this.page.locator('.date-picker-title', { hasText: new RegExp(`^\\s*${title}\\s*$`) }),
    });
  }

  /**
   * Preconditions: вход администратором, "Users Credit Balance", поиск {{TECH_B_EMAIL}} в
   * "Search by name, email", "Balance history report" в строке кастомера и запись исходного интервала.
   */
  async prepareRangeCase(): Promise<void> {
    await this.tokensPage.logIn();
    await this.openUsersCreditBalance();
    await this.findCustomerByEmail();
    await this.openReport();
    const url = new URL(this.page.url());
    this.originalStart = data.parseQueryDate(url.searchParams.get('startDate') ?? '');
    this.originalEnd = data.parseQueryDate(url.searchParams.get('endDate') ?? '');
    this.originalText = (await this.dateRangeText.innerText()).trim();
    test.info().annotations.push({
      type: 'prep',
      description: `Исходный интервал отчёта: ${this.originalText}`,
    });
  }

  /** Вводит {{TECH_B_EMAIL}} в "Search by name, email" и дожидается единственной строки кастомера. */
  async findCustomerByEmail(): Promise<void> {
    const found = this.waitForResponse(
      this.page,
      (response: Response) =>
        response.request().method() === 'GET' &&
        /\/api\/admin\/InAppPurchase\/FindCustomers$/i.test(new URL(response.url()).pathname),
    );
    await this.fill(this.searchInput, data.readEnv('TECH_B_EMAIL'), { sensitive: true });
    await this.checkEqual(
      (await found).ok(),
      true,
      `Успешность поиска кастомера [поле=${'TECH_B_EMAIL'}]`,
    );
    await this.checkElementCount(this.customerRow, 1);
  }

  /** Нажимает "Balance history report" и дожидается отчёта и поля выбора дат. */
  async openReport(): Promise<void> {
    const report = this.waitForResponse(this.page, (response: Response) =>
      data.api.report.test(new URL(response.url()).pathname),
    );
    await this.click(this.balanceHistoryReportButton);
    await this.checkEqual(
      (await report).ok(),
      true,
      `Успешность загрузки отчёта [кастомер=${data.customerName}]`,
    );
    await this.waitFor(this.dateRangeText);
  }

  /**
   * Читает дату прогона по часам браузера (по ним работает выбор дат).
   * @returns Сегодняшняя дата браузера.
   */
  async readRunDate(): Promise<CalendarDate> {
    return test.step(`Прочитать дату прогона [источник=${'браузер'}]`, () =>
      this.page.evaluate(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
      }));
  }

  /** Открывает календари нажатием на выбор дат, если они ещё закрыты. */
  async openCalendars(): Promise<void> {
    if (!(await this.applyButton.isVisible())) await this.click(this.dateRangeField);
    await this.waitFor(this.applyButton);
  }

  /**
   * Выбирает дату в календаре: год и месяц в его списках, затем день.
   * @param title — Заголовок календаря ("Start" или "End").
   * @param date — Выбираемая дата.
   */
  async selectDate(title: string, date: CalendarDate): Promise<void> {
    const calendar = this.findCalendar(title);
    await this.selectMonth(title, date);
    await this.click(
      calendar.locator(`[role="gridcell"][aria-label="${data.formatCellLabel(date)}"]`),
    );
  }

  /**
   * Выбирает год и месяц даты в списках календаря.
   * @param title — Заголовок календаря ("Start" или "End").
   * @param date — Дата, месяц которой нужно показать.
   */
  async selectMonth(title: string, date: CalendarDate): Promise<void> {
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
  }

  /**
   * Находит ближайший доступный для выбора день календаря "End", не позже заданного: после полуночи
   * по часам раннера календарь стенда ещё не даёт выбрать новый день, хотя исходный интервал его содержит.
   * @param date — Желаемый конец интервала.
   * @returns Желаемая дата или ближайший предыдущий доступный день.
   */
  async readSelectableEnd(date: CalendarDate): Promise<CalendarDate> {
    let candidate = date;
    for (let step = 0; step < 2; step += 1) {
      await this.selectMonth(data.texts.end, candidate);
      const cell = this.findCalendar(data.texts.end).locator(
        `[role="gridcell"][aria-label="${data.formatCellLabel(candidate)}"]`,
      );
      const disabled = /(^|\s)disabled(\s|$)/u.test((await cell.getAttribute('class')) ?? '');
      if (!disabled) return candidate;
      const previous = new Date(candidate.year, candidate.month - 1, candidate.day - 1);
      candidate = {
        year: previous.getFullYear(),
        month: previous.getMonth() + 1,
        day: previous.getDate(),
      };
    }
    return candidate;
  }

  /**
   * Выбирает интервал в календарях "Start" и "End", нажимает "Apply" и дожидается отчёта за этот интервал.
   * @param start — Начало интервала.
   * @param end — Конец интервала.
   */
  async applyRange(start: CalendarDate, end: CalendarDate): Promise<void> {
    await this.selectDate(data.texts.start, start);
    await this.selectDate(data.texts.end, end);
    const startParam = `${start.year}-${String(start.month).padStart(2, '0')}-${String(start.day).padStart(2, '0')}`;
    const report = this.waitForResponse(
      this.page,
      (response: Response) =>
        data.api.report.test(new URL(response.url()).pathname) &&
        (new URL(response.url()).searchParams.get('startDate') ?? '').startsWith(startParam),
    );
    await this.click(this.applyButton);
    await this.checkEqual(
      (await report).ok(),
      true,
      `Успешность загрузки отчёта [начало=${startParam}]`,
    );
    await this.waitFor(this.applyButton, 'hidden');
  }

  /** Cleanup: возвращает исходный интервал (выбор дат → исходные "Start"/"End" → "Apply"). */
  async cleanRangeCase(): Promise<void> {
    if (!this.rangeChanged || !this.originalStart || !this.originalEnd) return;
    await this.openCalendars();
    const end = await this.readSelectableEnd(this.originalEnd);
    await this.applyRange(this.originalStart, end);
    if (end === this.originalEnd) await this.checkText(this.dateRangeText, this.originalText);
  }

  /**
   * Сценарий AA-901248-001: выбор дат открывает календари "Start"/"End" с "Apply" (1.1); после выбора
   * 01.01.2021 – дата прогона и "Apply" новый интервал виден в выборе дат и в "REPORT SUMMARY" (3.1).
   * @param fixtures Открытый отчёт кастомера и текст ожидаемого результата.
   */
  static async checkNewRangeKeptAfterApply({
    adminCustomerHistoryRangePage: admin,
    expectedResult,
  }: AdminCustomerHistoryRangeFixtures): Promise<void> {
    // Шаг 1: нажать выбор дат.
    await admin.click(admin.dateRangeField);
    // 1.1: календари "Start" и "End" с кнопкой "Apply".
    await admin.checkVisibility(
      [admin.findCalendar(data.texts.start), admin.findCalendar(data.texts.end), admin.applyButton],
      data.steps.calendars,
    );
    // Шаги 2–3: Start = 01.01.2021, End = дата прогона, "Apply".
    const runDate = await admin.readRunDate();
    const expectedRange = data.formatRange(data.newStart, runDate);
    admin.rangeChanged = true;
    await admin.applyRange(data.newStart, runDate);
    // 3.1: новый интервал в выборе дат.
    await admin.checkText(admin.dateRangeText, expectedRange, data.steps.pickerRange);
    // 3.1: новый интервал в "REPORT SUMMARY" ("Date range").
    await admin.checkText(admin.summaryDateRange, expectedRange, expectedResult);
  }
}
