import { test, type Locator } from '@playwright/test';
import { CAL_ID_DELETE_SHARES_BUTTON as data } from '../testdata/calIdDeleteSharesButton.js';
import { CalIdShareScreenPage } from './CalIdShareScreenPage.js';

type CalIdDeleteSharesButtonFixtures = Parameters<
  Parameters<typeof import('../testdata/calIdDeleteSharesButtonFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Экран "Sharing To Techs" > "Cal IDs" техника B: запись Cal ID и её кнопка "Delete shares". */
export class CalIdDeleteSharesButtonPage extends CalIdShareScreenPage {
  /**
   * Находит строку Cal ID кейса в списке шар техника B по точному тексту Cal ID.
   * @returns Локатор строки таблицы.
   */
  get calIdRow(): Locator {
    return this.page.locator('app-sharing-cal-id-list app-table-body-row').filter({
      has: this.page.locator('.calid', { hasText: formatExactText(data.calId) }),
    });
  }

  /**
   * Находит кнопку "Delete shares" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get deleteSharesButton(): Locator {
    return this.calIdRow.locator(
      'app-table-body-cell.delete-shares-cell .g-button-link.delete-shares-link',
    );
  }

  /** Шаг 1: находит запись Cal ID в списке и ждёт её отображения. */
  async findCalIdRow(): Promise<void> {
    await test.step(`Дождаться записи Cal ID в списке [cal_id=${data.calId}]`, async () => {
      await this.calIdRow.waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Пробно нажимает кнопку "Delete shares" без действия: проверяет, что кнопка готова к нажатию.
   * @returns true, если кнопка видима, стабильна и принимает нажатие.
   */
  async readDeleteSharesActionable(): Promise<boolean> {
    return test.step(`Прочитать готовность кнопки к нажатию [локатор=${this.deleteSharesButton}]`, async () =>
      this.deleteSharesButton
        .click({ trial: true, timeout: data.actionTimeoutMs })
        .then(() => true)
        .catch(() => false));
  }

  /**
   * Сценарий AA-900877-001: список Cal ID техника B → запись F_SUPERDUTY_1112_67LCA → кнопка "Delete shares".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCalIdDeleteSharesButton({
    calIdDeleteSharesButtonPage: page,
    expectedResult,
  }: CalIdDeleteSharesButtonFixtures): Promise<void> {
    // Шаг 1: запись Cal ID F_SUPERDUTY_1112_67LCA в списке.
    await page.findCalIdRow();

    // 1.1: в записи Cal ID доступна кнопка "Delete shares".
    await page.checkElementCount(page.calIdRow, 1, expectedResult);
    await page.checkVisibility(page.deleteSharesButton, expectedResult);
    await page.checkText(
      page.deleteSharesButton,
      formatExactText(data.deleteSharesButtonText),
      expectedResult,
    );
    // Кнопка — div со ссылочным стилем, поэтому недоступность проверяется по классу и атрибутам.
    await page.checkClass(
      page.deleteSharesButton,
      /^(?!.*\bdisabled\b).*\bdelete-shares-link\b/,
      expectedResult,
    );
    await page.checkAttribute(
      page.deleteSharesButton,
      'aria-disabled',
      'true',
      { not: true },
      expectedResult,
    );
    await page.checkAttribute(
      page.deleteSharesButton,
      'disabled',
      /.*/,
      { not: true },
      expectedResult,
    );
    const actionable = await page.readDeleteSharesActionable();
    await page.checkEqual(
      actionable,
      true,
      'Кнопка "Delete shares" принимает нажатие',
      expectedResult,
    );
  }
}
