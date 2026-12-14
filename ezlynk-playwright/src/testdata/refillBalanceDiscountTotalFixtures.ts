import { RefillBalanceDiscountTotalPage } from '../pages/RefillBalanceDiscountTotalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_BALANCE_DISCOUNT_TOTAL as data } from './refillBalanceDiscountTotal.js';

/**
 * Фикстура кейса AA-901029-001: Preconditions (порог 5% на 50 токенах в "DISCOUNT SYSTEM", окно
 * "1. ADD TOKENS" техника A) до теста и Cleanup (крестик "1. ADD TOKENS", возврат строк скидок)
 * после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  refillBalanceDiscountTotalPage: RefillBalanceDiscountTotalPage;
}>({
  /**
   * Готовит данные кейса администратором и окно "1. ADD TOKENS" техника A; после теста закрывает окно
   * без покупки, возвращает строки 50 — 25% и 10 — 10%, сверяет их со снимком и закрывает сессию техника.
   * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  refillBalanceDiscountTotalPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const totalPage = new RefillBalanceDiscountTotalPage(page);
    let prepareError: unknown;
    try {
      await totalPage.prepareCase(browser);
      await use(totalPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => totalPage.closeAddTokens(),
        () => totalPage.restoreDiscounts(),
        () => totalPage.checkDiscountsRestored(),
        () => totalPage.closeTechnicianSession(),
      ]);
    }
  },
});
