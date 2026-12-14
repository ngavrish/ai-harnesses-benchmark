import { GlobalSearchQueueVinPage } from '../pages/GlobalSearchQueueVinPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901003-001: вход техником A, запись VIN в QUEUE и стартовая страница "Customers"
 * до теста; очистка поиска таблицы, удаление VIN и возврат баланса после теста.
 */
export const test = defineTest.extend<{ globalSearchQueueVinPage: GlobalSearchQueueVinPage }>({
  /**
   * Готовит запись QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  globalSearchQueueVinPage: async ({ page, browser }, use) => {
    const globalSearchQueueVinPage = new GlobalSearchQueueVinPage(page, browser);
    let prepareError: unknown;
    try {
      await globalSearchQueueVinPage.prepareCase();
      await use(globalSearchQueueVinPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => globalSearchQueueVinPage.cleanUpCase(),
      ]);
    }
  },
});
