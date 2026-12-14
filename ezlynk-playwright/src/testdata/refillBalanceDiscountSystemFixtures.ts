import { RefillBalanceDiscountSystemPage } from '../pages/RefillBalanceDiscountSystemPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_BALANCE_DISCOUNT_SYSTEM as data } from './refillBalanceDiscountSystem.js';

/**
 * Фикстура кейсов AA-901026-001 и AA-901027-001: Preconditions (вход техником A, окно "1. ADD TOKENS") до теста и
 * Cleanup ("Got it!" в "OUR DISCOUNT SYSTEM", затем крестик "1. ADD TOKENS") после него,
 * в том числе после ошибки.
 */
export const test = defineTest.extend<{
  refillBalanceDiscountSystemPage: RefillBalanceDiscountSystemPage;
}>({
  /**
   * Входит техником A и открывает "1. ADD TOKENS"; после теста закрывает оба окна.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  refillBalanceDiscountSystemPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const discountPage = new RefillBalanceDiscountSystemPage(page);
    let prepareError: unknown;
    try {
      await discountPage.prepareCase();
      await discountPage.openAddTokens();
      await use(discountPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => discountPage.closeDiscountSystem(),
        () => discountPage.closeAddTokens(),
      ]);
    }
  },
});
