import { TokenDiscountPurchasePage } from '../pages/TokenDiscountPurchasePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TOKEN_DISCOUNT_PURCHASE as data } from './tokenDiscountPurchase.js';

/**
 * Фикстура кейса AA-901348-001: Preconditions до теста и Cleanup (закрыть окно техника,
 * удалить скидку 7 — 12%) после него, в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{ tokenDiscountPurchasePage: TokenDiscountPurchasePage }>({
  /**
   * Готовит "DISCOUNT SYSTEM" администратора и сессию техника A на "Customers";
   * после теста закрывает окно "1. ADD TOKENS", удаляет скидку кейса и закрывает сессию техника.
   * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  tokenDiscountPurchasePage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const discountPage = new TokenDiscountPurchasePage(page);
    let prepareError: unknown;
    try {
      await discountPage.prepareCase(browser);
      await use(discountPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => discountPage.closeAddTokens(),
        () => discountPage.deleteCaseDiscount(),
        () => discountPage.checkDiscountsRestored(),
        () => discountPage.closeTechnicianSession(),
      ]);
    }
  },
});
