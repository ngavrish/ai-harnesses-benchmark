import { test, type Locator } from '@playwright/test';
import { SHARED_RATE_DELETE_SHARE_BUTTON as data } from '../testdata/sharedRateDeleteShareButton.js';
import { CalIdShareScreenPage } from './CalIdShareScreenPage.js';

type SharedRateDeleteShareButtonFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedRateDeleteShareButtonFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Экран "Sharing To Techs" > "Cal IDs" > "Rates": запись рейт-тега и её кнопка "Delete share". */
export class SharedRateDeleteShareButtonPage extends CalIdShareScreenPage {
  /**
   * Находит строку рейт-тега кейса по точному названию рейт-тега.
   * @returns Локатор строки таблицы шары.
   */
  get rateRow(): Locator {
    return this.shareRateRows.filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(data.rateName) }),
    });
  }

  /**
   * Находит кнопку "Delete share" в строке рейт-тега кейса.
   * @returns Локатор кнопки.
   */
  get deleteShareButton(): Locator {
    return this.rateRow.locator(
      'app-table-body-cell.delete-shares-cell .g-button-link.delete-shares-link',
    );
  }

  /** Шаг 1: находит запись рейт-тега в списке и ждёт её отображения. */
  async findRateRow(): Promise<void> {
    await test.step(`Дождаться записи рейт-тега в списке [rate=${data.rateName}]`, async () => {
      await this.rateRow.waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Пробно нажимает кнопку "Delete share" без действия: проверяет, что кнопка готова к нажатию.
   * @returns true, если кнопка видима, стабильна и принимает нажатие.
   */
  async readDeleteShareActionable(): Promise<boolean> {
    return test.step(`Прочитать готовность кнопки к нажатию [локатор=${this.deleteShareButton}]`, async () =>
      this.deleteShareButton
        .click({ trial: true, timeout: data.actionTimeoutMs })
        .then(() => true)
        .catch(() => false));
  }

  /**
   * Сценарий AA-900880-001: экран "Rates" шары F_SUPERDUTY_1112_67LCA → запись "Unrated" → кнопка "Delete share".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRateDeleteShareButton({
    sharedRateDeleteShareButtonPage: page,
    expectedResult,
  }: SharedRateDeleteShareButtonFixtures): Promise<void> {
    // Шаг 1: запись рейт-тега "Unrated" в списке.
    await page.findRateRow();

    // 1.1: в записи рейт-тега доступна кнопка "Delete share".
    await page.checkElementCount(page.rateRow, 1, expectedResult);
    await page.checkVisibility(page.deleteShareButton, expectedResult);
    await page.checkText(
      page.deleteShareButton,
      formatExactText(data.deleteShareButtonText),
      expectedResult,
    );
    // Кнопка — div со ссылочным стилем, поэтому недоступность проверяется по классу и атрибутам.
    await page.checkClass(
      page.deleteShareButton,
      /^(?!.*\bdisabled\b).*\bdelete-shares-link\b/,
      expectedResult,
    );
    await page.checkAttribute(
      page.deleteShareButton,
      'aria-disabled',
      'true',
      { not: true },
      expectedResult,
    );
    await page.checkAttribute(
      page.deleteShareButton,
      'disabled',
      /.*/,
      { not: true },
      expectedResult,
    );
    const actionable = await page.readDeleteShareActionable();
    await page.checkEqual(
      actionable,
      true,
      'Кнопка "Delete share" принимает нажатие',
      expectedResult,
    );
  }
}
