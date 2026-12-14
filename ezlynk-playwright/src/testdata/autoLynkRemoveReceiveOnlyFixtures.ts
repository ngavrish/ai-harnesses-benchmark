import { AutoLynkRemoveReceiveOnlyPage } from '../pages/AutoLynkRemoveReceiveOnlyPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900913-001: вход техником A, покупка записи "Receive Only" и запись баланса
 * до теста; удаление оставшейся записи и возврат добавленных токенов после теста.
 */
export const test = defineTest.extend<{
  autoLynkRemoveReceiveOnlyPage: AutoLynkRemoveReceiveOnlyPage;
}>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkRemoveReceiveOnlyPage: async ({ page, browser }, use) => {
    const autoLynkRemoveReceiveOnlyPage = new AutoLynkRemoveReceiveOnlyPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkRemoveReceiveOnlyPage.prepareCase();
      await use(autoLynkRemoveReceiveOnlyPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkRemoveReceiveOnlyPage.cleanUpCase(),
      ]);
    }
  },
});
