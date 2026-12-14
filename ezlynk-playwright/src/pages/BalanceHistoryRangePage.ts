import { test, type Locator } from '@playwright/test';
import {
  BALANCE_HISTORY_RANGE as data,
  type CalendarDate,
  type ExpectedRange,
} from '../testdata/balanceHistoryRange.js';
import { BalanceHistoryCsvPage } from './BalanceHistoryCsvPage.js';

type BalanceHistoryRangeFixtures = Parameters<
  Parameters<typeof import('../testdata/balanceHistoryRangeFixtures.js').test>[2]
>[0];

/** Выделенные в календаре дни начала и конца диапазона (подписи ячеек "M-D-YYYY"). */
type SelectedRange = { startLabel: string; endLabel: string };

/**
 * Экран "Balance History" техника A (AA-901046-001): поле с датами в правом верхнем углу
 * и календарь выбора диапазона "Start"/"End".
 */
export class BalanceHistoryRangePage extends BalanceHistoryCsvPage {
  /**
   * Находит поле с датами в правом верхнем углу экрана.
   * @returns Локатор поля.
   */
  get dateRangeField(): Locator {
    return this.page.locator('app-range-dropdown-datepicker app-dropdown-match-static');
  }

  /**
   * Находит текст диапазона в поле с датами.
   * @returns Локатор текста.
   */
  get dateRangeText(): Locator {
    return this.dateRangeField.locator('.content');
  }

  /**
   * Находит календарь с заголовком "Start" или "End".
   * @param title — Заголовок календаря.
   * @returns Локатор календаря.
   */
  findCalendar(title: string): Locator {
    return this.page.locator('app-range-datepicker .date-picker-holder').filter({
      has: this.page.locator('.date-picker-title', { hasText: new RegExp(`^\\s*${title}\\s*$`) }),
    });
  }

  /**
   * Находит кнопку "Apply" календаря.
   * @returns Локатор кнопки.
   */
  get applyButton(): Locator {
    return this.page
      .locator('app-range-datepicker app-button.apply')
      .filter({ hasText: data.texts.apply });
  }

  /**
   * Находит ячейку выделенного дня начала или конца диапазона в календаре.
   * @param calendar — Календарь "Start" или "End".
   * @param edge — Край диапазона: start или end.
   * @returns Локатор ячейки дня.
   */
  findSelectedDay(calendar: Locator, edge: 'start' | 'end'): Locator {
    return calendar.locator('[role="gridcell"]').filter({
      has: this.page.locator(`.custom-day.selected.${edge}`),
    });
  }

  /**
   * Preconditions: вход техником A и экран "Balance History" с исходным диапазоном дат.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.waitFor(this.dateRangeText);
  }

  /** Шаг 1: нажимает поле с датами в правом верхнем углу. */
  async openDatePicker(): Promise<void> {
    await this.click(this.dateRangeField);
  }

  /** Cleanup: закрывает календарь повторным нажатием поля с датами, диапазон не меняется. */
  async closeDatePicker(): Promise<void> {
    if (!(await this.applyButton.isVisible())) return;
    await this.click(this.dateRangeField);
    await this.waitFor(this.applyButton, 'hidden');
  }

  /**
   * Читает текущую дату браузера и строит ожидаемый диапазон по умолчанию.
   * @returns Подписи дней календаря и текст поля для диапазона "сегодня − 7 дней — сегодня".
   */
  async readExpectedRange(): Promise<ExpectedRange> {
    return test.step(`Прочитать текущую дату браузера [сдвиг_дней=${data.defaultRangeDays}]`, async () => {
      const { start, end } = await this.page.evaluate((days) => {
        /**
         * Преобразует дату браузера в календарную дату (местное время).
         * @param value — Дата браузера.
         * @returns Год, месяц (1–12) и день.
         */
        const createCalendarDate = (value: Date): CalendarDate => ({
          year: value.getFullYear(),
          month: value.getMonth() + 1,
          day: value.getDate(),
        });
        const today = new Date();
        const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days);
        return { start: createCalendarDate(from), end: createCalendarDate(today) };
      }, data.defaultRangeDays);
      return data.buildExpectedRange(start, end);
    });
  }

  /**
   * Читает выделенные дни начала и конца диапазона в календарях "Start" и "End".
   * @returns Подписи ячеек выделенных дней.
   */
  async readSelectedRange(): Promise<SelectedRange> {
    const startLabel = await this.getAttribute(
      this.findSelectedDay(this.findCalendar(data.texts.start), 'start'),
      'aria-label',
      { required: true },
    );
    const endLabel = await this.getAttribute(
      this.findSelectedDay(this.findCalendar(data.texts.end), 'end'),
      'aria-label',
      { required: true },
    );
    return { startLabel, endLabel };
  }

  /**
   * Сценарий AA-901046-001: нажатие поля с датами открывает календарь выбора диапазона,
   * по умолчанию выбран диапазон с даты на 7 дней раньше текущей по текущую дату включительно.
   * @param fixtures Экран "Balance History" техника A и текст ожидаемого результата 1.1.
   */
  static async checkDefaultWeekRange({
    balanceHistoryRangePage: page,
    expectedResult,
  }: BalanceHistoryRangeFixtures): Promise<void> {
    const expected = await page.readExpectedRange();
    // Шаг 1: нажать поле с датами в правом верхнем углу.
    await page.openDatePicker();
    // 1.1: открывается календарь с возможностью выбрать диапазон дат.
    await page.checkVisibility(
      [page.findCalendar(data.texts.start), page.findCalendar(data.texts.end), page.applyButton],
      data.steps.calendars,
    );
    // 1.1: по умолчанию выбран диапазон с даты на 7 дней раньше текущей по текущую дату включительно.
    const selected = await page.readSelectedRange();
    await page.checkDeepEqual(
      selected,
      { startLabel: expected.startLabel, endLabel: expected.endLabel },
      data.steps.selectedDays,
    );
    // 1.1: поле показывает этот диапазон.
    await page.checkText(page.dateRangeText, expected.text, expectedResult);
  }
}
