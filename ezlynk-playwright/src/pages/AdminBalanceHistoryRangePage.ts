import { test, type Locator } from '@playwright/test';
import { ADMIN_BALANCE_HISTORY_RANGE as data } from '../testdata/adminBalanceHistoryRange.js';
import { AdminViewBalanceHistoryPage } from './AdminViewBalanceHistoryPage.js';

type AdminBalanceHistoryRangeFixtures = Parameters<
  Parameters<typeof import('../testdata/adminBalanceHistoryRangeFixtures.js').test>[2]
>[0];

/**
 * Администратор AA на странице "<имя> balance history" техника "Test Only Tech 1" (AA-901148-001):
 * поле выбора дат и календари "Start"/"End".
 */
export class AdminBalanceHistoryRangePage extends AdminViewBalanceHistoryPage {
  /**
   * Находит поле выбора дат в верхней части страницы истории баланса.
   * @returns Локатор поля.
   */
  get dateRangeField(): Locator {
    return this.balanceHistoryRoot.locator(
      'app-range-dropdown-datepicker app-dropdown-match-static',
    );
  }

  /**
   * Находит текст диапазона в поле выбора дат.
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
    return this.balanceHistoryRoot.locator('.date-picker-holder').filter({
      has: this.page.locator('.date-picker-title', { hasText: new RegExp(`^\\s*${title}\\s*$`) }),
    });
  }

  /**
   * Находит кнопку "Apply" выбора дат.
   * @returns Локатор кнопки.
   */
  get applyButton(): Locator {
    return this.balanceHistoryRoot
      .locator('app-range-datepicker app-button.apply')
      .filter({ hasText: data.texts.apply });
  }

  /**
   * Preconditions: история баланса техника кейса открыта с исходным диапазоном дат
   * (поиск → "View balance history").
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openBalanceHistory();
    await this.waitFor(this.dateRangeText);
  }

  /** Cleanup: закрывает календарь повторным нажатием поля дат и возвращается к результатам поиска. */
  override async cleanCase(): Promise<void> {
    if (await this.applyButton.isVisible()) {
      await this.click(this.dateRangeField);
      await this.waitFor(this.applyButton, 'hidden');
    }
    await super.cleanCase();
  }

  /**
   * Читает длительность диапазона, который показывает поле выбора дат.
   * @returns Текст поля и число суток между началом и концом диапазона.
   */
  async readRangeDays(): Promise<{ text: string; days: number }> {
    return test.step(`Прочитать диапазон дат [локатор=${this.dateRangeText}]`, async () => {
      const text = (await this.dateRangeText.innerText()).trim();
      return { text, days: data.parseRangeDays(text) };
    });
  }

  /**
   * Сценарий AA-901148-001: нажатие поля выбора дат открывает календари "Start" и "End" с кнопкой
   * "Apply", а поле показывает исходный диапазон длительностью одна неделя.
   * @param fixtures Открытая история баланса техника и текст ожидаемого результата.
   */
  static async checkDefaultWeekRange({
    adminBalanceHistoryRangePage: admin,
    expectedResult,
  }: AdminBalanceHistoryRangeFixtures): Promise<void> {
    // Шаг 1: нажать поле выбора дат в верхней части страницы.
    await admin.click(admin.dateRangeField);
    // 1.1: календари "Start" и "End" с кнопкой "Apply".
    await admin.checkVisibility(
      [admin.findCalendar(data.texts.start), admin.findCalendar(data.texts.end), admin.applyButton],
      data.steps.calendars,
    );
    // 1.2: до выбора нового интервала поле показывает диапазон в одну неделю.
    const range = await admin.readRangeDays();
    await admin.checkEqual(
      range.days,
      data.weekDays,
      `${data.steps.weekRange} (${range.text})`,
      expectedResult,
    );
  }
}
