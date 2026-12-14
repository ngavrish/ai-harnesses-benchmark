import { RefillBalanceEmptyTokensPage } from '../pages/RefillBalanceEmptyTokensPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_BALANCE_EMPTY_TOKENS as data } from './refillBalanceEmptyTokens.js';

/**
 * Фикстура кейса AA-901028-003: Preconditions (5% на 50 токенах в "DISCOUNT SYSTEM", окно
 * "1. ADD TOKENS" техника A с 10 токенами) до теста и Cleanup (крестик "1. ADD TOKENS", возврат строк
 * скидок) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  refillBalanceEmptyTokensPage: RefillBalanceEmptyTokensPage;
}>({
  /**
   * Готовит данные кейса администратором и окно "1. ADD TOKENS" техника A с 10 токенами; после теста
   * закрывает окно без покупки, возвращает строки 50 — 25% и 10 — 10%, сверяет их и закрывает сессию техника.
   * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  refillBalanceEmptyTokensPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const emptyTokensPage = new RefillBalanceEmptyTokensPage(page);
    let prepareError: unknown;
    try {
      await emptyTokensPage.prepareCase(browser);
      await use(emptyTokensPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => emptyTokensPage.closeAddTokens(),
        () => emptyTokensPage.restoreDiscounts(),
        () => emptyTokensPage.checkDiscountsRestored(),
        () => emptyTokensPage.closeTechnicianSession(),
      ]);
    }
  },
});
