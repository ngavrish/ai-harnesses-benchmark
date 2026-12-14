import { REFILL_BALANCE_DISCOUNT_TOTAL as data } from '../testdata/refillBalanceDiscountTotal.js';
import {
  formatHintPattern,
  RefillBalanceDiscountHintPage,
} from './RefillBalanceDiscountHintPage.js';
import { formatRegExpLiteral } from './TokenDiscountPurchasePage.js';

type RefillBalanceDiscountTotalFixtures = Parameters<
  Parameters<typeof import('../testdata/refillBalanceDiscountTotalFixtures.js').test>[2]
>[0];

/**
 * Окно "1. ADD TOKENS" техника A при цене $20.00 и скидке 5% на 50 токенах (подготовка AA-901028-001);
 * проверяет расчёт "Discount" и "Total cost" на пороге скидки.
 */
export class RefillBalanceDiscountTotalPage extends RefillBalanceDiscountHintPage {
  /**
   * Сценарий AA-901029-001: при 49 токенах — подсказка о скидке, при 50 — "Discount" $50.00 и
   * "Total cost" $950.00.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDiscountAndTotalCost({
    refillBalanceDiscountTotalPage: page,
    expectedResult,
  }: RefillBalanceDiscountTotalFixtures): Promise<void> {
    // Шаг 1: 49 в "Tokens to add".
    await page.fillTokens(data.tokens.step1);
    // 1.1: "Add 1 more token to get 5% discount".
    await page.checkText(
      page.discountHint,
      formatHintPattern(data.hint),
      data.expected.hintOneToken,
    );
    // Шаг 2: заменить значение на 50.
    await page.fillTokens(data.tokens.step2);
    // 2.1: "Discount" — $50.00 (значение содержит ещё "Learn more"; якорь отсекает "$250.00").
    await page.checkText(
      page.findPairValue('Discount'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.discountAmount)}(?:\\s|$)`),
      data.expected.discountAmount,
    );
    // 2.2: "Total cost" — $950.00.
    await page.checkText(
      page.findPairValue('Total cost'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.totalCost)}\\s*$`),
      expectedResult,
    );
  }
}
