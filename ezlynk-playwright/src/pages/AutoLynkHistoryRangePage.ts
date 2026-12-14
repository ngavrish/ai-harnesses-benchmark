import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as purchase } from '../testdata/autoLynkPurchase.js';
import { AUTO_LYNK_HISTORY_RANGE as data } from '../testdata/autoLynkHistoryRange.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.js';

type AutoLynkHistoryRangeFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkHistoryRangeFixtures.js').test>[2]
>[0];

/**
 * Строит дату прогона без времени (локальная полночь).
 * @param daysBack На сколько дней раньше даты прогона.
 * @returns Дата в локальном часовом поясе.
 */
function createRunDate(daysBack = 0): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack);
}

/**
 * Форматирует дату так, как её подписывает день календаря (aria-label "M-D-YYYY").
 * @param date Дата.
 * @returns Подпись дня, например "1-1-2021".
 */
function formatDayLabel(date: Date): string {
  return `${date.getMonth() + 1}-${date.getDate()}-${date.getFullYear()}`;
}

/**
 * Форматирует заголовок месяца календаря.
 * @param date Дата внутри месяца.
 * @returns Заголовок, например "January 2021".
 */
function formatMonthTitle(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/**
 * Форматирует месяц и день даты, как в поле диапазона дат.
 * @param date Дата.
 * @returns Текст вида "Jan 01".
 */
function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
}

/**
 * Форматирует интервал так, как его показывает поле диапазона дат: год у "Start" указывается,
 * только если он отличается от года "End".
 * @param start Начало интервала.
 * @param end Конец интервала.
 * @returns Текст вида "Jan 01, 2021 — Dec 10, 2026" или "Nov 26 — Dec 10, 2026".
 */
function formatRangeText(start: Date, end: Date): string {
  const startText =
    start.getFullYear() === end.getFullYear()
      ? formatShortDate(start)
      : `${formatShortDate(start)}, ${start.getFullYear()}`;
  return `${startText} — ${formatShortDate(end)}, ${end.getFullYear()}`;
}

