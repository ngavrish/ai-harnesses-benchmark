import { AutoLynkPurchasePage } from '../pages/AutoLynkPurchasePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900910-001: вход техником A, QUEUE без тестового VIN и баланс не меньше 100
 * до теста; удаление VIN из QUEUE и возврат баланса после теста.
 */
export const test = defineTest.extend<{ autoLynkPurchasePage: AutoLynkPurchasePage }>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkPurchasePage: async ({ page, browser }, use) => {
    const autoLynkPurchasePage = new AutoLynkPurchasePage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkPurchasePage.prepareCase();
      await use(autoLynkPurchasePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkPurchasePage.cleanUpCase(),
      ]);
    }
  },
});
