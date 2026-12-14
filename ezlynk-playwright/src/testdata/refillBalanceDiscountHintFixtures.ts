import { RefillBalanceDiscountHintPage } from '../pages/RefillBalanceDiscountHintPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_BALANCE_DISCOUNT_HINT as data } from './refillBalanceDiscountHint.js';

/**
 * Фикстура кейса AA-901028-001: Preconditions (порог 5% на 50 токенах в "DISCOUNT SYSTEM", окно
 * "1. ADD TOKENS" техника A) до теста и Cleanup (крестик "1. ADD TOKENS", возврат строк скидок)
 * после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  refillBalanceDiscountHintPage: RefillBalanceDiscountHintPage;
}>({
  /**
   * Готовит данные кейса администратором и окно "1. ADD TOKENS" техника A; после теста закрывает окно
   * без покупки, возвращает строки 50 — 25% и 10 — 10%, сверяет их со снимком и закрывает сессию техника.
   * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  refillBalanceDiscountHintPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const hintPage = new RefillBalanceDiscountHintPage(page);
    let prepareError: unknown;
    try {
      await hintPage.prepareCase(browser);
      await use(hintPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => hintPage.closeAddTokens(),
        () => hintPage.restoreDiscounts(),
        () => hintPage.checkDiscountsRestored(),
        () => hintPage.closeTechnicianSession(),
      ]);
    }
  },
});
