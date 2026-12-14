import { REFILL_BALANCE_HIGHEST_DISCOUNT_HINT as data } from '../testdata/refillBalanceHighestDiscountHint.js';
import {
  formatHintPattern,
  RefillBalanceDiscountHintPage,
} from './RefillBalanceDiscountHintPage.js';
import type { DiscountRecord } from './TokenDiscountPurchasePage.js';

type RefillBalanceHighestDiscountHintFixtures = Parameters<
  Parameters<typeof import('../testdata/refillBalanceHighestDiscountHintFixtures.js').test>[2]
>[0];

/**
 * Проверяет, есть ли в таблице строка с порогом второй скидки кейса (52 токена).
 * @param records Строки скидок из API.
 * @returns Признак наличия строки порога 52.
 */
function hasHigherThreshold(records: DiscountRecord[]): boolean {
  return records.some((record) => record.tokenAmount === data.higherDiscount.tokenAmount);
}

/**
 * Окно "1. ADD TOKENS" техника A при скидках 5% на 50 и 10% на 52 токенах. Подготовка 50 — 5% без
 * 10 — 10% наследуется от AA-901028-001; здесь добавляется и в Cleanup удаляется строка 52 — 10%.
 */
export class RefillBalanceHighestDiscountHintPage extends RefillBalanceDiscountHintPage {
  /** Признак, что этот прогон начал добавлять строку 52 — 10%. */
  private higherDiscountAdded = false;

  /**
   * Исходное состояние для кейса: строки 10 — 10% и 50 — 25% на месте, строки порога 52 нет.
   * @param records Строки скидок из API.
   * @returns Признак исходного состояния строк кейса.
   */
  override hasOriginalDiscounts(records: DiscountRecord[]): boolean {
    return super.hasOriginalDiscounts(records) && !hasHigherThreshold(records);
  }

  /**
   * Preconditions: после 50 — 5% без 10 — 10% добавляет вторую скидку кейса 52 — 10% через
   * "Add discount", затем открывает "1. ADD TOKENS" техника A.
   */
  override async openAddTokens(): Promise<void> {
    const { tokenAmount, percentOff } = data.higherDiscount;
    this.higherDiscountAdded = true;
    await this.addDiscountRow(tokenAmount, percentOff);
    await super.openAddTokens();
  }

  /**
   * Cleanup: удаляет строку 52 — 10%, если её добавлял этот прогон, затем возвращает 50 — 25% и 10 — 10%.
   */
  override async restoreDiscounts(): Promise<void> {
    if (this.higherDiscountAdded && hasHigherThreshold(await this.readDiscounts())) {
      await this.closeLeftDiscountModal();
      await this.openDiscountSystem();
      const { tokenAmount, percentOff } = data.higherDiscount;
      await this.deleteDiscountRow(this.findDiscountRow(tokenAmount, percentOff));
    }
    await super.restoreDiscounts();
  }

  /**
   * Cleanup: строки порогов 10 и 50 совпадают со снимком, строки порога 52 в таблице нет.
   */
  override async checkDiscountsRestored(): Promise<void> {
    await super.checkDiscountsRestored();
    if (!this.higherDiscountAdded) return;
    await this.checkEqual(
      hasHigherThreshold(await this.readDiscounts()),
      false,
      `Строка порога ${data.higherDiscount.tokenAmount} в "DISCOUNT SYSTEM" после Cleanup`,
    );
  }

  /**
   * Сценарий AA-901028-002: при 47 токенах подходят подсказки 5% (порог 50) и 10% (порог 52);
   * показывается только подсказка наибольшей скидки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkHighestDiscountHint({
    refillBalanceHighestDiscountHintPage: page,
    expectedResult,
  }: RefillBalanceHighestDiscountHintFixtures): Promise<void> {
    // Шаг 1: 47 в "Tokens to add".
    await page.fillTokens(data.tokens);
    // 1.1: ровно одна подсказка (строгий локатор) с текстом "Add 5 more tokens to get 10% discount".
    await page.checkText(
      page.discountHint,
      formatHintPattern(data.hint),
      data.expected.onlyHigherHint,
    );
    // 1.2: подсказки о скидке 5% нет.
    await page.checkElementCount(
      page.discountHint.filter({ hasText: data.competingHint }),
      0,
      expectedResult,
    );
  }
}
