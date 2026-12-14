import { TokenPriceChangePage } from '../pages/TokenPriceChangePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TOKEN_PRICE_CHANGE as data } from './tokenPriceChange.js';

/**
 * Фикстура кейса AA-901346-001: Preconditions до теста и Cleanup (закрыть окно техника,
 * вернуть цену $20.00) после него, в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{ tokenPriceChangePage: TokenPriceChangePage }>({
  /**
   * Готовит "TOKENS SETTINGS" администратора с ценой $20.00 и сессию техника A на "Customers";
   * после теста закрывает окно "1. ADD TOKENS", возвращает цену $20.00 и закрывает сессию техника.
   * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  tokenPriceChangePage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const pricePage = new TokenPriceChangePage(page);
    let prepareError: unknown;
    try {
      await pricePage.prepareCase(browser);
      await use(pricePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => pricePage.closeAddTokens(),
        () => pricePage.restorePrice(),
        () => pricePage.closeTechnicianSession(),
      ]);
    }
  },
});
