import { RefillBalanceAddTokensPage } from '../pages/RefillBalanceAddTokensPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_BALANCE_ADD_TOKENS as data } from './refillBalanceAddTokens.js';

/**
 * Фикстура кейса AA-901025-001: Preconditions (вход техником A, "Customers") до теста и
 * Cleanup (закрыть окно "1. ADD TOKENS" крестиком) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{ refillBalanceAddTokensPage: RefillBalanceAddTokensPage }>({
  /**
   * Входит техником A и ждёт "Customers"; после теста закрывает окно "1. ADD TOKENS".
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  refillBalanceAddTokensPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const refillPage = new RefillBalanceAddTokensPage(page);
    let prepareError: unknown;
    try {
      await refillPage.prepareCase();
      await use(refillPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => refillPage.closeAddTokens(),
      ]);
    }
  },
});
