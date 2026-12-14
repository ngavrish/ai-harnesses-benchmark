import { REFILL_BALANCE_EMPTY_TOKENS as data } from '../testdata/refillBalanceEmptyTokens.js';
import { RefillBalanceDiscountHintPage } from './RefillBalanceDiscountHintPage.js';
import { formatRegExpLiteral } from './TokenDiscountPurchasePage.js';

type RefillBalanceEmptyTokensFixtures = Parameters<
  Parameters<typeof import('../testdata/refillBalanceEmptyTokensFixtures.js').test>[2]
>[0];

/**
 * Окно "1. ADD TOKENS" техника A при цене $20.00 и скидке 5% на 50 токенах (подготовка AA-901028-001)
 * с введёнными 10 токенами; проверяет расчёт для пустого поля "Tokens to add".
 */
export class RefillBalanceEmptyTokensPage extends RefillBalanceDiscountHintPage {
  /**
   * Preconditions: открывает "1. ADD TOKENS" техника A и вводит 10 в "Tokens to add".
   */
  override async openAddTokens(): Promise<void> {
    await super.openAddTokens();
    await this.fillTokens(data.initialTokens);
  }

  /**
   * Шаг 1: очищает поле "Tokens to add" и ждёт пересчёта "Subtotal" до $0.00.
   */
  async clearTokens(): Promise<void> {
    await this.fill(this.wizardStep.locator('input[name="tokensToAdd"]'), '');
    await this.waitFor(
      this.findPairValue('Subtotal').filter({
        hasText: new RegExp(`^\\s*${formatRegExpLiteral(data.emptySubtotal)}\\s*$`),
      }),
    );
  }

  /**
   * Сценарий AA-901028-003: после очистки "Tokens to add" скидки нет, "Total cost" — $0.00.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmptyTokensAsZero({
    refillBalanceEmptyTokensPage: page,
    expectedResult,
  }: RefillBalanceEmptyTokensFixtures): Promise<void> {
    // Шаг 1: очистить "Tokens to add".
    await page.clearTokens();
    // 1.1: "Discount" — $0.00 (значение содержит ещё "Learn more").
    await page.checkText(
      page.findPairValue('Discount'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.discountAmount)}(?:\\s|$)`),
      data.expected.noDiscount,
    );
    // 1.2: "Total cost" — $0.00.
    await page.checkText(
      page.findPairValue('Total cost'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.totalCost)}\\s*$`),
      expectedResult,
    );
  }
}
