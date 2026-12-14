import { RefillBalanceHighestDiscountHintPage } from '../pages/RefillBalanceHighestDiscountHintPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_BALANCE_HIGHEST_DISCOUNT_HINT as data } from './refillBalanceHighestDiscountHint.js';

/**
 * Фикстура кейса AA-901028-002: Preconditions (скидки 5% на 50 и 10% на 52 токенах в "DISCOUNT SYSTEM",
 * окно "1. ADD TOKENS" техника A) до теста и Cleanup (крестик "1. ADD TOKENS", возврат строк скидок)
 * после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  refillBalanceHighestDiscountHintPage: RefillBalanceHighestDiscountHintPage;
}>({
  /**
   * Готовит данные кейса администратором и окно "1. ADD TOKENS" техника A; после теста закрывает окно
   * без покупки, удаляет 52 — 10%, возвращает 50 — 25% и 10 — 10%, сверяет таблицу и закрывает сессию техника.
   * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  refillBalanceHighestDiscountHintPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const hintPage = new RefillBalanceHighestDiscountHintPage(page);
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