/** Вкладка "HISTORY" раздела "Auto Lynk": выбор интервала дат в календаре и "Apply". */
export class AutoLynkHistoryRangePage extends AutoLynkPurchasePage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовой странице Auto Lynk).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит поле диапазона дат вкладки "HISTORY".
   * @returns Локатор текста поля.
   */
  get rangeField(): Locator {
    return this.page.locator('app-auto-lynk-history app-range-dropdown-datepicker .content');
  }

  /**
   * Находит календарь "Start".
   * @returns Локатор календаря.
   */
  get startPicker(): Locator {
    return this.page.locator('app-range-datepicker .date-picker-holder.picker-left');
  }

  /**
   * Находит календарь "End".
   * @returns Локатор календаря.
   */
  get endPicker(): Locator {
    return this.page.locator('app-range-datepicker .date-picker-holder:not(.picker-left)');
  }

  /**
   * Находит кнопку "Apply" календаря.
   * @returns Локатор кнопки.
   */
  get applyButton(): Locator {
    return this.page.locator('app-range-datepicker app-button.apply');
  }

  /**
   * Выполняет действие, загружающее список HISTORY, и дожидается ответа списка и скрытия спиннера.
   * @param action Действие, после которого страница запрашивает список.
   */
  async loadHistory(action: () => Promise<unknown>): Promise<void> {
    const request = this.page.waitForRequest(
      (req) => req.method() === 'GET' && new URL(req.url()).pathname === data.api.historyList,
      { timeout: purchase.loginTimeoutMs },
    );
    await action();
    await test.step(`Дождаться загрузки списка [api=${data.api.historyList}]`, async () => {
      await (await request).response();
    });
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Открывает вкладку "HISTORY" раздела "Auto Lynk" и дожидается списка и поля диапазона дат.
   */
  async openHistory(): Promise<void> {
    await this.loadHistory(() =>
      test.step(`Открыть страницу стенда [путь=${data.routes.history}]`, async () => {
        await this.page.goto(new URL(data.routes.history, purchase.credentials.baseUrl).href, {
          timeout: purchase.loginTimeoutMs,
        });
      }),
    );
    await this.waitFor(this.rangeField);
  }

  /**
   * Открывает календарь диапазона дат ("Start" и "End").
   */
  async openRangeCalendar(): Promise<void> {
    await this.click(this.rangeField);
    await this.waitFor(this.startPicker);
    await this.waitFor(this.endPicker);
  }

  /**
   * Листает календарь до месяца даты и выбирает в нём день.
   * @param picker Календарь "Start" или "End".
   * @param date Выбираемая дата.
   */
  async selectCalendarDay(picker: Locator, date: Date): Promise<void> {
    const target = formatMonthTitle(date);
    const title = picker.locator('.month-year-title');
    await this.performAction(`Выбрать месяц календаря [месяц=${target}]`, async () => {
      for (let step = 0; step < data.monthNavigationLimit; step += 1) {
        const shown = (await title.innerText()).trim();
        if (shown === target) return;
        const shownDate = new Date(`1 ${shown}`);
        const arrow = shownDate > date ? '.prev-month' : '.next-month';
        await picker.locator(arrow).click();
        await title.filter({ hasNotText: shown }).waitFor();
      }
      throw new Error(`Календарь не дошёл до месяца ${target}`);
    });
    await this.click(
      picker.locator(`.ngb-dp-day[aria-label="${formatDayLabel(date)}"] .custom-day`),
    );
  }

  /**
   * Выбирает "Start" и "End" в открытом календаре.
   * @param start Дата "Start".
   * @param end Дата "End".
   */
  async selectRange(start: Date, end: Date): Promise<void> {
    await this.selectCalendarDay(this.startPicker, start);
    await this.selectCalendarDay(this.endPicker, end);
  }

  /**
   * Нажимает "Apply" и дожидается списка HISTORY за выбранный интервал.
   */
  async applyRange(): Promise<void> {
    await this.loadHistory(() => this.click(this.applyButton));
  }

  /**
   * Открывает календарь, выбирает интервал "дата прогона минус 14 дней — дата прогона" и нажимает "Apply".
   */
  async selectDefaultRange(): Promise<void> {
    await this.openRangeCalendar();
    await this.selectRange(createRunDate(data.defaultRangeDays), createRunDate());
    await this.applyRange();
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "HISTORY", интервал 2 недели до даты прогона
   * (стенд по умолчанию показывает 1 неделю — интервал выбирается календарём).
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openHistory();
    await this.selectDefaultRange();
    await this.checkText(
      this.rangeField,
      formatRangeText(createRunDate(data.defaultRangeDays), createRunDate()),
    );
  }

  /**
   * Выполняет Cleanup: возвращает интервал "дата прогона минус 14 дней — дата прогона".
   */
  async cleanUpCase(): Promise<void> {
    if ((await this.rangeField.count()) === 0) return;
    await this.selectDefaultRange();
  }

  /**
   * Сценарий AA-900923-001: новый интервал 01.01.2021 — дата прогона сохраняется после "Apply".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkRangeSavedAfterApply({
    autoLynkHistoryRangePage: page,
    expectedResult,
  }: AutoLynkHistoryRangeFixtures): Promise<void> {
    const { year, monthIndex, day } = data.newRangeStart;
    const start = new Date(year, monthIndex, day);
    const end = createRunDate();
    // Шаг 1: календарь диапазона дат.
    await page.openRangeCalendar();
    // Шаг 2: "Start" — 01.01.2021, "End" — дата прогона.
    await page.selectRange(start, end);
    // Шаг 3: "Apply" (3.1).
    await page.applyRange();
    await page.checkText(page.rangeField, formatRangeText(start, end), expectedResult);
  }
}
