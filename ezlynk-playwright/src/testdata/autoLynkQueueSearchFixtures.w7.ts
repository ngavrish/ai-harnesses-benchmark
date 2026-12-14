import { AutoLynkQueueSearchPage } from '../pages/AutoLynkQueueSearchPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900935-001: вход техником A, баланс не меньше 100 и запись VIN в QUEUE
 * до теста; очистка поиска, удаление VIN и возврат баланса после теста.
 */
export const test = defineTest.extend<{ autoLynkQueueSearchPage: AutoLynkQueueSearchPage }>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkQueueSearchPage: async ({ page, browser }, use) => {
    const autoLynkQueueSearchPage = new AutoLynkQueueSearchPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkQueueSearchPage.prepareCase();
      await use(autoLynkQueueSearchPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkQueueSearchPage.cleanUpCase(),
      ]);
    }
  },
});
