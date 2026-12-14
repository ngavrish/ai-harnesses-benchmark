import { test, type Locator } from '@playwright/test';
import { SHARED_BY_ME_DELETE_SHARES_BUTTON as data } from '../testdata/sharedByMeDeleteSharesButton.js';
import { SharedByMeTechnicianSharesPage } from './SharedByMeTechnicianSharesPage.js';

type SharedByMeDeleteSharesButtonFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedByMeDeleteSharesButtonFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Вкладка "SHARED BY ME" техника A: запись техника B и её кнопка "Delete shares". */
export class SharedByMeDeleteSharesButtonPage extends SharedByMeTechnicianSharesPage {
  /**
   * Находит строку техника B в списке "SHARED BY ME" по точному имени в ячейке техника.
   * @returns Локатор строки таблицы.
   */
  get technicianBRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('app-table-body-cell.pointer', {
        hasText: formatExactText(data.technicianBName),
      }),
    });
  }

  /**
   * Находит кнопку "Delete shares" в строке техника B.
   * @returns Локатор кнопки.
   */
  get deleteSharesButton(): Locator {
    return this.technicianBRow.locator(
      'app-table-body-cell.delete-shares-cell .g-button-link.delete-shares-link',
    );
  }

  /** Шаг 1: находит запись техника B в списке и ждёт её отображения. */
  async findTechnicianBRow(): Promise<void> {
    await test.step(`Дождаться записи техника B [локатор=${this.technicianBRow}]`, async () => {
      await this.technicianBRow.waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900874-001: вкладка "SHARED BY ME" → запись техника B → кнопка "Delete shares".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDeleteSharesButton({
    sharedByMeDeleteSharesButtonPage: page,
    expectedResult,
  }: SharedByMeDeleteSharesButtonFixtures): Promise<void> {
    // Шаг 1: запись техника B в списке.
    await page.findTechnicianBRow();

    // 1.1: в записи техника B доступна кнопка "Delete shares".
    await page.checkElementCount(page.technicianBRow, 1, expectedResult);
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
  }
}
