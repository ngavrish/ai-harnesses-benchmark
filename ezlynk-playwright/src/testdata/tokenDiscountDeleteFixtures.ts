import { TokenDiscountDeletePage } from '../pages/TokenDiscountDeletePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TOKEN_DISCOUNT_PURCHASE as purchaseData } from './tokenDiscountPurchase.js';

/**
 * Фикстура кейса AA-901350-001: Preconditions (добавить скидку 7 — 12%) до теста и Cleanup
 * (закрыть окно техника, удалить скидку, если шаг 3 не дошёл) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{ tokenDiscountDeletePage: TokenDiscountDeletePage }>({
  /**
   * Готовит "DISCOUNT SYSTEM" администратора со скидкой 7 — 12% и сессию техника A на "Customers";
   * после теста закрывает окно "1. ADD TOKENS", удаляет оставшуюся скидку кейса, сверяет таблицу
   * со снимком и закрывает сессию техника.
   * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  tokenDiscountDeletePage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(purchaseData.testTimeoutMs);
    const discountPage = new TokenDiscountDeletePage(page);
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
