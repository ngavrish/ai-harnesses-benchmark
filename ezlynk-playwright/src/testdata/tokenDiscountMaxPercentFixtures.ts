import { TokenDiscountMaxPercentPage } from '../pages/TokenDiscountMaxPercentPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TOKEN_DISCOUNT_PURCHASE as purchaseData } from './tokenDiscountPurchase.js';

/**
 * Фикстура кейса AA-901351-001: Preconditions до теста и Cleanup (закрыть окно техника,
 * удалить скидки 3 — 20% и 6 — 5%) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{ tokenDiscountMaxPercentPage: TokenDiscountMaxPercentPage }>(
  {
    /**
     * Готовит "DISCOUNT SYSTEM" администратора без порогов 0–9 и сессию техника A на "Customers";
     * после теста закрывает окно "1. ADD TOKENS", удаляет скидки кейса и закрывает сессию техника.
     * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
     * @param use — Выполняет тест с подготовленной страницей.
     * @param testInfo — Настройки текущего теста: тайм-аут.
     */
    tokenDiscountMaxPercentPage: async ({ page, browser }, use, testInfo) => {
      testInfo.setTimeout(purchaseData.testTimeoutMs);
      const discountPage = new TokenDiscountMaxPercentPage(page);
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
  },
);
