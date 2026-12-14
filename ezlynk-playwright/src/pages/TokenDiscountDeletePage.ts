import { TOKEN_DISCOUNT_DELETE as data } from '../testdata/tokenDiscountDelete.js';
import { TOKEN_DISCOUNT_PURCHASE as purchaseData } from '../testdata/tokenDiscountPurchase.js';
import { TokenDiscountEditPage } from './TokenDiscountEditPage.js';
import { formatRegExpLiteral } from './TokenDiscountPurchasePage.js';

type TokenDiscountDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/tokenDiscountDeleteFixtures.js').test>[2]
>[0];

/**
 * "DISCOUNT SYSTEM" администратора: удаление скидки 7 — 12%, добавленной в Preconditions,
 * и расчёт покупки 9 токенов техником A без этой скидки.
 */
export class TokenDiscountDeletePage extends TokenDiscountEditPage {
  /** Количество строк таблицы скидок до удаления (со строкой 7 — 12%). */
  private discountCountBeforeDelete = 0;

  /**
   * Шаги 1–3: меню строки 7 — 12% → "Delete discount" → окно "DELETE THIS DISCOUNT?" с текстом
   * кейса → "Delete"; ждёт DELETE своей записи.
   */
  async deleteOwnDiscount(): Promise<void> {
    this.discountCountBeforeDelete = await this.discountRows.count();
    const row = this.caseDiscountRow;
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(
      this.page
        .locator('app-context-menu-item')
        .filter({ hasText: purchaseData.deleteDiscountItem }),
    );
    const modal = this.page
      .locator('app-delete-modal app-modal-responsive')
      .filter({ hasText: data.deleteModal.title })
      .filter({ hasText: data.deleteModal.text });
    await this.waitFor(modal);
    const record = this.findOwnDiscount(await this.readDiscounts());
    if (!record) throw new Error('Своя строка 7 — 12% перед удалением не найдена');
    const deletedPath = `${purchaseData.api.discounts}/${record.id}`;
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === deletedPath &&
        response.ok(),
    );
    await this.click(
      modal
        .locator('app-button')
        .filter({ hasText: new RegExp(`^\\s*${data.deleteModal.confirmButton}\\s*$`) }),
    );
    await deleted;
    await this.waitFor(modal, 'hidden');
  }

  /**
   * Шаг 6: вводит 9 в поле "Tokens to add" и ждёт подсказку о скидках (уровни скидок загружены):
   * до расчёта "Discount" тоже показывает $0.00.
   */
  override async fillTokensToAdd(): Promise<void> {
    await this.fill(this.wizardStep.locator('input[name="tokensToAdd"]'), String(data.tokensToAdd));
    await this.waitFor(this.wizardStep.locator('.next-discount-info-badge'));
  }

  /**
   * Сценарий AA-901350-001: скидка 7 — 12% удаляется и не применяется к покупке 9 токенов.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDiscountDeleted({
    tokenDiscountDeletePage: page,
    expectedResult,
  }: TokenDiscountDeleteFixtures): Promise<void> {
    // Шаги 1–3: меню строки 7 — 12% → "Delete discount" → "Delete".
    await page.deleteOwnDiscount();
    // 3.1: строки 7 — 12% в таблице нет, остальные строки на месте.
    await page.checkElementCount(page.caseDiscountRow, 0, data.expected.discountDeleted);
    await page.checkElementCount(
      page.discountRows,
      page.discountCountBeforeDelete - 1,
      data.expected.discountDeleted,
    );
    // Шаги 4–6: техник A открывает "Refill balance", подтверждает пароль и вводит 9 токенов.
    await page.openAddTokens();
    await page.fillTokensToAdd();
    // 6.1: Subtotal $180.00, Discount $0.00 (значение Discount содержит ещё "Learn more").
    await page.checkText(
      page.findPairValue('Subtotal'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.subtotal)}\\s*$`),
      data.expected.purchaseCalculation,
    );
    await page.checkText(
      page.findPairValue('Discount'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.discountAmount)}(?:\\s|$)`),
      expectedResult,
    );
  }
}
